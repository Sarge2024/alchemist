// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const findUnique = vi.fn();
const update = vi.fn((..._args: unknown[]) => Promise.resolve());
vi.mock('../infra/prisma/client', () => ({
  prisma: { apiKey: { findUnique: (...a: unknown[]) => findUnique(...a), update: (...a: unknown[]) => update(...a) } },
}));

import { apiKeyAuth, clearApiKeyCache } from '../infra/middlewares/apiKeyAuth';

const SERVER_KEY = 'chave-do-servidor-para-teste';

const call = async (key?: string) => {
  const req: any = { headers: key === undefined ? {} : { 'x-api-key': key } };
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  const next = vi.fn();
  await apiKeyAuth(req, res, next);
  return { res, next };
};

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

  it('libera chave ativa da tabela ApiKey e usa cache', async () => {
    findUnique.mockResolvedValue({ id: 'k1', isActive: true });
    expect((await call('parceiro')).next).toHaveBeenCalled();
    expect((await call('parceiro')).next).toHaveBeenCalled();
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it('401 para chave revogada', async () => {
    findUnique.mockResolvedValue({ id: 'k1', isActive: false });
    const { res } = await call('revogada');
    expect(res.status).toHaveBeenCalledWith(401);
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
