import { getAuth } from 'firebase-admin/auth';
import { Role } from '@prisma/client';
import { prisma } from '../prisma/client';
import { clearRoleCache } from '../middlewares/requireRole';

/**
 * Troca de papel de usuário (F1-05).
 * Fonte da verdade: Postgres `User.role`. O custom claim `role` do Firebase é
 * um espelho, usado pelas regras do Firestore/Storage (Fase 4).
 */

export class RoleChangeError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export const VALID_ROLES = Object.values(Role) as Role[];

export const isValidRole = (value: unknown): value is Role =>
  typeof value === 'string' && (VALID_ROLES as string[]).includes(value);

export interface ChangeRoleResult {
  uid: string;
  previousRole: Role;
  role: Role;
  /** false quando o usuário não existe no Firebase Auth (conta só Supabase). */
  claimSynced: boolean;
}

/**
 * Espelha o papel no custom claim do Firebase, preservando outros claims.
 * Retorna false se o usuário não existir no Firebase Auth.
 */
export const syncRoleClaim = async (uid: string, role: Role): Promise<boolean> => {
  const auth = getAuth();
  try {
    const user = await auth.getUser(uid);
    await auth.setCustomUserClaims(uid, { ...(user.customClaims || {}), role });
    return true;
  } catch (error: any) {
    if (error?.code === 'auth/user-not-found') return false;
    throw error;
  }
};

export const changeUserRole = async (params: {
  actorUid: string;
  targetUid: string;
  role: unknown;
}): Promise<ChangeRoleResult> => {
  const { actorUid, targetUid, role } = params;

  if (!isValidRole(role)) {
    throw new RoleChangeError(400, `Papel inválido. Use um de: ${VALID_ROLES.join(', ')}.`);
  }

  const previousRole = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { uid: targetUid }, select: { role: true } });
    if (!target) throw new RoleChangeError(404, 'Usuário não encontrado.');

    if (target.role === Role.ADMIN && role !== Role.ADMIN) {
      const adminCount = await tx.user.count({ where: { role: Role.ADMIN } });
      if (adminCount <= 1) {
        throw new RoleChangeError(409, 'Não é possível remover o último administrador.');
      }
    }

    if (target.role !== role) {
      await tx.user.update({ where: { uid: targetUid }, data: { role } });
    }

    await tx.adminAuditLog.create({
      data: {
        actorUid,
        action: 'USER_ROLE_CHANGE',
        targetUid,
        payload: { from: target.role, to: role },
      },
    });

    return target.role;
  });

  clearRoleCache(targetUid);

  let claimSynced = false;
  try {
    claimSynced = await syncRoleClaim(targetUid, role);
  } catch (error) {
    // O Postgres já foi atualizado; o claim pode ser ressincronizado depois.
    console.error('[RoleService] Falha ao sincronizar custom claim:', error);
  }

  return { uid: targetUid, previousRole, role, claimSynced };
};
