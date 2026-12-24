import assert from "node:assert/strict";
import { createServer } from "node:http";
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

test("Vercel route handles a headerless GET probe and a subsequent MCP POST", async () => {
  const previousApiKey = process.env.MCP_API_KEY;
  delete process.env.MCP_API_KEY;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      req.body = body ? JSON.parse(body) : undefined;
      res.status = (statusCode) => {
        res.statusCode = statusCode;
        return res;
      };
      res.json = (value) => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(value));
        return res;
      };
      handler(req, res).catch((error) => {
        res.statusCode = 500;
        res.end(error.message);
      });
    });
  });

  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${server.address().port}/mcp`;
    const eventStream = await fetch(url);
    assert.equal(eventStream.status, 200);
    assert.match(eventStream.headers.get("content-type"), /text\/event-stream/);
    assert.match(await eventStream.text(), /connected/);

    const toolResponse = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "search_doctors", arguments: { department: "Cardiology" } },
      }),
    });
    assert.equal(toolResponse.status, 200);
    assert.match(await toolResponse.text(), /Maya Reynolds/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (previousApiKey === undefined) delete process.env.MCP_API_KEY;
    else process.env.MCP_API_KEY = previousApiKey;
  }
});
