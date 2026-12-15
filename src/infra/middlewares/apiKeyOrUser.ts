import { RequestHandler } from 'express';
import { authenticateFirebase } from '../auth/firebaseAuthMiddleware';
import { ApiScope, requireApiScope } from './apiKeyAuth';

/**
 * Aceita usuário logado (Bearer token) ou chave de API com o escopo pedido.
 * Com `Authorization: Bearer ...`, vale só o token: se for inválido, 401,
 * sem tentar a chave.
 */
export const apiKeyOrUser = (scope: ApiScope): RequestHandler => {
  const byKey = requireApiScope(scope);
  return (req, res, next) => {
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      return authenticateFirebase(req, res, next);
    }
    return byKey(req, res, next);
  };
};
