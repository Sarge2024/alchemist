# Fase 4 — Regras do Firestore e do Storage

Objetivo: cada usuário mexe só no que é dele; admin por papel. Branch: `fix/fase-4-regras`.
Antes de editar: copiar `firestore.rules` → `firestore.rules.bak` e `storage.rules` → `storage.rules.bak`.

## F4-01 Custom claim `role`
- Ao mudar papel (F1-05) e no script F1-03, gravar `setCustomUserClaims(uid, { role })`.
- Usuários Supabase sem conta Firebase: registrar em PERGUNTAS.md como o Lounge (Firestore) os autentica hoje antes de mudar regras.

## F4-02 `firestore.rules`
| Coleção | Regra nova |
| --- | --- |
| `recipes` | `read: true`; `write: false` (escrita só pelo backend/Admin SDK) — confirmar antes que nenhum código cliente grava aqui (`grep -rn "collection(db, 'recipes'" src`) |
| `users/{uid}` | dono lê/grava; cliente não altera `role`, `xp`, `level`, `isAdmin` (`request.resource.data.diff(resource.data).affectedKeys().hasOnly([...])`) |
| `public_profiles/{uid}` | `read: true`; escrita do dono só `name`, `avatar` |
| `lounge_messages` | create: `request.resource.data.senderId == request.auth.uid`, `text.size() <= 2000`, sem campo `status`; update/delete: dono ou `token.role == 'ADMIN'` |
| `daily_summaries/{id}` | read: true; sem update direto; votos em `daily_summaries/{id}/votes/{uid}` (create/delete só o próprio uid) |
| `reviews`, `library` | trocar e-mail fixo por `request.auth.token.role == 'ADMIN'` |

- Ajustar o frontend que lê `users` de terceiros para `public_profiles` (ex.: `ChefList.tsx`, `ActiveCollaborators.tsx`, `LoungeChat.tsx`) e os votos do `MuralDeAtas.tsx`.
- Testes: `npm i -D @firebase/rules-unit-testing`; `src/tests/firestore.rules.test.ts` contra o emulador.

## F4-03 `storage.rules`
- `users/{uid}/**`: só o dono grava; `request.resource.size < 5 * 1024 * 1024` e `contentType.matches('image/.*')`.
- `public/**`: leitura aberta; escrita `token.role == 'ADMIN'`.
- Conferir os caminhos reais de upload no código antes de fechar.

## F4-04 [HUMANO] Publicação
- `firebase deploy --only firestore:rules,storage` primeiro no projeto de teste, depois produção.
