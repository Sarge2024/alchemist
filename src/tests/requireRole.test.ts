// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const findUnique = vi.fn();
vi.mock('../infra/prisma/client', () => ({
  prisma: { user: { findUnique: (...args: unknown[]) => findUnique(...args) } },
}));

import { requireRole, clearRoleCache } from '../infra/middlewares/requireRole';

const makeRes = () => {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
};

const run = async (user: any, ...roles: any[]) => {
  const req: any = { user };
  const res = makeRes();
  const next = vi.fn();
  await requireRole(...roles)(req, res, next);
  return { req, res, next };
};

describe('requireRole', () => {
  beforeEach(() => {
    findUnique.mockReset();
    clearRoleCache();
  });

  it('responde 401 sem usuário autenticado', async () => {
    const { res, next } = await run(undefined, 'ADMIN');
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('responde 403 para usuário comum', async () => {
    findUnique.mockResolvedValue({ role: 'USER' });
    const { res, next } = await run({ uid: 'u1' }, 'ADMIN');
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('responde 403 para uid sem registro no Postgres', async () => {
    findUnique.mockResolvedValue(null);
    const { res, next } = await run({ uid: 'desconhecido' }, 'ADMIN');
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('libera ADMIN e anota o papel em req.user', async () => {
    findUnique.mockResolvedValue({ role: 'ADMIN' });
    const { req, next, res } = await run({ uid: 'a1' }, 'ADMIN');
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(req.user.role).toBe('ADMIN');
    expect(findUnique).toHaveBeenCalledWith({ where: { uid: 'a1' }, select: { role: true } });
  });

  it('aceita qualquer um dos papéis informados', async () => {
    findUnique.mockResolvedValue({ role: 'COLLABORATOR' });
    const { next } = await run({ uid: 'c1' }, 'ADMIN', 'COLLABORATOR');
    expect(next).toHaveBeenCalled();
  });

  it('usa o cache e respeita clearRoleCache', async () => {
    findUnique.mockResolvedValue({ role: 'ADMIN' });
    await run({ uid: 'a1' }, 'ADMIN');
    await run({ uid: 'a1' }, 'ADMIN');
    expect(findUnique).toHaveBeenCalledTimes(1);

    clearRoleCache('a1');
    findUnique.mockResolvedValue({ role: 'USER' });
    const { res } = await run({ uid: 'a1' }, 'ADMIN');
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('responde 500 quando o banco falha', async () => {
    findUnique.mockRejectedValue(new Error('db down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { res, next } = await run({ uid: 'x' }, 'ADMIN');
    expect(res.status).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
  });
});
