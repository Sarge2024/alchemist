import express from "express";
import { randomBytes } from "crypto";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import { prisma } from "../prisma/client";
import { RagBackendService } from "../services/ragBackendService";
import { GamificationService } from "../services/GamificationService";
import { processGuardedEvent } from "../services/gamificationGuard";
import { authenticateFirebase } from "../auth/firebaseAuthMiddleware";
import { getFirestore } from "firebase-admin/firestore";

/**
 * Servidor MCP do Chef IA (Fase 2).
 *
 * Fluxo de conexão:
 *  1. POST /api/mcp/ticket  (Bearer do usuário) → ticket de uso único, 60 s.
 *  2. GET  /api/mcp/sse?ticket=...               → abre a sessão SSE (EventSource
 *     não envia cabeçalhos, por isso o ticket).
 *  3. POST /api/mcp/message?sessionId=...  (Bearer do mesmo usuário).
 *
 * Cada sessão tem o próprio `Server` MCP, ligado ao uid do dono. As ferramentas
 * não recebem `uid`: sempre agem em nome do usuário da sessão.
 */

// ---------------------------------------------------------------------------
// Tickets (F2-01)
// ---------------------------------------------------------------------------

const TICKET_TTL_MS = 60 * 1000;
const tickets = new Map<string, { uid: string; expiresAt: number }>();

const purgeExpiredTickets = () => {
  const now = Date.now();
  for (const [ticket, entry] of tickets) {
    if (entry.expiresAt <= now) tickets.delete(ticket);
  }
};

export const issueTicket = (uid: string): string => {
  purgeExpiredTickets();
  const ticket = randomBytes(32).toString("base64url");
  tickets.set(ticket, { uid, expiresAt: Date.now() + TICKET_TTL_MS });
  return ticket;
};

/** Valida e consome o ticket (uso único). Retorna o uid ou null. */
export const consumeTicket = (ticket: unknown): string | null => {
  if (typeof ticket !== "string" || !ticket) return null;
  const entry = tickets.get(ticket);
  tickets.delete(ticket);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry.uid;
};

// ---------------------------------------------------------------------------
// Validação do perfil culinário (F2-05)
// ---------------------------------------------------------------------------

const PROFILE_TEXT_MAX = 300;
const RESTRICTIONS_MAX_ITEMS = 20;
const RESTRICTION_MAX_LENGTH = 100;
const PROFILE_FIELDS = new Set(["motivation_root", "preferred_style", "dietary_restrictions"]);

export const validateCulinaryProfileUpdate = (args: Record<string, unknown> = {}) => {
  const unknownFields = Object.keys(args).filter(key => !PROFILE_FIELDS.has(key));
  if (unknownFields.length) {
    throw new Error(`Campos não permitidos: ${unknownFields.join(", ")}`);
  }

  const update: Record<string, string | string[]> = {};
  for (const field of ["motivation_root", "preferred_style"] as const) {
    const value = args[field];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > PROFILE_TEXT_MAX) {
      throw new Error(`${field} deve ser texto de até ${PROFILE_TEXT_MAX} caracteres.`);
    }
    update[field] = value.trim();
  }

  const restrictions = args.dietary_restrictions;
  if (restrictions !== undefined) {
    const valid = Array.isArray(restrictions)
      && restrictions.length <= RESTRICTIONS_MAX_ITEMS
      && restrictions.every(item => typeof item === "string" && item.length <= RESTRICTION_MAX_LENGTH);
    if (!valid) {
      throw new Error(`dietary_restrictions deve ser lista de até ${RESTRICTIONS_MAX_ITEMS} textos de até ${RESTRICTION_MAX_LENGTH} caracteres.`);
    }
    update.dietary_restrictions = (restrictions as string[]).map(item => item.trim());
  }

  if (!Object.keys(update).length) throw new Error("Nenhum campo para atualizar.");
  return update;
};

// ---------------------------------------------------------------------------
// Ferramentas (F2-03: sem uid no inputSchema)
// ---------------------------------------------------------------------------

