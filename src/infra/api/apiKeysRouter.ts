import { Router, Request, Response } from 'express';
import { prisma } from '../prisma/client';
import { authenticateFirebase } from '../auth/firebaseAuthMiddleware';
import { requireRole } from '../middlewares/requireRole';
import crypto from 'crypto';
import { API_SCOPES, clearApiKeyCache, hashApiKey, isApiScope } from '../middlewares/apiKeyAuth';

export const apiKeysRouter = Router();

// Escopos padrão de uma chave nova: só leitura.
const DEFAULT_SCOPES = ['recipes:read', 'ingredients:read', 'products:read'];

// Campos devolvidos na listagem: nunca o hash.
const PUBLIC_FIELDS = {
  id: true,
  name: true,
  keyPrefix: true,
  scopes: true,
  createdAt: true,
  lastUsedAt: true,
  isActive: true,
} as const;


// GET /api/admin/api-keys — Listar todas as chaves de API
apiKeysRouter.get('/admin/api-keys', authenticateFirebase, requireRole('ADMIN'), async (req: Request, res: Response) => {
  try {
    const apiKeys = await prisma.apiKey.findMany({
      select: PUBLIC_FIELDS,
      orderBy: { createdAt: 'desc' }
    });
    res.json({ data: apiKeys, availableScopes: API_SCOPES });
  } catch (error: any) {
    console.error('[ApiKeys API] Erro ao listar chaves de API:', error);
    res.status(500).json({ error: 'Erro interno ao buscar chaves de API' });
  }
});

// POST /api/admin/api-keys — Criar nova chave de API
apiKeysRouter.post('/admin/api-keys', authenticateFirebase, requireRole('ADMIN'), async (req: Request, res: Response) => {
  try {
    const { name, scopes } = req.body ?? {};
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'O nome da chave é obrigatório.' });
    }

    let keyScopes: string[] = DEFAULT_SCOPES;
    if (scopes !== undefined) {
      if (!Array.isArray(scopes) || scopes.length === 0 || !scopes.every(isApiScope)) {
        return res.status(400).json({
          error: `Escopos inválidos. Use um ou mais de: ${API_SCOPES.join(', ')}.`
        });
      }
      keyScopes = Array.from(new Set(scopes));
    }

    // Gerar uma chave segura: prefixo + 32 bytes randômicos hex
    const rawKey = crypto.randomBytes(32).toString('hex');
    const newKeyString = `ak_live_${rawKey}`;

    // Só o hash vai para o banco. A chave aparece uma única vez, nesta resposta.
    const newApiKey = await prisma.apiKey.create({
      data: {
        name,
        keyHash: hashApiKey(newKeyString),
        keyPrefix: newKeyString.slice(0, 12),
        scopes: keyScopes,
        isActive: true
      },
      select: PUBLIC_FIELDS
    });

    res.status(201).json({ data: { ...newApiKey, key: newKeyString } });
  } catch (error: any) {
    console.error('[ApiKeys API] Erro ao criar chave de API:', error);
    res.status(500).json({ error: 'Erro interno ao criar chave de API' });
  }
});

// DELETE /api/admin/api-keys/:id — Revogar/Deletar chave de API
apiKeysRouter.delete('/admin/api-keys/:id', authenticateFirebase, requireRole('ADMIN'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    await prisma.apiKey.delete({
      where: { id }
    });
    // Revogação imediata nesta instância; nas demais, em até 60 s (cache).
    clearApiKeyCache();

    res.json({ success: true, message: 'Chave de API revogada com sucesso.' });
  } catch (error: any) {
    console.error('[ApiKeys API] Erro ao revogar chave de API:', error);
    res.status(500).json({ error: 'Erro interno ao revogar chave de API' });
  }
});
