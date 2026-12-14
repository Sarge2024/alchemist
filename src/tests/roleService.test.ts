// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const tx = {
  user: { findUnique: vi.fn(), count: vi.fn(), update: vi.fn() },
  adminAuditLog: { create: vi.fn() },
};
vi.mock('../infra/prisma/client', () => ({
  prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) },
}));

const getUser = vi.fn();
const setCustomUserClaims = vi.fn();
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ getUser, setCustomUserClaims }),
}));

const clearRoleCache = vi.fn();
vi.mock('../infra/middlewares/requireRole', () => ({ clearRoleCache: (uid?: string) => clearRoleCache(uid) }));

import { changeUserRole, RoleChangeError } from '../infra/services/roleService';

const expectRoleError = async (p: Promise<unknown>, status: number) => {
  const err: any = await p.catch((e) => e);
  expect(err).toBeInstanceOf(RoleChangeError);
  expect(err.status).toBe(status);
};

describe('changeUserRole', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ customClaims: { outro: 1 } });
  });

  it('rejeita papel inválido com 400 sem tocar no banco', async () => {
    await expectRoleError(changeUserRole({ actorUid: 'a', targetUid: 'u', role: 'admin' }), 400);
    expect(tx.user.findUnique).not.toHaveBeenCalled();
  });

  it('responde 404 para usuário inexistente', async () => {
    tx.user.findUnique.mockResolvedValue(null);
    await expectRoleError(changeUserRole({ actorUid: 'a', targetUid: 'x', role: 'USER' }), 404);
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it('impede remover o último ADMIN (409)', async () => {
    tx.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
    tx.user.count.mockResolvedValue(1);
    await expectRoleError(changeUserRole({ actorUid: 'a', targetUid: 'a', role: 'USER' }), 409);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('rebaixa ADMIN quando há outros, grava auditoria, limpa cache e sincroniza claim', async () => {
    tx.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
    tx.user.count.mockResolvedValue(3);
    const result = await changeUserRole({ actorUid: 'a1', targetUid: 'a2', role: 'USER' });

    expect(tx.user.update).toHaveBeenCalledWith({ where: { uid: 'a2' }, data: { role: 'USER' } });
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith({
      data: { actorUid: 'a1', action: 'USER_ROLE_CHANGE', targetUid: 'a2', payload: { from: 'ADMIN', to: 'USER' } },
    });
    expect(clearRoleCache).toHaveBeenCalledWith('a2');
    expect(setCustomUserClaims).toHaveBeenCalledWith('a2', { outro: 1, role: 'USER' });
    expect(result).toEqual({ uid: 'a2', previousRole: 'ADMIN', role: 'USER', claimSynced: true });
  });

  it('conta só Supabase: Postgres atualizado e claimSynced=false', async () => {
    tx.user.findUnique.mockResolvedValue({ role: 'USER' });
    getUser.mockRejectedValue({ code: 'auth/user-not-found' });
    const result = await changeUserRole({ actorUid: 'a1', targetUid: 'u1', role: 'COLLABORATOR' });
    expect(tx.user.update).toHaveBeenCalled();
    expect(result.claimSynced).toBe(false);
  });

  it('falha no Firebase não desfaz a troca no Postgres', async () => {
    tx.user.findUnique.mockResolvedValue({ role: 'USER' });
    getUser.mockRejectedValue(new Error('firebase fora'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await changeUserRole({ actorUid: 'a1', targetUid: 'u1', role: 'ADMIN' });
    expect(result).toMatchObject({ role: 'ADMIN', claimSynced: false });
  });
});
