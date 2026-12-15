# Perguntas e bloqueios

O agente registra aqui; o humano responde logo abaixo de cada item.

<!-- Modelo:
## [ID da tarefa] Título curto — ABERTA
**Pergunta:** ...
**Contexto:** arquivos, o que foi encontrado
**Opções:** A) ... B) ...
**Resposta (humano):**
-->

## [F0-04 / F0-05] A chave já vazou publicamente: rotação é urgente — ABERTA
**Pergunta:** Pode rotacionar a `APP_API_KEY` agora (antes da Fase 1), mantendo `VITE_APP_API_KEY` temporariamente com o valor novo?
**Contexto:**
- F0-05 verificado pelo agente: `.env` e `*adminsdk*.json` **nunca** foram commitados (`git log --all` sem resultado). As chaves Gemini, Firecrawl, USDA, Blob e a chave de serviço Firebase não vazaram por esse caminho.
- Porém o valor da `APP_API_KEY` estava escrito no código-fonte como fallback (F0-07) desde o commit ebcb77f, e o repositório `Sarge2024/alchemist` é **público**. Qualquer pessoa pode ler a chave no histórico do GitHub. Remover do código (feito) não resolve; só a troca do valor resolve.
- Apagar `VITE_APP_API_KEY` agora (como o F0-04 descreve) quebra ~40 chamadas no frontend, não só no painel admin: Profile, Submit, RecipeDetail, Lounge, RAGAssistant, Acervo, Categories, Mercado, ManageRecipes, RegisterCollaborator, AlchemistPanel, TelemetryTracker, WelcomePopup, MemberService, loungeService, libraryService, AdminAvataresSelos, AdminUsageRanking, AdminKnowledgeWallet.
**Opções:**
- A) (recomendada) Rotacionar já: nova `APP_API_KEY` = nova `VITE_APP_API_KEY` na Vercel/Render/`.env` e no BFF do AlchymistWeb. A chave nova continua no bundle do navegador, mas sai do histórico público do git. Apagar `VITE_APP_API_KEY` só depois do F1-06.
- B) Seguir o F0-04 como escrito (apagar `VITE_` já) e aceitar o site quebrado até o F1-06.
**Resposta (humano):**

## [F1-06] Escopo do F1-06 é menor que o uso real de `VITE_APP_API_KEY` — ABERTA
**Pergunta:** Ampliar o F1-06 para trocar `x-api-key` por `Authorization: Bearer` em todos os ~40 pontos listados acima (não só `AdminDashboard.tsx`, `recipeService.ts` e uploads)?
**Contexto:** o F1-06 hoje cita 3 lugares. Sem os demais, não dá para apagar `VITE_APP_API_KEY` sem quebrar o site. Algumas rotas chamadas (ex.: `/api/lounge`, `/api/chat`, telemetria) precisarão aceitar token de usuário em vez de chave; isso pode exigir ajustes de backend além do F1-04/F1-07.
**Opções:** A) Ampliar o F1-06 (recomendado). B) Criar tarefa F1-10 separada.
**Resposta (humano):**

## [F0-01] Troca de papel pelo painel fica parcialmente quebrada até F1-05 — INFORMATIVO
`MemberService.updateMemberRole` grava o papel no Firestore e em seguida chama `/api/admin/set-role`, que agora responde 403. O papel muda no Firestore, mas o custom claim não. A tela mostra erro. Comportamento esperado da contenção; resolvido no F1-05.

## [F1-05] Aplicar a migração `AdminAuditLog` no banco — ABERTA
**Pergunta:** Posso aplicar a migração (ou você aplica)?
**Contexto:** `prisma/migrations/20261213120000_admin_audit_log/migration.sql` só cria a tabela `AdminAuditLog` e 2 índices; não altera dados. O `DATABASE_URL` do `.env` aponta para o Postgres do Supabase (produção). O projeto vinha usando `db push`, mas o histórico de migrações está em dia (`migrate status` OK), então `npx prisma migrate deploy` aplica só esta. Até aplicar, `POST /api/admin/users/:uid/role` responde 500.
**Opções:** A) `npx prisma migrate deploy` (recomendado). B) `npx prisma db push`.
**Resposta (humano):**

## [F1-07] `/api/presence` não tem autenticação e o `sendBeacon` não manda cabeçalho — ABERTA
**Pergunta:** Como autenticar a presença?
**Contexto:** hoje qualquer pessoa pode chamar `POST /api/presence` com qualquer `uid` e marcar online/offline, além de sobrescrever `displayName`, `email` e `photoURL` desse usuário no Firestore (`server.ts` ~163). O `AuthContext.tsx` usa `fetch` normal e, no `beforeunload`, `navigator.sendBeacon`, que não envia `Authorization`.
**Opções:**
- A) (recomendada) `authenticateFirebase` aceita também o token no corpo (`accessToken`) só nesta rota; o `AuthContext` guarda o token atual num ref e o inclui no beacon. `uid`/`email` vêm do token; o body só define `isOnline` (e nome/foto do próprio usuário).
- B) Exigir token no `fetch` normal e aceitar o beacon sem token só para `isOnline: false` (risco: qualquer um derruba a presença de outro).
**Resposta (humano):**

