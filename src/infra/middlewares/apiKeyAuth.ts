import { Request, Response, NextFunction, RequestHandler } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import { prisma } from '../prisma/client';

/**
 * Middleware único de chave de API (F1-08, com escopos desde F3-02).
 *
 * Aceita no cabeçalho `x-api-key`:
 *  - a chave do servidor (`APP_API_KEY`): uso interno do app, vale para tudo;
 *  - uma chave da tabela `ApiKey` (integrações): procurada pelo hash SHA-256,
 *    só vale nas rotas cujo escopo ela tem. Cache de 60 s, então revogação e
 *    troca de escopo valem em até 60 s.
 *
 * `apiKeyAuth` (sem escopo) aceita só a chave do servidor: chaves de
 * integração recebem 403 nas rotas internas (lounge, chat, gamificação...).
 * `requireApiScope(scope)` aceita a chave do servidor ou uma chave com o escopo.
 *
 * Se `APP_API_KEY` não estiver configurada, recusa com 500, exceto quando
 * `NODE_ENV === 'development'` (aí libera, para testes locais).
 */

export const API_SCOPES = [
  'recipes:read',
  'ingredients:read',
  'products:read',
  'products:write',
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const isApiScope = (value: unknown): value is ApiScope =>
  typeof value === 'string' && (API_SCOPES as readonly string[]).includes(value);

const PLACEHOLDER_KEYS = new Set(['', 'your_app_api_key_here']);
const CACHE_TTL_MS = 60 * 1000;
const UNAUTHORIZED = { error: 'Unauthorized: Invalid or missing API Key' };

type StoredKeyInfo = { isActive: boolean; scopes: string[] };
const keyCache = new Map<string, StoredKeyInfo & { expiresAt: number }>();

export const clearApiKeyCache = (): void => keyCache.clear();

/** Hash usado para guardar e procurar chaves de integração. */
export const hashApiKey = (key: string): string =>
  createHash('sha256').update(key, 'utf8').digest('hex');

const safeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
};

const lookupStoredKey = async (clientKey: string): Promise<StoredKeyInfo> => {
  const keyHash = hashApiKey(clientKey);
  const cached = keyCache.get(keyHash);
  if (cached && Date.now() < cached.expiresAt) return cached;

  const stored = await prisma.apiKey.findUnique({ where: { keyHash } });
  const info: StoredKeyInfo = {
    isActive: !!stored?.isActive,
    scopes: stored?.scopes ?? [],
  };
  keyCache.set(keyHash, { ...info, expiresAt: Date.now() + CACHE_TTL_MS });

  if (stored && info.isActive) {
    prisma.apiKey
      .update({ where: { id: stored.id }, data: { lastUsedAt: new Date() } })
      .catch(err => console.error('[apiKeyAuth] Erro ao atualizar lastUsedAt:', err));
  }
  return info;
};

/** Lê o `x-api-key` da requisição (primeiro valor, se vier repetido). */
export const getClientApiKey = (req: Request): string | undefined => {
  const header = req.headers['x-api-key'];
  return Array.isArray(header) ? header[0] : header;
};

const buildMiddleware = (scope?: ApiScope): RequestHandler =>
  async (req: Request, res: Response, next: NextFunction) => {
    const serverKey = process.env.APP_API_KEY ?? '';

    if (PLACEHOLDER_KEYS.has(serverKey)) {
      if (process.env.NODE_ENV === 'development') return next();
      console.error('[apiKeyAuth] APP_API_KEY não configurada: requisição recusada.');
      return res.status(500).json({ error: 'Servidor sem chave de API configurada.' });
    }

    const clientKey = getClientApiKey(req);
    if (!clientKey) return res.status(401).json(UNAUTHORIZED);

    if (safeEqual(clientKey, serverKey)) return next();

    let info: StoredKeyInfo;
    try {
      info = await lookupStoredKey(clientKey);
    } catch (error) {
      console.error('[apiKeyAuth] Erro na consulta de ApiKey:', error);
      return res.status(401).json(UNAUTHORIZED);
    }

    if (!info.isActive) return res.status(401).json(UNAUTHORIZED);
    if (scope && info.scopes.includes(scope)) return next();
    return res.status(403).json({
      error: scope
        ? `Chave de API sem o escopo necessário: ${scope}`
        : 'Chave de API de integração não tem acesso a esta rota.',
    });
  };

/** Só a chave do servidor (rotas internas do app). */
export const apiKeyAuth: RequestHandler = buildMiddleware();

/** Chave do servidor ou chave de integração com o escopo pedido. */
export const requireApiScope = (scope: ApiScope): RequestHandler => buildMiddleware(scope);
