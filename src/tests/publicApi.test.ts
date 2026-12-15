// @vitest-environment node
/**
 * Fase 3 — API pública: escopos de chave, produtos, rate limit, CORS,
 * helmet e limite de corpo. Monta um app com a mesma ordem de middlewares do
 * server.ts, com Supabase, Firebase e Prisma simulados.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import request from 'supertest';
import { createHash } from 'crypto';

const SERVER_KEY = 'chave-mestra-teste';
process.env.APP_API_KEY = SERVER_KEY;

const sha = (k: string) => createHash('sha256').update(k).digest('hex');

// Chaves de integração simuladas, indexadas pelo hash (como no banco).
const KEYS: Record<string, { id: string; isActive: boolean; scopes: string[] }> = {
  [sha('k-recipes')]: { id: '1', isActive: true, scopes: ['recipes:read'] },
  [sha('k-ingredients')]: { id: '2', isActive: true, scopes: ['ingredients:read'] },
  [sha('k-prod-read')]: { id: '3', isActive: true, scopes: ['products:read'] },
  [sha('k-prod-write')]: { id: '4', isActive: true, scopes: ['products:read', 'products:write'] },
  [sha('k-revoked')]: { id: '5', isActive: false, scopes: ['recipes:read'] },
};

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: async (token: string) => token === 'token-user'
        ? { data: { user: { id: 'uid-user', email: 'x@x', email_confirmed_at: 'ok' } }, error: null }
        : { data: { user: null }, error: new Error('invalid') },
    },
  },
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: async () => { throw new Error('invalid'); } }),
}));

const prismaMock = {
  apiKey: {
    findUnique: vi.fn(async ({ where }: any) => KEYS[where.keyHash] ?? null),
    update: vi.fn(async () => ({})),
  },
  recipe: { findMany: vi.fn(async () => []) },
  culinaryMeasure: { findMany: vi.fn(async () => []) },
  globalFoodItem: {
    findMany: vi.fn(async () => []),
    count: vi.fn(async () => 0),
    create: vi.fn(async ({ data }: any) => ({ id: 'p1', ...data })),
    update: vi.fn(async ({ where, data }: any) => ({ id: where.id, name: 'x', ...data })),
  },
};
vi.mock('../infra/prisma/client', () => ({ prisma: prismaMock }));

const { publicRecipesRouter } = await import('../infra/api/publicRecipesRouter');
const { publicIngredientsRouter } = await import('../infra/api/publicIngredientsRouter');
const { managerRouter } = await import('../infra/api/managerRouter');
const { productsRouter } = await import('../infra/api/productsRouter');
const { buildCorsOptions } = await import('../infra/middlewares/corsConfig');
const { clearApiKeyCache } = await import('../infra/middlewares/apiKeyAuth');
const { isValidGtin, validateProductInput } = await import('../infra/services/productValidation');
const { rateLimit } = await import('express-rate-limit');

/** App com a ordem do server.ts. O rate limit é criado por app para isolar contagens. */
const buildApp = (opts: { v1Limit?: number } = {}) => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));
  app.use(cors(buildCorsOptions({ NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://permitido.com, https://outro.com/' })));
  app.use(express.json({ limit: '1mb' }));
  if (opts.v1Limit) {
    app.use('/api/v1', rateLimit({ windowMs: 60_000, limit: opts.v1Limit, standardHeaders: 'draft-8', legacyHeaders: false }));
  }
  app.use('/api/v1/public', publicRecipesRouter);
  app.use('/api/v1/public', publicIngredientsRouter);
  app.use('/api/v1/manager', managerRouter);
  app.use('/api/v1/products', productsRouter);
  app.post('/echo', (req, res) => res.json({ size: JSON.stringify(req.body).length }));
  return app;
};

const app = buildApp();

beforeEach(() => {
  clearApiKeyCache();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('F3-02 escopos nas rotas /api/v1/*', () => {
  it('receitas: 401 sem chave, 403 com escopo errado, 200 com recipes:read', async () => {
    expect((await request(app).get('/api/v1/public/categories')).status).toBe(401);
    expect((await request(app).get('/api/v1/public/categories').set('x-api-key', 'k-ingredients')).status).toBe(403);
    expect((await request(app).get('/api/v1/public/categories').set('x-api-key', 'k-recipes')).status).toBe(200);
  });

  it('ingredientes: chave só de ingredientes não é barrada pelo router de receitas', async () => {
    expect((await request(app).get('/api/v1/public/measures').set('x-api-key', 'k-ingredients')).status).toBe(200);
    expect((await request(app).get('/api/v1/public/measures').set('x-api-key', 'k-recipes')).status).toBe(403);
  });

  it('manager exige recipes:read', async () => {
    expect((await request(app).get('/api/v1/manager/categories').set('x-api-key', 'k-ingredients')).status).toBe(403);
    expect((await request(app).get('/api/v1/manager/categories').set('x-api-key', 'k-recipes')).status).toBe(200);
  });

  it('chave revogada → 401', async () => {
    expect((await request(app).get('/api/v1/public/categories').set('x-api-key', 'k-revoked')).status).toBe(401);
  });

  it('chave do servidor continua valendo', async () => {
    expect((await request(app).get('/api/v1/public/measures').set('x-api-key', SERVER_KEY)).status).toBe(200);
  });
});

describe('F3-03 productsRouter', () => {
  const VALID_EAN = '7891000100103'; // EAN-13 com dígito verificador correto

  it('GET exige products:read ou usuário logado', async () => {
    expect((await request(app).get('/api/v1/products')).status).toBe(401);
    expect((await request(app).get('/api/v1/products').set('x-api-key', 'k-recipes')).status).toBe(403);
    expect((await request(app).get('/api/v1/products').set('x-api-key', 'k-prod-read')).status).toBe(200);
    expect((await request(app).get('/api/v1/products').set('Authorization', 'Bearer token-user')).status).toBe(200);
    expect((await request(app).get('/api/v1/products').set('Authorization', 'Bearer token-ruim')).status).toBe(401);
  });

  it('GET /barcode recusa código que não é só dígitos', async () => {
    const res = await request(app).get('/api/v1/products/barcode/123abc45678').set('x-api-key', 'k-prod-read');
    expect(res.status).toBe(400);
  });

  it('POST: products:read → 403; products:write ou usuário → 201', async () => {
    const body = { name: 'Leite', barcode: VALID_EAN, calories: 60 };
    expect((await request(app).post('/api/v1/products').send(body)).status).toBe(401);
    expect((await request(app).post('/api/v1/products').set('x-api-key', 'k-prod-read').send(body)).status).toBe(403);
    expect((await request(app).post('/api/v1/products').set('x-api-key', 'k-prod-write').send(body)).status).toBe(201);
    expect((await request(app).post('/api/v1/products').set('Authorization', 'Bearer token-user').send(body)).status).toBe(201);
  });

  it('POST valida EAN e campos', async () => {
    const post = (body: any) => request(app).post('/api/v1/products').set('x-api-key', 'k-prod-write').send(body);
    expect((await post({ name: 'Leite', barcode: '7891000100104' })).status).toBe(400); // dígito errado
    expect((await post({ name: 'Leite', calories: -1 })).status).toBe(400);
    expect((await post({ name: 'Leite', imageUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await post({ barcode: VALID_EAN })).status).toBe(400); // sem nome
  });

  it('PATCH exige products:write', async () => {
    expect((await request(app).patch('/api/v1/products/p1').set('x-api-key', 'k-prod-read').send({ price: 5 })).status).toBe(403);
    expect((await request(app).patch('/api/v1/products/p1').set('x-api-key', 'k-prod-write').send({ price: 5 })).status).toBe(200);
    expect((await request(app).patch('/api/v1/products/p1').set('x-api-key', 'k-prod-write').send({ price: 'abc' })).status).toBe(400);
  });

  it('isValidGtin: EAN-8, UPC-A, EAN-13 e GTIN-14', () => {
    expect(isValidGtin('96385074')).toBe(true);
    expect(isValidGtin('036000291452')).toBe(true);
    expect(isValidGtin('4006381333931')).toBe(true);
    expect(isValidGtin('10012345678902')).toBe(true);
    expect(isValidGtin('4006381333932')).toBe(false);
    expect(isValidGtin('123456789')).toBe(false);
    expect(validateProductInput([], 'create')).toHaveLength(1);
  });
});

describe('F3-04 rate limit', () => {
  it('61ª requisição no minuto → 429', async () => {
    const limited = buildApp({ v1Limit: 60 });
    for (let i = 0; i < 60; i++) {
      const res = await request(limited).get('/api/v1/public/measures').set('x-api-key', SERVER_KEY);
      expect(res.status).toBe(200);
    }
    const res = await request(limited).get('/api/v1/public/measures').set('x-api-key', SERVER_KEY);
    expect(res.status).toBe(429);
  });

  it('os limitadores reais do server.ts carregam e respondem 429 com JSON', async () => {
    const { fetchHtmlRateLimit } = await import('../infra/middlewares/rateLimits');
    const a = express();
    a.set('trust proxy', 1);
    a.post('/f', fetchHtmlRateLimit, (_req, res) => res.json({ ok: true }));
    for (let i = 0; i < 10; i++) expect((await request(a).post('/f')).status).toBe(200);
    const res = await request(a).post('/f');
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/Muitas requisições/);
  });
});

describe('F3-05 cabeçalhos', () => {
  it('CORS: origem da lista recebe o cabeçalho; outra origem não', async () => {
    const ok = await request(app).options('/api/v1/products').set('Origin', 'https://outro.com')
      .set('Access-Control-Request-Method', 'POST');
    expect(ok.headers['access-control-allow-origin']).toBe('https://outro.com');

    const bad = await request(app).options('/api/v1/products').set('Origin', 'https://malicioso.com')
      .set('Access-Control-Request-Method', 'POST');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('CORS sem ALLOWED_ORIGINS: nenhuma origem em produção, qualquer uma fora dela', () => {
    expect(buildCorsOptions({ NODE_ENV: 'production' }).origin).toBe(false);
    expect(buildCorsOptions({ NODE_ENV: 'development' }).origin).toBe(true);
  });

  it('helmet: cabeçalhos de segurança, sem CSP, popups e imagens liberados', async () => {
    const res = await request(app).get('/api/v1/public/measures').set('x-api-key', SERVER_KEY);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toBeUndefined();
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('corpo JSON acima de 1 MB → 413', async () => {
    const small = await request(app).post('/echo').send({ a: 'x'.repeat(500_000) });
    expect(small.status).toBe(200);
    const big = await request(app).post('/echo').send({ a: 'x'.repeat(1_100_000) });
    expect(big.status).toBe(413);
  });
});
