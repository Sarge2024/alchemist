// @vitest-environment node
/**
 * Fase 2 — MCP: ticket, sessões por usuário, ferramentas sem uid, limites.
 * HTTP + SSE reais; Supabase, Firebase, Prisma e serviços simulados.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'net';

const TOKENS: Record<string, string> = { 'token-a': 'uid-a', 'token-b': 'uid-b' };

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: async (token: string) => TOKENS[token]
        ? { data: { user: { id: TOKENS[token], email: 'x@x', email_confirmed_at: 'ok' } }, error: null }
        : { data: { user: null }, error: new Error('invalid') },
    },
  },
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: async () => { throw new Error('invalid'); } }),
}));

const firestoreSet = vi.fn(async (..._a: unknown[]) => {});
const firestoreDocIds: string[] = [];
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    collection: () => ({
      doc: (id: string) => {
        firestoreDocIds.push(id);
        return { set: firestoreSet, get: async () => ({ exists: true, data: () => ({ displayName: id }) }) };
      },
    }),
  }),
}));

const eventLogCount = vi.fn(async (..._a: unknown[]) => 0);
const eventLogCreate = vi.fn(async (..._a: unknown[]) => ({}));
vi.mock('../infra/prisma/client', () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => null) },
    userInteraction: { findMany: vi.fn(async () => []) },
    gamificationEventLog: { count: (...a: unknown[]) => eventLogCount(...a), create: (...a: unknown[]) => eventLogCreate(...a) },
  },
}));

const processEvent = vi.fn(async (..._a: unknown[]) => ({ xpGained: 5, currentLevel: 1 }));
vi.mock('../infra/services/GamificationService', () => ({
  GamificationService: {
    processEvent: (...a: unknown[]) => processEvent(...a),
    getProfile: vi.fn(async () => null),
  },
}));
vi.mock('../infra/services/ragBackendService', () => ({
  RagBackendService: { askGeminiWithContext: vi.fn(async () => 'contexto') },
}));

const { registerMcpRoutes, activeSessionCount } = await import('../infra/mcp/mcpServer');

let base = '';
let server: ReturnType<express.Express['listen']>;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerMcpRoutes(app);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

beforeEach(() => {
  vi.clearAllMocks();
  firestoreDocIds.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const getTicket = async (token: string) => {
  const res = await fetch(`${base}/api/mcp/ticket`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  return (await res.json()).ticket as string;
};

/** Cliente MCP mínimo sobre SSE. */
class McpSession {
  private buffer = '';
  private pending = new Map<number, (msg: any) => void>();
  private nextId = 1;
  endpoint = '';
  constructor(private abort: AbortController, private reader: ReadableStreamDefaultReader<Uint8Array>, private token: string) {}

