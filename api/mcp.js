import { timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { PostgresHospitalStore } from "../postgres-store.js";
import { createMcpServer } from "../mcp-tools.js";

export const config = { maxDuration: 30 };

let store;

function authorized(req, res) {
  const apiKey = process.env.MCP_API_KEY;
  if (!apiKey || Buffer.byteLength(apiKey) < 32) {
    res.status(503).json({ error: "MCP_API_KEY must be configured with at least 32 bytes." });
    return false;
  }
  const authorization = req.headers.authorization || "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expectedBuffer = Buffer.from(apiKey);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  return true;
}

async function getStore() {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) throw new Error("Set DATABASE_URL or POSTGRES_URL in Vercel project environment variables.");
  if (!store) store = new PostgresHospitalStore(connectionString);
  try {
    await store.initialize();
  } catch (error) {
    store = undefined;
    throw error;
  }
  return store;
}

export default async function handler(req, res) {
  if (!authorized(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Only POST is supported for this stateless MCP endpoint." });
  }

  let transport;
  let server;
  try {
    const hospitalStore = await getStore();
    server = createMcpServer(hospitalStore);
    transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("Vercel MCP request failed:", error.message);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: req.body?.id ?? null,
      });
    }
  } finally {
    if (transport) await transport.close();
    if (server) await server.close();
  }
}
