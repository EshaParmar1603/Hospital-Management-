import { timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import seedData from "../data/mcp-demo-seed.json" with { type: "json" };
import { HospitalStore } from "../hospital-store.js";
import { createMcpServer } from "../mcp-tools.js";

export const config = { maxDuration: 30 };

let store;

function authorized(req, res) {
  const apiKey = process.env.MCP_API_KEY;
  if (!apiKey) return true;
  if (Buffer.byteLength(apiKey) < 32) {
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

function getStore() {
  if (!store) store = new HospitalStore(null, seedData);
  return store;
}

export default async function handler(req, res) {
  if (!authorized(req, res)) return;
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Only GET and POST are supported for this MCP endpoint." });
  }

  let transport;
  let server;
  const isEventStreamRequest = req.method === "GET";
  if (isEventStreamRequest && !req.headers.accept?.includes("text/event-stream")) {
    req.headers.accept = "text/event-stream";
  }
  try {
    const hospitalStore = await getStore();
    server = createMcpServer(hospitalStore);
    transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    if (isEventStreamRequest) {
      res.once("close", () => {
        transport.close().catch((error) => console.error("Could not close MCP event stream:", error.message));
        server.close().catch((error) => console.error("Could not close MCP server:", error.message));
      });
    }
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
    if (!isEventStreamRequest) {
      if (transport) await transport.close();
      if (server) await server.close();
    }
  }
}
