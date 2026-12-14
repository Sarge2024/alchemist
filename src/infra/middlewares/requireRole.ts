import { Response, NextFunction } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../prisma/client';
import type { AuthenticatedRequest } from '../auth/firebaseAuthMiddleware';

/**
 * Autorização por papel. Deve vir depois de `authenticateFirebase`, que
 * preenche `req.user.uid` (id do Supabase ou uid do Firebase).
 * O papel vem do Postgres (`User.role`, buscado por `User.uid`), com cache
 * em memória de 60 s por uid.
 *
 * Uso: router.get('/x', authenticateFirebase, requireRole('ADMIN'), handler)
 */

const ROLE_CACHE_TTL_MS = 60 * 1000;
const roleCache = new Map<string, { role: Role | null; expiresAt: number }>();

/** Invalida o cache de papel (de um uid ou de todos). Usar após trocar papel. */
export const clearRoleCache = (uid?: string): void => {
  if (uid) roleCache.delete(uid);
  else roleCache.clear();
};

const findRole = async (uid: string): Promise<Role | null> => {
  const cached = roleCache.get(uid);
  if (cached && Date.now() < cached.expiresAt) return cached.role;

  const user = await prisma.user.findUnique({ where: { uid }, select: { role: true } });
  const role = user?.role ?? null;
  roleCache.set(uid, { role, expiresAt: Date.now() + ROLE_CACHE_TTL_MS });
  return role;
};

export const requireRole = (...allowedRoles: Role[]) =>
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const uid: string | undefined = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ error: 'Não autorizado. Usuário não autenticado.' });
    }

    try {
      const role = await findRole(uid);
      if (!role || !allowedRoles.includes(role)) {
        return res.status(403).json({ error: 'Acesso negado. Permissão insuficiente.' });
      }
      req.user.role = role;
      return next();
    } catch (error) {
      console.error('[requireRole] Erro ao verificar papel:', error);
      return res.status(500).json({ error: 'Erro ao verificar permissões.' });
    }
  };
