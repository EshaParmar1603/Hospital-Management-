import assert from "node:assert/strict";
import { after, test } from "node:test";
import handler from "../api/mcp.js";
import { respondToEventStreamRequest } from "../mcp-tools.js";

const originalApiKey = process.env.MCP_API_KEY;

after(() => {
  if (originalApiKey === undefined) delete process.env.MCP_API_KEY;
  else process.env.MCP_API_KEY = originalApiKey;
});

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("event-stream GET responds immediately without requiring an Accept header", () => {
  const response = {
    headers: {},
    statusCode: 0,
    body: "",
    writeHead(statusCode, headers) {
      this.statusCode = statusCode;
      this.headers = headers;
      return this;
    },
    end(body) {
      this.body = body;
    },
  };

  respondToEventStreamRequest(response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Content-Type"], "text/event-stream");
  assert.equal(response.body, ": connected\n\n");
});

test("Vercel MCP route allows the public demo mode but rejects a configured short key", async () => {
  delete process.env.MCP_API_KEY;
  const publicDemoResponse = createResponse();
  await handler({ method: "DELETE", headers: {} }, publicDemoResponse);
  assert.equal(publicDemoResponse.statusCode, 405);

  process.env.MCP_API_KEY = "too-short";
  const shortKeyResponse = createResponse();
  await handler({ method: "DELETE", headers: {} }, shortKeyResponse);
  assert.equal(shortKeyResponse.statusCode, 503);
});

test("Vercel MCP route rejects an incorrect bearer token", async () => {
  process.env.MCP_API_KEY = "a".repeat(32);
  const response = createResponse();
  await handler({
    method: "POST",
    headers: { authorization: `Bearer ${"b".repeat(32)}` },
  }, response);
  assert.equal(response.statusCode, 401);
});
