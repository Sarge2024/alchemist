# STATUS — quadro de tarefas

Atualize a coluna Estado ao iniciar e ao concluir cada tarefa. Uma tarefa por vez.

| ID | Fase | Tarefa | Depende de | Estado |
| --- | --- | --- | --- | --- |
| F0-01 | 0 | Desativar `api/admin/set-role.ts` (403 fixo) | — | CONCLUIDA |
| F0-02 | 0 | Remover `POST /set-role` do `adminRouter.ts` | — | CONCLUIDA |
| F0-03 | 0 | Remover exibição da chave e fallbacks `'dev_key'` no `AdminDashboard.tsx` | — | CONCLUIDA |
| F0-04 | 0 | [HUMANO] Gerar chaves novas e trocar nos painéis Vercel/Render; apagar `VITE_APP_API_KEY` | — | AGUARDANDO_HUMANO |
| F0-05 | 0 | [HUMANO] Verificar histórico git de `.env` e `*adminsdk*.json`; rotacionar se vazou | — | AGUARDANDO_HUMANO |
| F0-06 | 0 | [HUMANO] Revisar contas com papel ADMIN | — | AGUARDANDO_HUMANO |
| F0-07 | 0 | Remover o valor literal da `APP_API_KEY` usado como fallback em `RAGAssistant.tsx` e `Lounge.tsx` (achado novo) | — | CONCLUIDA |
| F1-01 | 1 | Corrigir ordem de middlewares no `server.ts` | F0-02 | CONCLUIDA |
| F1-02 | 1 | Criar `requireRole.ts` | F1-01 | CONCLUIDA |
| F1-03 | 1 | Script de migração que preenche `User.role` | F1-02 | CONCLUIDA |
| F1-04 | 1 | Aplicar auth+role em `adminRouter`, `apiKeysRouter`, `adminIngredientsRouter` | F1-02 | CONCLUIDA |
| F1-05 | 1 | Nova rota `POST /api/admin/users/:uid/role` com auditoria | F1-04 | AGUARDANDO_HUMANO |
| F1-06 | 1 | Helper `src/lib/authHeaders.ts` e troca de `x-api-key` por Bearer no frontend | F1-04 | CONCLUIDA |
| F1-07 | 1 | Proteger `/api/upload`, `/api/library`, `/api/avatars/:uid`, `/api/telemetry/*` | F1-02 | BLOQUEADA |
| F1-08 | 1 | Unificar middlewares de chave de API (recusar quando vazia) | F1-04 | CONCLUIDA |
| F1-09 | 1 | Testes supertest das rotas admin | F1-04 | CONCLUIDA |
| F2-01 | 2 | Ticket curto + auth no MCP SSE | F1-02 | CONCLUIDA |
| F2-02 | 2 | Sessões MCP por `sessionId` | F2-01 | CONCLUIDA |
| F2-03 | 2 | Remover `uid` dos `inputSchema` das ferramentas | F2-02 | CONCLUIDA |
| F2-04 | 2 | Lista fechada e limite diário de eventos de gamificação | F2-03 | CONCLUIDA |
| F2-05 | 2 | Validar tamanho dos campos de perfil culinário | F2-03 | CONCLUIDA |
| F2-06 | 2 | [HUMANO] Decidir: MCP só na Render ou Streamable HTTP | F2-02 | AGUARDANDO_HUMANO |
| F3-01 | 3 | `ApiKey`: `scopes` + hash SHA-256 (migration Prisma) | F1-08 | CONCLUIDA |
| F3-02 | 3 | Middleware com escopo nas rotas `/api/v1/*` | F3-01 | CONCLUIDA |
| F3-03 | 3 | Proteger `productsRouter` | F3-02 | CONCLUIDA |
| F3-04 | 3 | Rate limit (`express-rate-limit`) | F1-01 | CONCLUIDA |
| F3-05 | 3 | CORS com `ALLOWED_ORIGINS`, `helmet()`, limite de body | F1-01 | CONCLUIDA |
| F3-06 | 3 | [HUMANO] AlchymistWeb: tudo via BFF, sem chave no frontend, USDA no servidor | F3-02 | AGUARDANDO_HUMANO |
| F4-01 | 4 | Custom claim `role` no Firebase a partir do Postgres | F1-05 | PENDENTE |
| F4-02 | 4 | Novas `firestore.rules` + testes no emulador | F4-01 | PENDENTE |
| F4-03 | 4 | Novas `storage.rules` + testes | F4-01 | PENDENTE |
| F4-04 | 4 | [HUMANO] Publicar regras (teste → produção) | F4-02, F4-03 | AGUARDANDO_HUMANO |
| F5-01 | 5 | ADR `specs/003-auth-e-dados.md` (rascunho para decisão humana) | F4-04 | PENDENTE |
| F5-02 | 5 | `aiModels.ts` com nomes dos modelos Gemini | — | PENDENTE |
| F5-03 | 5 | Limpar raiz; `api/index.js` no `.gitignore`; `.env.example` | F1-09 | PENDENTE |
| F5-04 | 5 | Atualizar `AGENTS.md`, README, `specs/000`, `specs/002`, `lessons-learned.md` | F5-03 | PENDENTE |
| F5-05 | 5 | CI: testes antes do build + checagem de segredo em `dist/` | F1-09 | PENDENTE |