  static async open(token: string) {
    const ticket = await getTicket(token);
    const abort = new AbortController();
    const res = await fetch(`${base}/api/mcp/sse?ticket=${ticket}`, { signal: abort.signal });
    expect(res.status).toBe(200);
    const session = new McpSession(abort, res.body!.getReader(), token);
    await session.waitEndpoint();
    session.pump();
    await session.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'teste', version: '0' } });
    await session.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return session;
  }

  private async readEvents(): Promise<Array<{ event: string; data: string }>> {
    const { value, done } = await this.reader.read();
    if (done) return [];
    this.buffer += new TextDecoder().decode(value);
    const parts = this.buffer.split('\n\n');
    this.buffer = parts.pop() || '';
    return parts.map(p => ({
      event: p.match(/^event: (.*)$/m)?.[1] || 'message',
      data: p.match(/^data: (.*)$/m)?.[1] || '',
    }));
  }

  private async waitEndpoint() {
    while (!this.endpoint) {
      for (const e of await this.readEvents()) if (e.event === 'endpoint') this.endpoint = e.data;
    }
  }

  private async pump() {
    try {
      for (;;) {
        const events = await this.readEvents();
        if (!events.length && this.abort.signal.aborted) return;
        for (const e of events) {
          if (e.event !== 'message') continue;
          const msg = JSON.parse(e.data);
          this.pending.get(msg.id)?.(msg);
          this.pending.delete(msg.id);
        }
      }
    } catch { /* conexão encerrada */ }
  }

  post(body: unknown, token = this.token) {
    return fetch(`${base}${this.endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  }

  async request(method: string, params: unknown) {
    const id = this.nextId++;
    const reply = new Promise<any>(resolve => this.pending.set(id, resolve));
    const res = await this.post({ jsonrpc: '2.0', id, method, params });
    expect(res.status).toBe(202);
    return reply;
  }

  callTool(name: string, args: Record<string, unknown> = {}) {
    return this.request('tools/call', { name, arguments: args }).then(r => r.result);
  }

  close() { this.abort.abort(); }
}

describe('MCP: autenticação', () => {
  it('SSE sem ticket → 401', async () => {
    expect((await fetch(`${base}/api/mcp/sse`)).status).toBe(401);
    expect((await fetch(`${base}/api/mcp/sse?ticket=inventado`)).status).toBe(401);
  });

  it('ticket exige token de usuário', async () => {
    expect((await fetch(`${base}/api/mcp/ticket`, { method: 'POST' })).status).toBe(401);
    const res = await fetch(`${base}/api/mcp/ticket`, { method: 'POST', headers: { Authorization: 'Bearer falso' } });
    expect(res.status).toBe(401);
  });

  it('ticket é de uso único', async () => {
    const ticket = await getTicket('token-a');
    const abort = new AbortController();
    expect((await fetch(`${base}/api/mcp/sse?ticket=${ticket}`, { signal: abort.signal })).status).toBe(200);
    expect((await fetch(`${base}/api/mcp/sse?ticket=${ticket}`)).status).toBe(401);
    abort.abort();
  });

  it('message sem token → 401; sessão inexistente → 404', async () => {
    expect((await fetch(`${base}/api/mcp/message?sessionId=x`, { method: 'POST' })).status).toBe(401);
    const res = await fetch(`${base}/api/mcp/message?sessionId=x`, {
      method: 'POST', headers: { Authorization: 'Bearer token-a', 'Content-Type': 'application/json' }, body: '{}',
    });
    expect(res.status).toBe(404);
  });
});

describe('MCP: sessões por usuário', () => {
  it('duas sessões simultâneas; uma não age em nome da outra', async () => {
    const a = await McpSession.open('token-a');
    const b = await McpSession.open('token-b');
    expect(activeSessionCount()).toBeGreaterThanOrEqual(2);

    // B não pode usar a sessão de A
    const hijack = await a.post({ jsonrpc: '2.0', id: 99, method: 'tools/list' }, 'token-b');
    expect(hijack.status).toBe(403);

    const resA = await a.callTool('trigger_gamification_event', { eventType: 'QUIZ_ANSWERED_CORRECTLY', topic: 'Maillard' });
    expect(resA.isError).toBeUndefined();
    expect(processEvent).toHaveBeenCalledTimes(1);
    expect(processEvent).toHaveBeenCalledWith('uid-a', 'QUIZ_ANSWERED_CORRECTLY');

    // Mesmo que o modelo tente passar outro uid, vale o da sessão
    await b.callTool('trigger_gamification_event', { eventType: 'QUIZ_ANSWERED_CORRECTLY', uid: 'uid-a' });
    expect(processEvent).toHaveBeenLastCalledWith('uid-b', 'QUIZ_ANSWERED_CORRECTLY');
    expect(processEvent.mock.calls.filter(c => c[0] === 'uid-a')).toHaveLength(1);

    a.close();
    b.close();
  });

  it('nenhuma ferramenta pede uid', async () => {
    const a = await McpSession.open('token-a');
    const { result } = await a.request('tools/list', {});
    for (const tool of result.tools) {
      expect(Object.keys(tool.inputSchema.properties || {})).not.toContain('uid');
      expect(tool.inputSchema.required || []).not.toContain('uid');
    }
    a.close();
  });
});

describe('MCP: gamificação e perfil', () => {
  it('só QUIZ_ANSWERED_CORRECTLY é aceito', async () => {
    const a = await McpSession.open('token-a');
    const res = await a.callTool('trigger_gamification_event', { eventType: 'WEEKLY_CHALLENGE_COMPLETED' });
    expect(res.isError).toBe(true);
    expect(processEvent).not.toHaveBeenCalled();
    a.close();
  });

  it('limite diário de 10 quizzes', async () => {
    eventLogCount.mockResolvedValueOnce(10);
    const a = await McpSession.open('token-a');
    const res = await a.callTool('trigger_gamification_event', { eventType: 'QUIZ_ANSWERED_CORRECTLY' });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(/Limite diário/);
    expect(processEvent).not.toHaveBeenCalled();
    a.close();
  });

  it('quiz aceito é registrado no log diário', async () => {
    const a = await McpSession.open('token-a');
    await a.callTool('trigger_gamification_event', { eventType: 'QUIZ_ANSWERED_CORRECTLY' });
    expect(eventLogCreate).toHaveBeenCalledWith({ data: { uid: 'uid-a', eventType: 'QUIZ_ANSWERED_CORRECTLY', source: 'mcp' } });
    a.close();
  });

  it('perfil: grava só no documento do usuário da sessão', async () => {
    const a = await McpSession.open('token-a');
    const res = await a.callTool('update_user_culinary_profile', { preferred_style: 'Rústica', dietary_restrictions: ['lactose'] });
    expect(res.isError).toBeUndefined();
    expect(firestoreDocIds).toEqual(['uid-a']);
    expect(firestoreSet).toHaveBeenCalledWith({ preferred_style: 'Rústica', dietary_restrictions: ['lactose'] }, { merge: true });
    a.close();
  });

  it('perfil: rejeita campo desconhecido e texto longo', async () => {
    const a = await McpSession.open('token-a');
    expect((await a.callTool('update_user_culinary_profile', { role: 'ADMIN' })).isError).toBe(true);
    expect((await a.callTool('update_user_culinary_profile', { uid: 'uid-b', preferred_style: 'x' })).isError).toBe(true);
    expect((await a.callTool('update_user_culinary_profile', { motivation_root: 'x'.repeat(301) })).isError).toBe(true);
    expect((await a.callTool('update_user_culinary_profile', { dietary_restrictions: Array(21).fill('a') })).isError).toBe(true);
    expect(firestoreSet).not.toHaveBeenCalled();
    a.close();
  });
});
