-- F3-01: a chave de API deixa de ser gravada em texto.
-- Converte as chaves existentes em hash SHA-256 + prefixo de exibição e
-- remove a coluna "key". sha256() é nativa no Postgres 11+.

-- AlterTable: colunas novas, ainda opcionais para receber os dados.
ALTER TABLE "ApiKey" ADD COLUMN "keyHash" TEXT,
ADD COLUMN "keyPrefix" TEXT,
ADD COLUMN "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Chaves existentes: hash do valor atual e os escopos que já tinham na
-- prática (leitura de receitas/ingredientes e leitura/escrita de produtos).
UPDATE "ApiKey"
SET "keyHash"   = encode(sha256(convert_to("key", 'UTF8')), 'hex'),
    "keyPrefix" = left("key", 12),
    "scopes"    = ARRAY['recipes:read', 'ingredients:read', 'products:read', 'products:write']::TEXT[];

ALTER TABLE "ApiKey" ALTER COLUMN "keyHash" SET NOT NULL,
ALTER COLUMN "keyPrefix" SET NOT NULL,
ALTER COLUMN "scopes" SET NOT NULL;

-- DropIndex
DROP INDEX "ApiKey_key_key";

-- AlterTable
ALTER TABLE "ApiKey" DROP COLUMN "key";

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
