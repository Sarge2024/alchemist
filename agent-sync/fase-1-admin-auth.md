# Fase 1 — Autenticação e autorização de admin

Objetivo: rotas de administração exigem token do usuário + papel ADMIN. Branch: `fix/fase-1-admin-auth`.

## F1-01 Ordem de middlewares (`server.ts`)
- Mover `app.use(cors(...))` e `app.use(express.json())` para logo após `const app = express();`, antes de todos os `app.use('/api/...')`.
- Aceite: `POST /api/gamification/event` com JSON recebe `req.body` preenchido.

## F1-02 `src/infra/middlewares/requireRole.ts`
```ts
export const requireRole = (...roles: Role[]) => async (req, res, next) => {
  // pressupõe authenticateFirebase antes; req.user.uid
  // busca prisma.user.findUnique({ where: { id/uid } }) — confirmar o campo real no schema.prisma
  // cache em memória 60 s por uid
  // 401 se sem req.user; 403 se papel fora de `roles`
};
```
- Conferir no `prisma/schema.prisma` qual campo do `User` guarda o uid do Supabase/Firebase e o `enum Role`. Se não houver campo adequado, registrar em PERGUNTAS.md antes de criar migration.

## F1-03 Migração de papéis
- Script `scripts/migrate-roles.ts`: o usuário `sagacitas.sistemas@gmail.com` recebe `ADMIN`; demais mantêm o papel atual ou `USER`. Rodar em modo `--dry-run` primeiro e gravar a saída no LOG.

## F1-04 Aplicar nas rotas
- `adminRouter.ts` (todas), `apiKeysRouter.ts`, `adminIngredientsRouter.ts`: trocar `authenticateAPI` por `authenticateFirebase, requireRole('ADMIN')`.

## F1-05 `POST /api/admin/users/:uid/role`
- Body `{ role }` validado contra o `enum Role`.
- Impedir remover o último ADMIN. Atualizar Postgres e custom claim Firebase (`setCustomUserClaims`).
- Gravar auditoria (nova tabela `AdminAuditLog`: actorUid, action, targetUid, payload, createdAt).

## F1-06 Frontend
- Criar `src/lib/authHeaders.ts` a partir do `getAuthHeaders()` de `src/infra/services/apiKeysService.ts` e reaproveitar.
- `AdminDashboard.tsx`, `recipeService.ts` (~514) e chamadas de upload: `Authorization: Bearer`, sem `x-api-key`.

## F1-07 Rotas avulsas do `server.ts`
- `/api/upload`: usuário logado. `/api/library` POST/PUT/DELETE: ADMIN; GET: público ou logado (manter comportamento atual).
- `/api/avatars/:uid`, `/api/telemetry/*`, `/api/presence`: usuário logado e `uid` do token.

## F1-08 Middleware único de chave
- `src/infra/middlewares/apiKeyAuth.ts` substitui `authenticateAPI` e os três `authenticateApiKey` duplicados.
- Se a chave do servidor não estiver configurada: **recusar** (500 com log), exceto `NODE_ENV === 'development'`.

## F1-09 Testes
- `src/tests/adminAuth.test.ts` com supertest: sem token 401; usuário comum 403; ADMIN 200; só `x-api-key` 401.
