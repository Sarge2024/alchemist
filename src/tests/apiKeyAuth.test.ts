// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const findUnique = vi.fn();
const update = vi.fn((..._args: unknown[]) => Promise.resolve());
vi.mock('../infra/prisma/client', () => ({
  prisma: { apiKey: { findUnique: (...a: unknown[]) => findUnique(...a), update: (...a: unknown[]) => update(...a) } },
}));

import { apiKeyAuth, clearApiKeyCache, hashApiKey, requireApiScope } from '../infra/middlewares/apiKeyAuth';

const SERVER_KEY = 'chave-do-servidor-para-teste';

const call = async (key?: string, middleware: any = apiKeyAuth) => {
  const req: any = { headers: key === undefined ? {} : { 'x-api-key': key } };
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  const next = vi.fn();
  await middleware(req, res, next);
  return { res, next };
};

const recipesRead = requireApiScope('recipes:read');

describe('apiKeyAuth', () => {
  const env = { ...process.env };

  beforeEach(() => {
    findUnique.mockReset();
    clearApiKeyCache();
    process.env.APP_API_KEY = SERVER_KEY;
    process.env.NODE_ENV = 'test';
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it('libera com a chave do servidor', async () => {
    const { next } = await call(SERVER_KEY);
    expect(next).toHaveBeenCalled();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('401 sem cabeçalho', async () => {
    const { res, next } = await call();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('401 com chave errada inexistente no banco', async () => {
    findUnique.mockResolvedValue(null);
    const { res } = await call('errada');
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('libera chave ativa com o escopo e usa cache', async () => {
    findUnique.mockResolvedValue({ id: 'k1', isActive: true, scopes: ['recipes:read'] });
    expect((await call('parceiro', recipesRead)).next).toHaveBeenCalled();
    expect((await call('parceiro', recipesRead)).next).toHaveBeenCalled();
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it('procura a chave pelo hash SHA-256, nunca pelo valor', async () => {
    findUnique.mockResolvedValue(null);
    await call('parceiro', recipesRead);
    expect(findUnique).toHaveBeenCalledWith({ where: { keyHash: hashApiKey('parceiro') } });
    expect(hashApiKey('parceiro')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('403 para chave ativa sem o escopo', async () => {
    findUnique.mockResolvedValue({ id: 'k1', isActive: true, scopes: ['ingredients:read'] });
    const { res, next } = await call('parceiro', recipesRead);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('403 para chave de integração em rota interna (apiKeyAuth sem escopo)', async () => {
    findUnique.mockResolvedValue({ id: 'k1', isActive: true, scopes: ['recipes:read'] });
    const { res, next } = await call('parceiro');
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('chave do servidor vale em qualquer escopo', async () => {
    const { next } = await call(SERVER_KEY, requireApiScope('products:write'));
    expect(next).toHaveBeenCalled();
  });

  it('401 para chave revogada', async () => {
    findUnique.mockResolvedValue({ id: 'k1', isActive: false, scopes: ['recipes:read'] });
    const { res } = await call('revogada', recipesRead);
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('revogação vale quando o cache de 60 s expira', async () => {
    vi.useFakeTimers();
    try {
      findUnique.mockResolvedValue({ id: 'k1', isActive: true, scopes: ['recipes:read'] });
      expect((await call('parceiro', recipesRead)).next).toHaveBeenCalled();
      findUnique.mockResolvedValue({ id: 'k1', isActive: false, scopes: ['recipes:read'] });
      vi.advanceTimersByTime(59_000);
      expect((await call('parceiro', recipesRead)).next).toHaveBeenCalled();
      vi.advanceTimersByTime(2_000);
      expect((await call('parceiro', recipesRead)).res.status).toHaveBeenCalledWith(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('recusa com 500 quando APP_API_KEY não está configurada (fora de dev)', async () => {
    process.env.APP_API_KEY = '';
    const { res, next } = await call();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
  });

  it('recusa com 500 quando APP_API_KEY é o placeholder', async () => {
    process.env.APP_API_KEY = 'your_app_api_key_here';
    const { res } = await call('qualquer');
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('libera sem chave configurada só em NODE_ENV=development', async () => {
    process.env.APP_API_KEY = '';
    process.env.NODE_ENV = 'development';
    const { next } = await call();
    expect(next).toHaveBeenCalled();
  });

  it('401 (não 500) quando o banco falha', async () => {
    findUnique.mockRejectedValue(new Error('db fora'));
    const { res } = await call('x');
    expect(res.status).toHaveBeenCalledWith(401);
  });
});
