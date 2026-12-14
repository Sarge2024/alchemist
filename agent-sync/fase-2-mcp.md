# Fase 2 — Servidor MCP / Chef IA

Objetivo: Chef IA age só em nome do usuário logado, uma conexão por conversa. Branch: `fix/fase-2-mcp`.
Arquivo principal: `src/infra/mcp/mcpServer.ts`. Frontend: `src/components/RAGAssistant.tsx`.

## F2-01 Ticket + autenticação
- `POST /api/mcp/ticket` (authenticateFirebase): gera token aleatório, guarda `{ uid, expira: +60s }` em Map, uso único.
- `GET /api/mcp/sse?ticket=...`: valida e consome o ticket. Sem ticket válido → 401.
- `POST /api/mcp/message`: exige `authenticateFirebase` e confere dono da sessão.

## F2-02 Sessões
- Trocar `let sseTransport` por `Map<string, { transport, uid }>` indexado pelo `sessionId` do `SSEServerTransport`.
- Remover a entrada em `res.on('close')`.
- Uma instância de `Server` MCP por sessão (ou contexto por sessão), para que o handler saiba o `uid`.

## F2-03 Ferramentas sem `uid`
- Remover `uid` do `inputSchema` de `get_user_culinary_profile`, `update_user_culinary_profile`, `trigger_gamification_event`, `check_gamification_status`.
- O handler usa o `uid` da sessão. Ajustar o prompt do Chef IA se ele instruir o modelo a passar `uid`.

## F2-04 Gamificação
- Lista fechada de `eventType`. `QUIZ_ANSWERED_CORRECTLY` no máximo 10/dia por usuário (contar em `UserInteraction` ou tabela nova).
- Mesmo limite em `POST /api/gamification/event` (`gamificationRouter.ts`).

## F2-05 Perfil culinário
- Limitar cada campo de texto (ex.: 300 caracteres) e rejeitar campos desconhecidos.

## F2-06 [HUMANO] Hospedagem do MCP
- SSE longo não funciona bem em funções serverless da Vercel. Decidir: rotear `/api/mcp/*` para a Render ou migrar para Streamable HTTP. Agente: preparar comparação curta em PERGUNTAS.md.

## Aceite
- `/api/mcp/sse` sem ticket → 401. Duas abas com usuários diferentes funcionam juntas. Chamada de um usuário não altera XP de outro (teste automatizado).
