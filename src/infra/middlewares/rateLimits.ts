import { Request } from 'express';
import { rateLimit, ipKeyGenerator, Options } from 'express-rate-limit';
import { getClientApiKey, hashApiKey } from './apiKeyAuth';

/**
 * Limites de requisição (F3-04).
 *
 * O contador fica em memória: em hospedagem com várias instâncias (Vercel),
 * cada instância conta separado. Serve de freio contra abuso, não de cota exata.
 */

const WINDOW_MS = 60 * 1000;
const TOO_MANY = { error: 'Muitas requisições. Tente novamente em instantes.' };

const clientIp = (req: Request): string => ipKeyGenerator(req.ip ?? 'unknown');

const baseOptions: Partial<Options> = {
  windowMs: WINDOW_MS,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: TOO_MANY,
};

/** `/api/v1/*`: 60/min por chave de API (sem chave, por IP). */
export const v1RateLimit = rateLimit({
  ...baseOptions,
  limit: 60,
  keyGenerator: (req) => {
    const key = getClientApiKey(req);
    return key ? `key:${hashApiKey(key)}` : `ip:${clientIp(req)}`;
  },
});

/** `/api/fetch-html`: 10/min por IP. */
export const fetchHtmlRateLimit = rateLimit({
  ...baseOptions,
  limit: 10,
  keyGenerator: (req) => clientIp(req),
});

const chatUserId = (req: Request): string | undefined => {
  const raw = req.body?.userId ?? req.query?.userId;
  return typeof raw === 'string' && raw ? raw.slice(0, 128) : undefined;
};

/**
 * `/api/chat`: 20/min por usuário. O chat ainda identifica o usuário pelo
 * `userId` enviado pelo cliente (sem token), então há também um teto de
 * 60/min por IP, que não depende do que o cliente declara.
 */
export const chatUserRateLimit = rateLimit({
  ...baseOptions,
  limit: 20,
  keyGenerator: (req) => {
    const uid = chatUserId(req);
    return uid ? `user:${uid}` : `ip:${clientIp(req)}`;
  },
});

export const chatIpRateLimit = rateLimit({
  ...baseOptions,
  limit: 60,
  keyGenerator: (req) => clientIp(req),
});
