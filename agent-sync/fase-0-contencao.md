# Fase 0 — Contenção imediata

Objetivo: fechar hoje a escalada para ADMIN. Branch: `fix/fase-0-contencao`.

## F0-01 Desativar `api/admin/set-role.ts`
- Substituir o corpo do handler por `return res.status(403).json({ error: "Endpoint desativado" });` mantendo o CORS/OPTIONS.
- Não apagar o arquivo: a Fase 1 recria a funcionalidade no Express.
- Aceite: `POST /api/admin/set-role` com qualquer chave devolve 403.

## F0-02 Remover `POST /set-role` do `adminRouter.ts`
- Apagar o bloco `router.post("/set-role", ...)` (linha ~138). Remover o import de `userService` se ficar sem uso.
- Aceite: `npm run lint` verde; rota inexistente (404).

## F0-03 Parar de exibir a chave no painel
- `src/pages/AdminDashboard.tsx`: remover o bloco que mostra `import.meta.env.VITE_APP_API_KEY` (~linha 920-930).
- Remover os fallbacks `|| 'dev_key'` (~linhas 210 e 268). Até a Fase 1, essas chamadas podem falhar: é esperado.
- Aceite: `grep -rn "VITE_APP_API_KEY\|dev_key" src/pages` não retorna o bloco de exibição.

## F0-04 [HUMANO] Rotacionar chaves
- `openssl rand -hex 32` duas vezes → `INTERNAL_API_KEY` e `PARTNER_API_KEY_ALCHYMISTWEB`.
- Trocar `APP_API_KEY` na Vercel e Render; apagar `VITE_APP_API_KEY` dos ambientes e do `.env` local.
- Atualizar o BFF do AlchymistWeb com a chave de parceiro (no servidor, sem `VITE_`).

## F0-05 [HUMANO] Histórico git
- `git log --all --oneline -- .env '*adminsdk*.json'`
- Se houver resultado: rotacionar Gemini, Firecrawl, USDA, Blob, Supabase service key e gerar nova chave de serviço Firebase.

## F0-06 [HUMANO] Revisar admins
- Firebase Auth (custom claims) e `User.role` no Postgres. Rebaixar quem não for reconhecido.
