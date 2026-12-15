// @vitest-environment node
/**
 * F3-01 — Chaves de API: só o hash vai para o banco e a chave aparece uma vez.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createHash } from 'crypto';

vi.mock('../infra/auth/firebaseAuthMiddleware', () => ({
  authenticateFirebase: (req: any, _res: any, next: any) => { req.user = { uid: 'uid-admin' }; next(); },
}));
vi.mock('../infra/middlewares/requireRole', () => ({
  requireRole: () => (_req: any, _res: any, next: any) => next(),
}));

const prismaMock = {
  apiKey: {
    create: vi.fn(async ({ data }: any) => ({
      id: 'k1', name: data.name, keyPrefix: data.keyPrefix, scopes: data.scopes,
      isActive: true, createdAt: new Date(), lastUsedAt: null,
    })),
    findMany: vi.fn(async (..._args: any[]) => []),
    delete: vi.fn(async () => ({})),
  },
};
vi.mock('../infra/prisma/client', () => ({ prisma: prismaMock }));

const { apiKeysRouter } = await import('../infra/api/apiKeysRouter');
const app = express();
app.use(express.json());
app.use('/api', apiKeysRouter);

beforeEach(() => {
  prismaMock.apiKey.create.mockClear();
  prismaMock.apiKey.findMany.mockClear();
});

describe('apiKeysRouter', () => {
  it('cria a chave guardando só hash e prefixo; devolve a chave uma vez', async () => {
    const res = await request(app).post('/api/admin/api-keys').send({ name: 'BFF' });
    expect(res.status).toBe(201);
    const key: string = res.body.data.key;
    expect(key).toMatch(/^ak_live_[0-9a-f]{64}$/);

    const data = prismaMock.apiKey.create.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('key');
    expect(data.keyHash).toBe(createHash('sha256').update(key).digest('hex'));
    expect(data.keyPrefix).toBe(key.slice(0, 12));
    expect(data.scopes).toEqual(['recipes:read', 'ingredients:read', 'products:read']);
    expect(res.body.data).not.toHaveProperty('keyHash');
  });

  it('aceita escopos válidos e recusa inválidos', async () => {
    const ok = await request(app).post('/api/admin/api-keys').send({ name: 'BFF', scopes: ['products:write', 'products:write'] });
    expect(ok.status).toBe(201);
    expect(ok.body.data.scopes).toEqual(['products:write']);

    for (const scopes of [[], ['admin'], 'recipes:read']) {
      const bad = await request(app).post('/api/admin/api-keys').send({ name: 'BFF', scopes });
      expect(bad.status).toBe(400);
    }
  });

  it('listagem não devolve o hash', async () => {
    await request(app).get('/api/admin/api-keys');
    const args: any = prismaMock.apiKey.findMany.mock.calls[0][0];
    expect(args.select.keyHash).toBeUndefined();
    expect(args.select.keyPrefix).toBe(true);
  });
});
