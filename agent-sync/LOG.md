# LOG de execução

Uma entrada por tarefa concluída, mais recente no topo.

<!-- Modelo:
## AAAA-MM-DD — F1-02 requireRole
- Branch: fix/fase-1-admin-auth
- Arquivos: src/infra/middlewares/requireRole.ts (novo), ...
- Validação: npm run lint OK; npm test -- --run OK (N testes)
- Observações: ...
-->

## 2026-12-14 — Fase 3 (F3-01 a F3-05) API pública
- Branch: fix/fase-3-api-publica
- Dependências novas: `express-rate-limit` 8, `helmet` 8.
- **F3-01** `prisma/schema.prisma`: `ApiKey.key` removido; entram `keyHash` (único), `keyPrefix` e `scopes String[]`. Migração `prisma/migrations/20261214120000_api_key_hash_scopes/migration.sql` (**não aplicada**) converte as chaves existentes no próprio SQL (`sha256()` nativo do Postgres), sem script separado: hash do valor atual, prefixo de 12 caracteres e escopos `recipes:read, ingredients:read, products:read, products:write` (o acesso que já tinham na prática). Havia 1 chave no banco ("Alchymist-Web", nunca usada). `apiKeysRouter`: grava só hash/prefixo, devolve a chave uma única vez, aceita `scopes` (padrão: só leitura), listagem não devolve o hash, revogação limpa o cache local. `AdminDashboard` + `apiKeysService`: escolha de escopos, aviso "copie agora", tabela mostra prefixo e escopos.
  - Desvio do plano: prefixo com 12 caracteres, não 8 (os 8 primeiros são sempre `ak_live_`).
- **F3-02** `apiKeyAuth.ts`: busca pelo hash; `requireApiScope(scope)`; `apiKeyAuth` sem escopo passa a aceitar **só a chave do servidor** (chave de integração recebe 403 em lounge/chat/gamificação/avatares). A chave do servidor vale para todos os escopos. Cache de 60 s mantido. `/api/v1/public` (receitas) e `/api/v1/manager` → `recipes:read`; ingredientes → `ingredients:read`. O router de receitas aplica o middleware só em `/recipes`, `/search` e `/categories`, porque divide o prefixo com o de ingredientes.
- **F3-03** `productsRouter`: GETs com usuário logado ou `products:read`; POST e PATCH com usuário logado ou `products:write` (`apiKeyOrUser.ts`, novo). `productValidation.ts` (novo): GTIN com dígito verificador; desvio do plano: aceita 8, 12 (UPC-A), 13 e 14 dígitos, não só 8/13, para não recusar UPC. Valida números ≥ 0, tamanhos de texto, `imageUrl` http(s), lista de alérgenos. `GET /barcode/:ean` aceita só dígitos (8–14), o que também impede injeção no caminho da URL do Open Food Facts.
- **F3-04** `rateLimits.ts` (novo): `/api/v1/*` 60/min por chave (hash) ou IP; `/api/fetch-html` 10/min por IP; `/api/chat` 20/min por `userId` + 60/min por IP (o `userId` vem do cliente e pode ser trocado; o teto por IP não). `app.set('trust proxy', 1)` para `req.ip` ser o IP real atrás da Vercel/Render. Contagem em memória: por instância na Vercel.
- **F3-05** `corsConfig.ts` (novo): `ALLOWED_ORIGINS`; sem ela, nenhuma origem externa em produção e qualquer uma fora de produção. `PATCH` incluído nos métodos do CORS (necessário para produtos). `helmet` com CSP desligada, COOP `same-origin-allow-popups` (login com popup do Firebase) e CORP `cross-origin` (imagens de `/uploads` em outros sites). `express.json({ limit: '1mb' })`. `.env.example` criado só com `ALLOWED_ORIGINS` (lista completa fica para F5-03).
- Validação: npm run lint OK; npm test -- --run OK (9 arquivos, 93 testes). Novos: `publicApi.test.ts` (17, supertest com a ordem de middlewares do server.ts: escopos 401/403/200, revogada 401, produtos, 61ª req → 429, CORS dentro/fora da lista, helmet, corpo > 1 MB → 413), `apiKeysRouter.test.ts` (3), `apiKeyAuth.test.ts` ampliado (14, inclui revogação após 60 s com relógio simulado). Expressão SQL do hash conferida contra o Node com um SELECT sem tabela no banco (igual).
- Reinício: `server.ts` e `src/infra/**` mudaram → `npm run dev:repair`.

