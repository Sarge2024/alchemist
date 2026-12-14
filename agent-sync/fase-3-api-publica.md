# Fase 3 — API pública, produtos, CORS e AlchymistWeb

Objetivo: integração com chave só de leitura, com escopo, revogável e com limite. Branch: `fix/fase-3-api-publica`.

## F3-01 Tabela `ApiKey`
- Migration Prisma: `scopes String[]`, `keyHash String @unique`, `keyPrefix String` (8 primeiros caracteres, para exibir). Deixar de gravar a chave em texto.
- Na criação (`apiKeysRouter`), mostrar a chave só uma vez na resposta.
- Script de migração para chaves já existentes (hash do valor atual) — registrar no LOG.

## F3-02 Escopos
- `apiKeyAuth(scope)` do F1-08: `/api/v1/public/*` e `/api/v1/manager/*` → `recipes:read`; ingredientes → `ingredients:read`.
- Cache de 60 s, já existente, mantido; revogação efetiva em até 60 s.

## F3-03 `productsRouter`
- `GET`: `apiKeyAuth('products:read')` ou usuário logado. `POST /`: usuário logado ou `products:write`; validar EAN (8/13 dígitos, dígito verificador) e campos.

## F3-04 Rate limit
- `npm i express-rate-limit`. 60/min por chave em `/api/v1/*`; 10/min por IP em `/api/fetch-html`; 20/min por usuário em `/api/chat`.

## F3-05 Cabeçalhos
- `ALLOWED_ORIGINS` (lista separada por vírgula) no `.env.example`; `cors({ origin: lista })`.
- `npm i helmet`; `app.use(helmet({ contentSecurityPolicy: false }))` inicialmente (CSP numa etapa posterior).
- `express.json({ limit: '1mb' })`.

## F3-06 [HUMANO] AlchymistWeb
- Projeto separado (`SAGACITAS_SaaS/AlchymistWeb/Alchymist-Web`). Itens: tudo via BFF, remover `VITE_DISHALCHEMISTS_API_BASE` direto, remover `isBff` do `apiService.ts`, usar `/search`, mover `NutritionalEngineService` (USDA) para o BFF.
- Ordem de deploy: BFF com a chave nova **antes** de trocar a chave no Alchymist.

## Aceite
- Chave revogada → 401 em até 60 s. Escopo errado → 403. 61ª req/min → 429. Origem fora da lista → erro de CORS.