## [F1-07] `/api/avatars/:uid` é chamada sem login e para perfil de outra pessoa — ABERTA
**Pergunta:** A regra "usuário logado e uid do token" quebra dois usos. Qual seguir?
**Contexto:** `RegisterCollaborator.tsx` chama `/api/avatars/new` sem login para mostrar os avatares de nível 1; `Profile.tsx` chama com `targetUid` (perfil visitado). A rota só lista o catálogo de avatares liberados por nível (dado pouco sensível).
**Opções:** A) (recomendada) Rota pública só leitura, sem chave; com token, usa o nível do próprio usuário e ignora o `:uid`. B) Exigir login e usar sempre o uid do token (cadastro sem login e perfil alheio mostram só os avatares de nível 1).
**Resposta (humano):**

## [F1-07] "WhatsApp (PDF)" passou a exigir login — ABERTA
**Pergunta:** Aceitar que visitantes não compartilhem o PDF da receita?
**Contexto:** `RecipeDetail.sharePDFToWhatsApp` gera o PDF e o envia por `/api/upload`, que agora exige usuário logado. O menu de compartilhar aparece para visitantes. Abrir o upload para anônimos reabre o abuso de armazenamento.
**Opções:** A) Aceitar e esconder/desabilitar o botão PDF para visitantes. B) Rota anônima separada só para PDF, com limite de tamanho e rate limit (F3-04).
**Resposta (humano):**

## [ambiente] Node 20 local quebra o cliente Supabase no servidor — INFORMATIVO
Ao importar `src/lib/supabase.ts` no Node v20.20.2 local, o `@supabase/supabase-js` lança "Node.js 20 detected without native WebSocket support". O servidor (`npm run dev`) importa esse arquivo via `firebaseAuthMiddleware`. Nos testes contornei com `ws`. Recomendo Node 22+ local (Node 20 está fora de suporte e a Vercel já recusa deploys com ele). Não alterei nada nisso.

## [F2-06] Hospedagem do MCP: SSE na Vercel × Render × Streamable HTTP — ABERTA
**Pergunta:** Onde e como servir o MCP?
**Contexto:** o MCP agora funciona com ticket e sessões em memória (`Map`). Isso pressupõe um único processo de longa duração: o `POST /message` precisa cair na mesma instância que abriu o `GET /sse`. Hoje nenhum cliente usa o MCP.
| Opção | Prós | Contras |
| --- | --- | --- |
| A) Manter SSE e rotear `/api/mcp/*` para a Render | Zero mudança de código; processo único segura as sessões | Duas hospedagens; Render free hiberna (primeira conexão lenta) |
| B) SSE na Vercel | Uma hospedagem só | Instâncias diferentes não compartilham o `Map`: mensagens dão 404 aleatórios; conexão longa consome tempo de função |
| C) Migrar para Streamable HTTP (SDK já instalado) em modo sem estado | Funciona em serverless; transporte atual recomendado pelo MCP; sem ticket (Bearer em cada POST) | Reescrever o transporte (~1 dia) e os testes; clientes antigos só-SSE deixam de conectar |
**Recomendação:** C quando houver um cliente real do MCP; até lá, A (ou deixar como está, já protegido).
**Resposta (humano):**

## [F2-04] Aplicar a migração `GamificationEventLog` — ABERTA
**Pergunta:** Aplicar junto com a do F1-05 (`npx prisma migrate deploy` aplica as duas)?
**Contexto:** `prisma/migrations/20261213130000_gamification_event_log/migration.sql` só cria uma tabela e um índice. Sem ela, a ferramenta de quiz do MCP retorna erro; o resto funciona.
**Resposta (humano):**

## [F3-01] Aplicar a migração `api_key_hash_scopes` — ABERTA
**Pergunta:** Aplicar junto com as outras duas (`npx prisma migrate deploy`)?
**Contexto:** `prisma/migrations/20261214120000_api_key_hash_scopes/migration.sql` converte a chave existente em hash e **apaga a coluna `key`** (não dá para recuperar o valor depois; quem usa a chave continua funcionando, porque a comparação é pelo hash). **O código novo depende dela:** depois do deploy desta branch, sem a migração, qualquer chave de integração dá 401 e o painel de chaves dá erro (a chave do servidor continua funcionando). Ordem: aplicar a migração e fazer o deploy juntos.
**Resposta (humano):**

## [F3-05] Definir `ALLOWED_ORIGINS` na Vercel antes do deploy — ABERTA
**Pergunta:** Quais origens externas chamam esta API pelo navegador?
**Contexto:** sem a variável, a produção não aceita nenhuma origem externa. O próprio site (mesma origem) não é afetado. O BFF do AlchymistWeb chama servidor a servidor, sem CORS. Mas o `apiService.ts`/`productService.ts` do AlchymistWeb ainda podem chamar direto do navegador (F3-06); nesse caso, incluir a origem dele. Se `www.` e o domínio sem `www` servirem o site, incluir os dois só se um chamar a API do outro.
**Resposta (humano):**

## [F3-04/F3-02] Efeitos colaterais a confirmar — INFORMATIVO
- Chave de integração (tabela `ApiKey`) deixou de funcionar em lounge/chat/gamificação/avatares (403). A única existente nunca foi usada; o app usa a chave do servidor.
- Chat: o limite "por usuário" usa o `userId` enviado pelo cliente, então é contornável; o teto de 60/min por IP não é. Some quando o chat passar a usar token (correção do uso de chaves que ficou para depois).
- Rate limit em memória: na Vercel cada instância conta separado. Se precisar de limite exato, usar um store compartilhado (Redis/Upstash).
- `helmet` envia `X-Frame-Options: SAMEORIGIN`: o site não abre mais dentro de iframe de outro domínio (ex.: preview do AI Studio). Se isso for usado, avisar.