## 2026-12-13 — Fase 2 (F2-01 a F2-05) MCP / Chef IA
- Branch: fix/fase-2-mcp
- Diagnóstico antes de mexer: nenhum código do projeto (frontend, scripts Python, chat) usa `/api/mcp/*`; o Chef IA (`ragBackendService`) chama o Gemini sem function calling. `GET /api/mcp/sse` abria sem login (200), e toda mensagem falhava com 400 `stream is not readable` (o `express.json()` consumia o corpo). Decisão do humano: implementar a Fase 2 e deixar o MCP disponível.
- Arquivos: src/infra/mcp/mcpServer.ts (reescrito); src/infra/services/gamificationGuard.ts (novo); src/infra/api/gamificationRouter.ts (`/event`); prisma/schema.prisma (modelo `GamificationEventLog`); prisma/migrations/20261213130000_gamification_event_log/migration.sql (só `CREATE TABLE` + índice); specs/ERD.md (regenerado).
- F2-01: `POST /api/mcp/ticket` (Bearer) → ticket aleatório de 32 bytes, uso único, 60 s; `GET /api/mcp/sse?ticket=` → 401 sem ticket válido; `POST /api/mcp/message` exige Bearer e confere o dono da sessão (403 se for outro usuário, 404 se a sessão não existir).
- F2-02: `Map<sessionId, { transport, uid }>`, removido no `close`; um `Server` MCP por sessão. Corrigido o parse: `handlePostMessage(req, res, req.body)`.
- F2-03: nenhuma ferramenta tem `uid` no `inputSchema`; os handlers usam o uid da sessão (um `uid` enviado pelo modelo é ignorado). O prompt do Chef IA não pedia `uid`: sem alteração.
- F2-04: lista fechada por origem. MCP: só `QUIZ_ANSWERED_CORRECTLY`, no máximo 10 em 24 h (janela móvel, contado em `GamificationEventLog`). `POST /api/gamification/event`: só PROFILE_PARTIAL, PROFILE_COMPLETE, PROFILE_QUIZ, RECIPE_PUBLISHED, ARTICLE_PUBLISHED, REVIEW_WITH_PHOTO, PRODUCT_PURCHASED, REFERRAL_CONFIRMED (os que o frontend envia). Bloqueados no `/event`: WEEKLY_CHALLENGE_COMPLETED (100 XP), RECIPE_UPVOTE_RECEIVED, COLLABORATION_MESSAGE (só o lounge, no servidor), QUIZ_ANSWERED_CORRECTLY (só MCP). Evento fora da lista → 400; limite → 429. Lembrete: XP vira moedas do Mercado (1 a cada 10 XP).
- F2-05: `update_user_culinary_profile` aceita só `motivation_root`, `preferred_style` (até 300 caracteres) e `dietary_restrictions` (até 20 itens de até 100); campo desconhecido → erro.
- Não alterado (decisão do humano: "corrigimos posteriormente o uso de apikeys"): `/event` continua com `apiKeyAuth` e `uid` no corpo. Qualquer um com a chave do bundle ainda pode dar XP a outro usuário, mas só dos eventos da lista.
- Dependência: a migração `GamificationEventLog` não foi aplicada. Até lá, a ferramenta de quiz do MCP retorna erro; `/event` funciona (eventos do cliente não têm limite e não consultam a tabela).
- Validação: src/tests/mcpServer.test.ts (11 testes, HTTP + SSE reais: sem ticket 401, ticket de uso único, duas sessões simultâneas, sequestro de sessão 403, XP só do dono, nenhuma ferramenta com uid, lista fechada, limite, validação de perfil); src/tests/gamificationGuard.test.ts (15). lint OK; `npm test -- --run` OK (7 arquivos, 68 testes).

