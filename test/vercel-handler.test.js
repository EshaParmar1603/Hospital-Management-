import assert from "node:assert/strict";
import { after, test } from "node:test";
import handler from "../api/mcp.js";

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

test("Vercel MCP route refuses requests when its API key is missing or too short", async () => {
  delete process.env.MCP_API_KEY;
  const missingKeyResponse = createResponse();
  await handler({ method: "POST", headers: {} }, missingKeyResponse);
  assert.equal(missingKeyResponse.statusCode, 503);

  process.env.MCP_API_KEY = "too-short";
  const shortKeyResponse = createResponse();
  await handler({ method: "POST", headers: {} }, shortKeyResponse);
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
