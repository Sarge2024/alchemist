# Contexto e diagnóstico (13/12/2026)

Projeto: Alchymist / Alquimia do Prato v2.1.2. Consumido pelo AlchymistWeb (Portal de Apoio Nutricional) via `/api/v1/public`.

## Problema central

`APP_API_KEY` e `VITE_APP_API_KEY` têm o mesmo valor, uma chave fixa também usada no AlchymistWeb. Tudo com `VITE_` vai para o bundle do navegador, e o `AdminDashboard.tsx` ainda exibe a chave na tela. Essa mesma chave é a única proteção de:

- todas as rotas de `src/infra/api/adminRouter.ts` (`authenticateAPI`);
- `api/admin/set-role.ts` (Vercel), que define custom claims no Firebase → **qualquer visitante pode virar ADMIN**;
- a API pública usada pelo AlchymistWeb.

## Achados com localização

| ID | Gravidade | Onde | Problema |
| --- | --- | --- | --- |
| A1 | Crítico | `.env`, `AdminDashboard.tsx` (~210, ~268, ~924), `recipeService.ts` (~514) | Chave de API exposta no navegador |
| A2 | Crítico | `api/admin/set-role.ts` | Altera papel do usuário só com a chave exposta |
| A3 | Crítico | `adminRouter.ts` linha ~138 `POST /set-role` | Sem autenticação nenhuma (hoje quebra só porque o body chega vazio) |
| A4 | Alto | `server.ts` linhas ~131-142 | `adminRouter`, `loungeRouter`, `chatRouter`, `gamificationRouter` montados antes de `cors()` e `express.json()` |
| A5 | Alto | `src/infra/mcp/mcpServer.ts` ~233-252 | MCP SSE sem login; `uid` vem do parâmetro da ferramenta; `sseTransport` global único |
| A6 | Alto | `src/infra/api/productsRouter.ts` | Sem autenticação, inclusive `POST /` |
| A7 | Alto | `storage.rules` | Qualquer logado lê e grava qualquer arquivo |
| A8 | Médio | `firestore.rules` | `recipes` sem email verificado; `daily_summaries` editável inteiro; `lounge_messages` sem checar `senderId`; admin por e-mail fixo |
| A9 | Médio | `server.ts` ~137 | CORS `origin: '*'` |
| A10 | Médio | `publicRecipesRouter.ts`, `publicIngredientsRouter.ts`, `managerRouter.ts`, `authenticateAPI.ts` | Checagem de chave duplicada 4x; libera tudo quando a chave está vazia |
| A11 | Médio | AlchymistWeb `apiService.ts`, `NutritionalEngineService.ts` | Chave no frontend; USDA nunca é consultada (`process.env` no navegador) |
| A12 | Baixo | raiz, docs | Scripts soltos, `api/index.js` versionado, docs desatualizados, 3 modelos Gemini diferentes |

## Arquitetura alvo de autenticação

| Camada | Quem | Como |
| --- | --- | --- |
| Usuário | Navegador | `Authorization: Bearer <token Supabase/Firebase>` → `authenticateFirebase` |
| Admin | Painel admin | token + `requireRole('ADMIN')` (papel no Postgres `User.role` e custom claim `role`) |
| Integração | BFF do AlchymistWeb | chave própria com escopo (tabela `ApiKey`, hash SHA-256), nunca `VITE_` |
