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
