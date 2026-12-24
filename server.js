import { timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { HospitalStore } from "./hospital-store.js";
import { createMcpServer } from "./mcp-tools.js";

const root = dirname(fileURLToPath(import.meta.url));
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const dataFile = resolve(process.env.HOSPITAL_DATA_FILE || join(root, ".data", "hospital.json"));
const apiKey = process.env.MCP_API_KEY;
const loopbackHosts = new Set(["127.0.0.1", "::1", "localhost"]);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}
if (!loopbackHosts.has(host) && (!apiKey || Buffer.byteLength(apiKey) < 32)) {
  throw new Error("Set MCP_API_KEY to a value of at least 32 bytes before binding to a non-loopback host.");
}
if (!existsSync(dataFile)) {
  const seedPath = join(root, "data", "mcp-demo-seed.json");
  if (dataFile !== seedPath) {
    mkdirSync(dirname(dataFile), { recursive: true });
    writeFileSync(dataFile, readFileSync(seedPath));
  }
}

const store = new HospitalStore(dataFile);
const app = createMcpExpressApp();
app.use(express.json({ limit: "1mb" }));

function authenticate(req, res, next) {
  if (!apiKey) return next();
  const authorization = req.get("authorization") || "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expectedBuffer = Buffer.from(apiKey);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  return next();
}

app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.all("/mcp", authenticate, async (req, res) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Only GET and POST are supported for this MCP endpoint." });
  }

  const server = createMcpServer(store);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const isEventStreamRequest = req.method === "GET";
  if (isEventStreamRequest && !req.headers.accept?.includes("text/event-stream")) {
    req.headers.accept = "text/event-stream";
  }
  if (isEventStreamRequest) {
    res.once("close", () => {
      transport.close().catch((error) => console.error("Could not close MCP event stream:", error.message));
      server.close().catch((error) => console.error("Could not close MCP server:", error.message));
    });
  }
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP request failed:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  } finally {
    if (!isEventStreamRequest) {
      await transport.close();
      await server.close();
    }
  }
});

createServer(app).listen(port, host, () => {
  console.log(`City Hospital MCP server listening on http://${host}:${port}/mcp`);
});
