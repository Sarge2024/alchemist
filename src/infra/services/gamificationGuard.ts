import { prisma } from '../prisma/client';
import { GamificationService } from './GamificationService';

/**
 * Proteções de gamificação (F2-04): lista fechada de eventos por origem e
 * limite diário (janela móvel de 24 h) para eventos sensíveis.
 */

/** Eventos que o frontend pode enviar a POST /api/gamification/event. */
export const CLIENT_EVENT_TYPES = [
  'PROFILE_PARTIAL',
  'PROFILE_COMPLETE',
  'PROFILE_QUIZ',
  'RECIPE_PUBLISHED',
  'ARTICLE_PUBLISHED',
  'REVIEW_WITH_PHOTO',
  'PRODUCT_PURCHASED',
  'REFERRAL_CONFIRMED',
] as const;

/** Eventos que o Chef IA pode disparar pela ferramenta MCP. */
export const MCP_EVENT_TYPES = ['QUIZ_ANSWERED_CORRECTLY'] as const;

/** Máximo por usuário em 24 h. Eventos fora da lista não têm limite. */
export const DAILY_EVENT_LIMITS: Readonly<Record<string, number>> = {
  QUIZ_ANSWERED_CORRECTLY: 10,
};

const DAY_MS = 24 * 60 * 60 * 1000;

export type GamificationSource = 'client' | 'mcp';

export class GamificationEventError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

const allowedFor = (source: GamificationSource): readonly string[] =>
  source === 'mcp' ? MCP_EVENT_TYPES : CLIENT_EVENT_TYPES;

/** Lança 400 se o evento não for permitido para a origem. */
export const assertEventAllowed = (eventType: unknown, source: GamificationSource): string => {
  if (typeof eventType !== 'string' || !allowedFor(source).includes(eventType)) {
    throw new GamificationEventError(400, `Evento não permitido: ${String(eventType)}`);
  }
  return eventType;
};

/** Lança 429 se o usuário já atingiu o limite diário do evento. */
export const assertDailyLimit = async (uid: string, eventType: string): Promise<void> => {
  const limit = DAILY_EVENT_LIMITS[eventType];
  if (!limit) return;

  const count = await prisma.gamificationEventLog.count({
    where: { uid, eventType, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
  if (count >= limit) {
    throw new GamificationEventError(429, `Limite diário atingido para ${eventType} (${limit}).`);
  }
};

/**
 * Valida (lista + limite), processa o evento e registra se ele tiver limite.
 */
export const processGuardedEvent = async (
  uid: string,
  eventType: unknown,
  source: GamificationSource
) => {
  const type = assertEventAllowed(eventType, source);
  await assertDailyLimit(uid, type);

  const result = await GamificationService.processEvent(uid, type as any);

  if (DAILY_EVENT_LIMITS[type]) {
    await prisma.gamificationEventLog.create({ data: { uid, eventType: type, source } });
  }
  return result;
};
