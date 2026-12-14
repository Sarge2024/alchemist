import { Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'crypto';
import { prisma } from '../prisma/client';

/**
 * Middleware único de chave de API (F1-08). Substitui `authenticateAPI` e as
 * três cópias de `authenticateApiKey` dos routers públicos.
 *
 * Aceita no cabeçalho `x-api-key`:
 *  - a chave do servidor (`APP_API_KEY`);
 *  - uma chave ativa da tabela `ApiKey` (cache de 60 s; revogação vale em até 60 s).
 *
 * Se `APP_API_KEY` não estiver configurada, recusa com 500, exceto quando
 * `NODE_ENV === 'development'` (aí libera, para testes locais).
 */

const PLACEHOLDER_KEYS = new Set(['', 'your_app_api_key_here']);
const CACHE_TTL_MS = 60 * 1000;
const UNAUTHORIZED = { error: 'Unauthorized: Invalid or missing API Key' };

const keyCache = new Map<string, { isActive: boolean; expiresAt: number }>();

export const clearApiKeyCache = (): void => keyCache.clear();

const safeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
};

const isActiveStoredKey = async (clientKey: string): Promise<boolean> => {
  const cached = keyCache.get(clientKey);
  if (cached && Date.now() < cached.expiresAt) return cached.isActive;

  const stored = await prisma.apiKey.findUnique({ where: { key: clientKey } });
  const isActive = !!stored?.isActive;
  keyCache.set(clientKey, { isActive, expiresAt: Date.now() + CACHE_TTL_MS });

  if (stored && isActive) {
    prisma.apiKey
      .update({ where: { id: stored.id }, data: { lastUsedAt: new Date() } })
      .catch(err => console.error('[apiKeyAuth] Erro ao atualizar lastUsedAt:', err));
  }
  return isActive;
};

export const apiKeyAuth = async (req: Request, res: Response, next: NextFunction) => {
  const serverKey = process.env.APP_API_KEY ?? '';

  if (PLACEHOLDER_KEYS.has(serverKey)) {
    if (process.env.NODE_ENV === 'development') return next();
    console.error('[apiKeyAuth] APP_API_KEY não configurada: requisição recusada.');
    return res.status(500).json({ error: 'Servidor sem chave de API configurada.' });
  }

  const header = req.headers['x-api-key'];
  const clientKey = Array.isArray(header) ? header[0] : header;
  if (!clientKey) return res.status(401).json(UNAUTHORIZED);

  if (safeEqual(clientKey, serverKey)) return next();

  try {
    if (await isActiveStoredKey(clientKey)) return next();
  } catch (error) {
    console.error('[apiKeyAuth] Erro na consulta de ApiKey:', error);
  }
  return res.status(401).json(UNAUTHORIZED);
};
