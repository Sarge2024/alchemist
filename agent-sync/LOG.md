# LOG de execução

Uma entrada por tarefa concluída, mais recente no topo.

<!-- Modelo:
## AAAA-MM-DD — F1-02 requireRole
- Branch: fix/fase-1-admin-auth
- Arquivos: src/infra/middlewares/requireRole.ts (novo), ...
- Validação: npm run lint OK; npm test -- --run OK (N testes)
- Observações: ...
-->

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
