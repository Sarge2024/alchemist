// @vitest-environment node
/**
 * F1-09 — Rotas de administração exigem token de usuário + papel ADMIN.
 * Auth real (authenticateFirebase + requireRole), com Supabase, Firebase e
 * Prisma simulados.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const TOKENS: Record<string, string> = { 'token-admin': 'uid-admin', 'token-user': 'uid-user' };
const ROLES: Record<string, string> = { 'uid-admin': 'ADMIN', 'uid-user': 'USER' };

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

const prismaMock = {
  user: {
    findUnique: vi.fn(async ({ where }: any) => (ROLES[where.uid] ? { role: ROLES[where.uid] } : null)),
  },
  apiKey: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
  globalFoodItem: { findMany: vi.fn(async () => []) },
};
vi.mock('../infra/prisma/client', () => ({ prisma: prismaMock }));

const refreshIndex = vi.fn(async () => {});
vi.mock('../infra/services/fastRoutingService', () => ({ FastRoutingService: { refreshIndex } }));

const { default: adminRouter } = await import('../infra/api/adminRouter');
const { apiKeysRouter } = await import('../infra/api/apiKeysRouter');
const { adminIngredientsRouter } = await import('../infra/api/adminIngredientsRouter');
const { clearRoleCache } = await import('../infra/middlewares/requireRole');

const app = express();
app.use(express.json());
app.use('/api/admin', adminRouter);
app.use('/api', apiKeysRouter);
app.use('/api', adminIngredientsRouter);

const ROUTES: Array<['post' | 'get', string]> = [
  ['post', '/api/admin/rebuild-index'],
  ['get', '/api/admin/api-keys'],
  ['get', '/api/admin/ingredients'],
];

describe('rotas de admin', () => {
  beforeEach(() => {
    clearRoleCache();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.APP_API_KEY = 'chave-mestra-teste';
  });

  describe.each(ROUTES)('%s %s', (method, path) => {
    it('401 sem token', async () => {
      const res = await request(app)[method](path);
      expect(res.status).toBe(401);
    });

    it('401 só com x-api-key (mesmo a chave mestra)', async () => {
      const res = await request(app)[method](path).set('x-api-key', 'chave-mestra-teste');
      expect(res.status).toBe(401);
    });

    it('401 com token inválido', async () => {
      const res = await request(app)[method](path).set('Authorization', 'Bearer falso');
      expect(res.status).toBe(401);
    });

    it('403 para usuário comum', async () => {
      const res = await request(app)[method](path).set('Authorization', 'Bearer token-user');
      expect(res.status).toBe(403);
    });

    it('200 para ADMIN', async () => {
      const res = await request(app)[method](path).set('Authorization', 'Bearer token-admin');
      expect(res.status).toBe(200);
    });
  });

  it('POST /api/admin/set-role não existe mais (404)', async () => {
    const res = await request(app).post('/api/admin/set-role').set('Authorization', 'Bearer token-admin');
    expect(res.status).toBe(404);
  });

  it('POST /api/admin/users/:uid/role: 403 para usuário comum, sem tocar no papel', async () => {
    const res = await request(app)
      .post('/api/admin/users/uid-user/role')
      .set('Authorization', 'Bearer token-user')
      .send({ role: 'ADMIN' });
    expect(res.status).toBe(403);
  });
});
