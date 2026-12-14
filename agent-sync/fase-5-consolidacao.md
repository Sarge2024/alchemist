# Fase 5 — Consolidação, limpeza e documentação

Sem mudança de comportamento. Branch: `chore/fase-5-consolidacao`.

## F5-01 ADR (rascunho)
- `specs/003-auth-e-dados.md`: opções para login único (Supabase) e prazo para desligar Firebase Auth; o que fica no Firestore (Lounge, presença, atas) e o que vai para o Postgres. Marcar como "Proposta — aguardando decisão".

## F5-02 Modelos de IA
- `src/infra/services/aiModels.ts` exporta `CHAT_MODEL`, `MODERATION_MODEL`, `EMBEDDING_MODEL` (lidos de env com padrão). Trocar as strings soltas (`gemini-3-flash-preview`, `gemini-2.5-flash`, `gemini-1.5-flash`).

## F5-03 Limpeza
- Mover para `scripts/dev/` (ou apagar, listando no LOG): `test-*`, `test_*`, `check-*`, `check_*`, `simulate-*`, `simular_*`, `list_*`, `list-*`, `query_*`, `scratch.ts`, `fix-zombies.ts`, `get_images.ts`, `migrate-library.ts`.
- Imagens da raiz (`*.jpg`, `*.webp`) → `public/images/` se usadas; senão listar no LOG para o humano decidir.
- Apagar `schema.sql` (vazio), `patch.diff`, `seed.log`, `server.log`.
- `.gitignore`: acrescentar `api/index.js`, `*.bak`. `git rm --cached api/index.js`.
- Criar `.env.example` com todos os nomes de variáveis e valores vazios.
- **Não** mover nem apagar `sagacitas-financeiro-firebase-adminsdk-*.json`: registrar em PERGUNTAS.md para o humano tirar da pasta.

## F5-04 Documentação
- `AGENTS.md`: Vitest existe; `.env` não vai para o git; porta real; nova autenticação; regra "nenhum segredo com `VITE_`".
- README: `.env` (não `.env.local`).
- `specs/000` e `specs/002`: caminho `Alchymist`, chaves com escopo, porta.
- `.agents/memory/lessons-learned.md`: novas regras de segurança.
- Alinhar porta 4005 vs 11000 (perguntar qual vale antes).

## F5-05 CI
- `.github/workflows/deploy.yml`: `npm test -- --run` antes do build.
- Passo que falha se `dist/` contiver segredo: `! grep -rEq "(sk-|AIza|fc-)[A-Za-z0-9_-]{16,}" dist/`.
- `npm audit --omit=dev` com resultado no LOG.