const TOOLS = [
  {
    name: "get_gastronomic_context",
    description: "Recupera artigos e receitas semânticas relevantes para um termo culinário.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "O termo ou contexto gastronômico procurado" },
      },
      required: ["query"],
    },
  },
  {
    name: "get_user_culinary_profile",
    description: "Recupera o perfil do usuário da conversa para o Chef IA entender preferências e restrições antes de responder.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "update_user_culinary_profile",
    description: "Salva insights psicológicos (Efeito ELIZA) ou restrições alimentares do usuário da conversa para longo prazo.",
    inputSchema: {
      type: "object",
      properties: {
        motivation_root: { type: "string", maxLength: PROFILE_TEXT_MAX, description: "A motivação subconsciente do usuário ao cozinhar (ex: 'Aliviar estresse', 'Impressionar amigos')." },
        preferred_style: { type: "string", maxLength: PROFILE_TEXT_MAX, description: "Estilo preferido de culinária (ex: 'Rústica', 'Sofisticada', 'Rápida')." },
        dietary_restrictions: { type: "array", maxItems: RESTRICTIONS_MAX_ITEMS, items: { type: "string", maxLength: RESTRICTION_MAX_LENGTH }, description: "Restrições alimentares identificadas." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "trigger_gamification_event",
    description: "Aciona um evento de gamificação para o usuário da conversa, quando ele responde corretamente a um quiz do Chef IA. Limite de 10 por dia.",
    inputSchema: {
      type: "object",
      properties: {
        eventType: { type: "string", enum: ["QUIZ_ANSWERED_CORRECTLY"], description: "Tipo de evento." },
        topic: { type: "string", description: "Tópico relacionado ao evento (ex: 'Reação de Maillard')." },
      },
      required: ["eventType"],
    },
  },
  {
    name: "check_gamification_status",
    description: "Verifica o status de gamificação do usuário da conversa: nível, XP, selos e contagem de eventos que pontuam.",
    inputSchema: { type: "object", properties: {} },
  },
];

const textResult = (text: string, isError = false) => ({
  content: [{ type: "text" as const, text }],
  ...(isError ? { isError: true } : {}),
});

/** Executa uma ferramenta em nome de `uid`. Exportado para testes. */
export const callTool = async (uid: string, name: string, args: Record<string, unknown> = {}) => {
  try {
    switch (name) {
      case "get_gastronomic_context": {
        const query = args.query;
        if (typeof query !== "string" || !query.trim()) return textResult("query é obrigatório.", true);
        return textResult(await RagBackendService.askGeminiWithContext(query));
      }

      case "check_gamification_status": {
        const profile = await GamificationService.getProfile(uid);
        if (!profile) return textResult("Perfil de gamificação não encontrado para o usuário da conversa.");

        const user = await prisma.user.findUnique({ where: { uid } });
        const interactions = user
          ? await prisma.userInteraction.findMany({ where: { userId: user.id } })
          : [];

        return textResult(`Status de Gamificação do Usuário:
Nível Atual: ${profile.nivel} (${profile.grau})
XP Total: ${profile.xp_total} / Meta Próximo Nível: ${profile.meta_nivel}
Selos Conquistados: ${profile.user?.badges.map((b: any) => b.badge.nome).join(", ") || "Nenhum"}

Eventos e Pontuações Registradas:
${interactions.length > 0 ? interactions.map((i: any) => `- Evento: ${i.eventType} | Contagem: ${i.count}`).join("\n") : "Nenhuma interação registrada ainda."}`);
      }

      case "get_user_culinary_profile": {
        const userDoc = await getFirestore().collection("users").doc(uid).get();
        const gamification = await GamificationService.getProfile(uid);

        if (!userDoc.exists) {
          return textResult(`Usuário não encontrado no Firestore. Gamificação Nível: ${gamification?.nivel || 1}`);
        }

        const userData = userDoc.data() || {};
        return textResult(JSON.stringify({
          displayName: userData.displayName || "Desconhecido",
          motivation_root: userData.motivation_root || "Não mapeado ainda",
          preferred_style: userData.preferred_style || "Não mapeado ainda",
          dietary_restrictions: userData.dietary_restrictions || [],
          gamification_level: gamification?.nivel || 1,
          gamification_xp: gamification?.xp_total || 0,
        }, null, 2));
      }

      case "update_user_culinary_profile": {
        const update = validateCulinaryProfileUpdate(args);
        await getFirestore().collection("users").doc(uid).set(update, { merge: true });
        return textResult("Perfil do usuário atualizado com sucesso.");
      }

      case "trigger_gamification_event": {
        const topic = typeof args.topic === "string" ? args.topic : "N/A";
        const result = await processGuardedEvent(uid, args.eventType, "mcp");
        return textResult(`Evento '${args.eventType}' processado com sucesso. Tópico: ${topic}. XP Ganho: ${result.xpGained}. Nível Atual: ${result.currentLevel}.`);
      }

      default:
        return textResult(`Ferramenta não encontrada: ${name}`, true);
    }
  } catch (error: any) {
    console.error(`[MCP] Erro na ferramenta ${name}:`, error?.message || error);
    return textResult(`Erro em ${name}: ${error?.message || "erro desconhecido"}`, true);
  }
};

/** Cria um servidor MCP ligado a um único usuário (F2-02). */
export const createMcpServer = (uid: string): Server => {
  const server = new Server(
    { name: "alchemist-mcp-server", version: "1.1.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    callTool(uid, request.params.name, (request.params.arguments || {}) as Record<string, unknown>)
  );
  return server;
};

// ---------------------------------------------------------------------------
// Rotas (F2-01 + F2-02)
// ---------------------------------------------------------------------------

const sessions = new Map<string, { transport: SSEServerTransport; uid: string }>();

/** Quantidade de sessões abertas (para testes e diagnóstico). */
export const activeSessionCount = () => sessions.size;

export function registerMcpRoutes(app: express.Express) {
  app.post("/api/mcp/ticket", authenticateFirebase, (req: any, res) => {
    res.json({ ticket: issueTicket(req.user.uid), expiresIn: TICKET_TTL_MS / 1000 });
  });

  app.get("/api/mcp/sse", async (req, res) => {
    const uid = consumeTicket(req.query.ticket);
    if (!uid) {
      return res.status(401).json({ error: "Ticket MCP inválido ou expirado." });
    }

    const transport = new SSEServerTransport("/api/mcp/message", res);
    sessions.set(transport.sessionId, { transport, uid });
    res.on("close", () => {
      sessions.delete(transport.sessionId);
    });

    await createMcpServer(uid).connect(transport);
  });

  app.post("/api/mcp/message", authenticateFirebase, async (req: any, res) => {
    const session = sessions.get(String(req.query.sessionId || ""));
    if (!session) {
      return res.status(404).json({ error: "Sessão MCP não encontrada." });
    }
    if (session.uid !== req.user.uid) {
      return res.status(403).json({ error: "Sessão MCP pertence a outro usuário." });
    }
    // O express.json() já leu o corpo: repassá-lo evita o erro "stream is not readable".
    await session.transport.handlePostMessage(req, res, req.body);
  });
}