## 2026-12-13 — F1-09 Testes supertest das rotas admin
- Branch: fix/fase-1-admin-auth
- Arquivos: src/tests/adminAuth.test.ts (novo); devDependencies `supertest`, `@types/supertest`.
- Cobertura: `POST /api/admin/rebuild-index`, `GET /api/admin/api-keys`, `GET /api/admin/ingredients` → sem token 401; só `x-api-key` (inclusive a mestra) 401; token inválido 401; USER 403; ADMIN 200. `POST /api/admin/set-role` → 404. `POST /api/admin/users/:uid/role` com USER → 403. `authenticateFirebase` e `requireRole` reais; Supabase, Firebase e Prisma simulados.
- Validação: lint OK; `npm test -- --run` OK (5 arquivos, 42 testes).

## 2026-12-13 — F1-08 Middleware único de chave de API
- Branch: fix/fase-1-admin-auth
- Arquivos: src/infra/middlewares/apiKeyAuth.ts (novo); src/infra/middlewares/authenticateAPI.ts (removido); cópias locais de `authenticateApiKey` removidas de publicRecipesRouter, publicIngredientsRouter, managerRouter; loungeRouter, chatRouter, gamificationRouter e server.ts passam a usar `apiKeyAuth`.
- Comportamento: aceita `APP_API_KEY` (comparação em tempo constante) ou chave ativa da tabela `ApiKey` (cache 60 s). Sem `APP_API_KEY` configurada → 500, exceto `NODE_ENV=development`. Mudança: as rotas `/api/v1/public` e `/api/v1/manager` passam a aceitar também chaves da tabela `ApiKey` (antes só a mestra); base para F3-02.
- Atenção: `npm run dev` não define `NODE_ENV`; com `APP_API_KEY` vazia no `.env` local, as rotas com chave respondem 500.
- Validação: src/tests/apiKeyAuth.test.ts (9 testes); lint OK.

## 2026-12-13 — F1-07 Rotas avulsas do server.ts (PARCIAL — BLOQUEADA)
- Branch: fix/fase-1-admin-auth
- Feito: `/api/upload` e `/api/fetch-html` (incluída, chamada pelo `recipeService.scrapeRecipe`) → `authenticateFirebase`. `GET /api/library` → público (todo visitante já tinha acesso via chave do bundle). `POST/PUT/DELETE /api/library` → `authenticateFirebase` + `requireRole('ADMIN')`. `/api/telemetry/heartbeat` e `/pageview` → `authenticateFirebase`, `uid` do token (o do body é ignorado).
- Frontend: uploads em Acervo, AlchemistPanel, Categories, RecipeDetail (2), Submit; TelemetryTracker (deixa de mandar `uid`); libraryService (GET sem cabeçalho, gravações com Bearer).
- Pendente (ver PERGUNTAS.md): `/api/presence` (sem auth hoje; `sendBeacon` não envia cabeçalho) e `/api/avatars/:uid` (chamada sem login e para perfil alheio).
- Efeito: "WhatsApp (PDF)" em RecipeDetail passa a exigir login (o PDF é enviado por `/api/upload`).
- Validação: lint OK; testes OK. Não há teste automatizado de `server.ts` (o arquivo sobe o servidor ao ser importado).

