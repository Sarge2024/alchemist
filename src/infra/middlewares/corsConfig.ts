import { CorsOptions } from 'cors';

/**
 * Origens permitidas no CORS (F3-05), lidas de `ALLOWED_ORIGINS`
 * (lista separada por vírgula, ex.: https://dishalchemists.com,https://app.exemplo.com).
 *
 * Sem `ALLOWED_ORIGINS`:
 *  - em produção, nenhuma origem externa (o próprio site continua funcionando,
 *    porque chamadas da mesma origem não dependem de CORS);
 *  - fora de produção, qualquer origem (desenvolvimento local).
 */
export const parseAllowedOrigins = (raw: string | undefined): string[] =>
  (raw ?? '')
    .split(',')
    .map(o => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

export const buildCorsOptions = (env: NodeJS.ProcessEnv = process.env): CorsOptions => {
  const allowed = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  let origin: CorsOptions['origin'];
  if (allowed.length > 0) {
    origin = allowed;
  } else if (env.NODE_ENV === 'production') {
    console.warn('[CORS] ALLOWED_ORIGINS não definida: nenhuma origem externa será aceita.');
    origin = false;
  } else {
    origin = true;
  }
  return {
    origin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
  };
};
