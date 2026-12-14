/**
 * POST /api/admin/set-role — DESATIVADO (Fase 0, F0-01)
 *
 * Este endpoint alterava custom claims do Firebase protegido apenas pela
 * APP_API_KEY, que estava exposta no navegador: qualquer visitante podia se
 * promover a ADMIN. Ele responde 403 até que a Fase 1 (F1-05) recrie a
 * funcionalidade no Express com token do usuário + requireRole('ADMIN') e
 * auditoria. Não apagar: o arquivo marca o ponto de substituição.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-key");

  if (req.method === "OPTIONS") return res.status(200).end();

  return res.status(403).json({ error: "Endpoint desativado" });
}