## 2026-12-13 — F1-06 Helper de autenticação no frontend
- Branch: fix/fase-1-admin-auth
- Arquivos: src/lib/authHeaders.ts (novo: `getAuthToken`, `getAuthHeaders({ json })`). Removidas 3 cópias idênticas de `getAuthHeaders` (apiKeysService, ingredientAdminService, recipeService).
- Trocados para Bearer todos os chamadores de rotas de admin: AdminDashboard (uploads), AdminAvataresSelos (7), AdminKnowledgeWallet (2, também sem `localStorage.app_api_key`/`'development_key'`), AdminUsageRanking, ManageRecipes (check-keys), loungeService.getAnalyticsData, recipeService.scrapeRecipe, MemberService.syncCustomClaim (agora chama `POST /api/admin/users/:uid/role`).
- Fora do escopo (pergunta aberta): 14 arquivos ainda usam `VITE_APP_API_KEY` em rotas não-admin (lounge, chat, gamificação, avatares, presença etc.).
- Validação: `grep` — nenhum chamador de `/api/admin` usa mais a chave; lint OK; testes OK.

## 2026-12-13 — F1-05 Rota de troca de papel com auditoria (código pronto; migração NÃO aplicada)
- Branch: fix/fase-1-admin-auth
- Arquivos: prisma/schema.prisma (modelo `AdminAuditLog`); prisma/migrations/20261213120000_admin_audit_log/migration.sql (só `CREATE TABLE` + 2 índices, gerado com `prisma migrate diff` contra o banco); specs/ERD.md (regenerado pelo `prisma generate`); src/infra/services/roleService.ts (novo); rota `POST /api/admin/users/:uid/role` no adminRouter.
- Regras: papel validado contra o enum `Role` (400); usuário inexistente 404; impede remover o último ADMIN (409); Postgres + auditoria numa transação; limpa cache do `requireRole`; espelha `{ role }` no custom claim preservando os demais. Conta só Supabase (sem usuário no Firebase Auth) → `claimSynced: false`. Falha no Firebase não desfaz o Postgres.
- Antes: `prisma migrate status` → em dia (1 migração); `migrate diff` banco × schema → vazio (o projeto vinha usando `db push`).
- Falta (humano): aplicar a migração. Até lá a rota responde 500 (tabela inexistente).
- Validação: src/tests/roleService.test.ts (6 testes); lint OK.

## 2026-12-13 — F1-04 Auth + papel nas rotas de admin
- Branch: fix/fase-1-admin-auth
- Arquivos: adminRouter.ts (16 rotas: `authenticateAPI` → `authenticateFirebase, requireRole('ADMIN')`); apiKeysRouter.ts (3) e adminIngredientsRouter.ts (9): `requireAdmin` local removido, trocado por `requireRole('ADMIN')`.
- Validação: script com as rotas montadas: sem nada → 401; só `x-api-key` (chave do `.env`) → 401, em analytics, rebuild-index, usage-ranking, api-keys, ingredients/pending. lint OK; testes OK.
- Efeito: `rebuild-index` não pode mais ser chamado por curl com `x-api-key` (specs/001 e walkthroughs citam isso); agora exige token de ADMIN.

## 2026-12-13 — F1-03 Migração de papéis
- Branch: fix/fase-1-admin-auth
- Arquivos: scripts/migrate-roles.ts (novo; `--dry-run`; e-mail configurável por `BOOTSTRAP_ADMIN_EMAIL`).
- Saída do dry-run (somente leitura, banco Supabase): contagem `{ ADMIN: 3, USER: 25, COLLABORATOR: 7 }`; o e-mail administrador já é ADMIN → nada a gravar. Contas ADMIN: `sa***@gmail.com` (sagacitas sistemas), `al***@gmail.com` (Alquimist Master), `al***@gmail.com` (alquimista master) → revisar no F0-06.
- Execução real não foi necessária.

## 2026-12-13 — F1-02 requireRole
- Branch: fix/fase-1-admin-auth
- Arquivos: src/infra/middlewares/requireRole.ts (novo; papel de `User.role` buscado por `User.uid`; cache 60 s; `clearRoleCache`); src/tests/requireRole.test.ts (7 testes).
- Validação: lint OK; testes OK (10).

