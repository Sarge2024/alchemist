/**
 * Validação de entrada da API de produtos (F3-03).
 */

/** Só dígitos, 8 a 14 (formatos GTIN). Usado na busca por código de barras. */
export const isBarcodeFormat = (value: string): boolean => /^\d{8,14}$/.test(value);

/**
 * GTIN-8, GTIN-12 (UPC-A), GTIN-13 (EAN-13) ou GTIN-14, com dígito verificador
 * GS1 válido.
 */
export const isValidGtin = (value: string): boolean => {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return false;
  const digits = value.split('').map(Number);
  const check = digits.pop()!;
  // Da direita para a esquerda, pesos 3, 1, 3, 1...
  const sum = digits
    .reverse()
    .reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
};

const NUMERIC_FIELDS = ['calories', 'protein', 'carbohydrates', 'lipids', 'portionSize', 'price', 'totalPackageSize'] as const;
const SHORT_TEXT_FIELDS = { brand: 100, portionUnit: 20, totalPackageUnit: 20 } as const;
const MAX_NAME = 200;
const MAX_URL = 2048;
const MAX_ALLERGENS = 30;
const MAX_ALLERGEN_LENGTH = 60;

const isBlank = (v: unknown) => v === undefined || v === null || v === '';

/**
 * Valida o corpo de cadastro (POST) ou atualização (PATCH) de produto.
 * Devolve a lista de erros (vazia se estiver tudo certo).
 */
export const validateProductInput = (body: any, mode: 'create' | 'update'): string[] => {
  const errors: string[] = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['Corpo da requisição inválido.'];

  if (mode === 'create') {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      errors.push('Nome do produto é obrigatório.');
    } else if (body.name.length > MAX_NAME) {
      errors.push(`Nome com no máximo ${MAX_NAME} caracteres.`);
    }
    if (!isBlank(body.barcode) && (typeof body.barcode !== 'string' || !isValidGtin(body.barcode))) {
      errors.push('Código de barras inválido (EAN/GTIN de 8, 12, 13 ou 14 dígitos, com dígito verificador).');
    }
    if (!isBlank(body.allergens)) {
      const a = body.allergens;
      if (!Array.isArray(a) || a.length > MAX_ALLERGENS
        || !a.every((x: unknown) => typeof x === 'string' && x.length <= MAX_ALLERGEN_LENGTH)) {
        errors.push(`Alérgenos: lista de até ${MAX_ALLERGENS} textos de até ${MAX_ALLERGEN_LENGTH} caracteres.`);
      }
    }
  }

  for (const field of NUMERIC_FIELDS) {
    const v = body[field];
    if (isBlank(v)) continue;
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
    if (!Number.isFinite(n) || n < 0) errors.push(`${field} deve ser um número maior ou igual a zero.`);
  }

  for (const [field, max] of Object.entries(SHORT_TEXT_FIELDS)) {
    const v = body[field];
    if (!isBlank(v) && (typeof v !== 'string' || v.length > max)) {
      errors.push(`${field} deve ser um texto de até ${max} caracteres.`);
    }
  }

  if (!isBlank(body.imageUrl)) {
    const v = body.imageUrl;
    if (typeof v !== 'string' || v.length > MAX_URL || !/^https?:\/\//i.test(v)) {
      errors.push('imageUrl deve ser uma URL http(s).');
    }
  }

  return errors;
};
