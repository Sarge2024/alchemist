// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

vi.mock('../infra/prisma/client', () => ({ prisma: {} }));
vi.mock('../infra/services/GamificationService', () => ({ GamificationService: {} }));

import { assertEventAllowed, assertDailyLimit, GamificationEventError } from '../infra/services/gamificationGuard';

describe('gamificationGuard', () => {
  it.each(['PROFILE_PARTIAL', 'PROFILE_COMPLETE', 'RECIPE_PUBLISHED', 'ARTICLE_PUBLISHED', 'REVIEW_WITH_PHOTO', 'PRODUCT_PURCHASED', 'REFERRAL_CONFIRMED'])(
    'cliente pode enviar %s', (eventType) => {
      expect(assertEventAllowed(eventType, 'client')).toBe(eventType);
    });

  it.each(['WEEKLY_CHALLENGE_COMPLETED', 'RECIPE_UPVOTE_RECEIVED', 'COLLABORATION_MESSAGE', 'QUIZ_ANSWERED_CORRECTLY', 'INVENTADO', undefined])(
    'cliente não pode enviar %s (400)', (eventType) => {
      expect(() => assertEventAllowed(eventType, 'client')).toThrow(GamificationEventError);
    });

  it('MCP só pode enviar QUIZ_ANSWERED_CORRECTLY', () => {
    expect(assertEventAllowed('QUIZ_ANSWERED_CORRECTLY', 'mcp')).toBe('QUIZ_ANSWERED_CORRECTLY');
    expect(() => assertEventAllowed('RECIPE_PUBLISHED', 'mcp')).toThrow(GamificationEventError);
  });

  it('eventos sem limite não consultam o banco (rota funciona antes da migração)', async () => {
    await expect(assertDailyLimit('u', 'RECIPE_PUBLISHED')).resolves.toBeUndefined();
  });
});