## 2026-12-13 — F1-01 Ordem de middlewares
- Branch: fix/fase-1-admin-auth
- Arquivos: server.ts — `cors()` e `express.json()` movidos para antes dos routers admin, lounge, chat e gamification.
- Validação: script com o `gamificationRouter` real, `POST /event` com `{"eventType":"X"}`: ordem antiga → `Cannot destructure property 'uid' of 'req.body' as it is undefined`, sem cabeçalho CORS; ordem nova → 400 "uid and eventType are required", CORS `*`. lint OK; testes OK.
- Reiniciar o servidor (`npm run dev:repair`) após esta fase.

## 2026-12-13 — F0-07 Remover valor literal da chave do código (achado novo)
- Branch: fix/fase-0-contencao
- Arquivos: src/components/RAGAssistant.tsx (2 ocorrências), src/pages/Lounge.tsx (1): fallback literal trocado por `''`.
- Achado: o fallback literal é **idêntico** à `APP_API_KEY` do `.env` (comparado sem imprimir) e está no histórico desde o commit ebcb77f. O repositório `Sarge2024/alchemist` é **PÚBLICO** no GitHub → a chave vazou publicamente. Remover do código não desfaz o vazamento; só a rotação (F0-04) resolve.
- Validação: `git grep` do literal em `src` sem resultado; lint OK; testes OK.

## 2026-12-13 — F0-03 Parar de exibir a chave no painel
- Branch: fix/fase-0-contencao
- Arquivos: src/pages/AdminDashboard.tsx — removido o card "Chave de API Atual do Sistema (Frontend)"; fallbacks `|| 'dev_key'` removidos (linhas 210 e 268, uploads de imagem).
- Validação: `grep "VITE_APP_API_KEY\|dev_key" src/pages/AdminDashboard.tsx` → só as 2 linhas de header de upload, nenhuma exibição; lint OK; testes OK.

## 2026-12-13 — F0-02 Remover `POST /set-role` do adminRouter
- Branch: fix/fase-0-contencao
- Arquivos: src/infra/api/adminRouter.ts — bloco removido (o import de `userService` já havia sido retirado numa alteração local anterior, não commitada, que trocava a rota por escrita direta no Firestore; essa alteração também foi descartada junto com a rota).
- Validação: script tsx inspecionando `router.stack` → `/set-role` ausente (16 rotas restantes); lint OK; testes OK.
- Efeito esperado: nenhum chamador no frontend usa `/api/admin/set-role` do Express (o fetch vai para a função Vercel, ver F0-01).

## 2026-12-13 — F0-01 Desativar `api/admin/set-role.ts`
- Branch: fix/fase-0-contencao
- Arquivos: api/admin/set-role.ts — handler responde 403 `{ error: "Endpoint desativado" }`; OPTIONS/CORS mantidos; inicialização do Admin SDK removida do arquivo.
- Validação: script tsx com req/res simulados: POST sem chave → 403; POST com a chave do `.env` → 403; OPTIONS → 200. lint OK; testes OK (3).
- Efeito esperado: `MemberService.updateMemberRole` grava o papel no Firestore e depois falha em `syncCustomClaim` ("Endpoint desativado"). Trocar papel pelo painel fica parcialmente quebrado até F1-05.

## 2026-12-13 — Base antes da Fase 0
- `npm run lint` OK; `npm test -- --run` OK (1 arquivo, 3 testes). Branch `fix/fase-0-contencao` criada a partir de `main` levando 5 alterações locais não commitadas que já existiam (package.json, scripts/recover.sh, server.ts, src/infra/api/adminRouter.ts, src/lib/firebase.ts).
- Reinício: a Fase 0 altera `src/infra/api/adminRouter.ts`; se o dev server estiver rodando, reiniciar com `npm run dev:repair` (no momento da execução ele estava parado).

## 2026-12-13 — Criação da pasta
- Plano e tarefas criados a partir da revisão de segurança. Nenhum código alterado.
