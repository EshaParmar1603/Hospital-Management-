import { timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { z } from "zod/v4";
import { HospitalStore } from "./hospital-store.js";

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

function createMcpServer() {
  const server = new McpServer({ name: "city-hospital", version: "1.0.0" });

  server.registerTool(
    "search_patients",
    {
      description: "Search the demo patient directory by name, ID, department, age range, or age group. Returns only patient ID, name, age, and department.",
      inputSchema: {
        query: z.string().trim().max(100).optional().describe("Text to match against patient name, ID, or department."),
        min_age: z.number().int().min(0).max(125).optional().describe("Inclusive minimum age."),
        max_age: z.number().int().min(0).max(125).optional().describe("Inclusive maximum age."),
        age_group: z.enum(["child", "adult", "senior"]).optional().describe("Age group: child (0-17), adult (18-64), or senior (65+)."),
        department: z.string().trim().max(80).optional().describe("Exact department name, case-insensitive."),
      },
    },
    async ({ query, min_age: minAge, max_age: maxAge, age_group: ageGroup, department }) => {
      const patients = store.searchPatients({ query, minAge, maxAge, ageGroup, department });
      return { content: [{ type: "text", text: JSON.stringify(patients) }] };
    },
  );

  server.registerTool(
    "search_doctors",
    {
      description: "Find demo doctors by name, doctor ID, specialty, or department.",
      inputSchema: {
        query: z.string().trim().max(100).optional().describe("Text to match against doctor name, ID, specialty, or department."),
        department: z.string().trim().max(80).optional().describe("Exact department name, case-insensitive."),
      },
    },
    async ({ query, department }) => {
      const doctors = store.searchDoctors({ query, department });
      return { content: [{ type: "text", text: JSON.stringify(doctors) }] };
    },
  );

  server.registerTool(
    "search_appointments",
    {
      description: "Search saved demo appointments. Provide at least one patient ID, doctor ID, or date (YYYY-MM-DD) filter.",
      inputSchema: {
        patient_id: z.string().trim().min(1).optional().describe("Filter by patient ID."),
        doctor_id: z.string().trim().min(1).optional().describe("Filter by doctor ID."),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isValidCalendarDate, "Must be a valid calendar date.").optional().describe("Filter by appointment date in UTC, YYYY-MM-DD."),
      },
    },
    async ({ patient_id: patientId, doctor_id: doctorId, date }) => {
      if (!patientId && !doctorId && !date) {
        return toolError("Provide at least one filter: patient_id, doctor_id, or date.");
      }
      const appointments = store.searchAppointments({ patientId, doctorId, date });
      return { content: [{ type: "text", text: JSON.stringify(appointments) }] };
    },
  );

  server.registerTool(
    "book_appointment",
    {
      description: "Book a 30-minute appointment for an existing demo patient with an existing doctor. Requires a future ISO 8601 date/time with an explicit timezone; overlapping bookings for the doctor are rejected.",
      inputSchema: {
        patient_id: z.string().trim().min(1).describe("Existing patient ID from search_patients."),
        doctor_id: z.string().trim().min(1).describe("Existing doctor ID from search_doctors."),
        appointment_datetime: z.string().min(1).describe("Future ISO 8601 date/time with timezone, such as 2027-01-15T09:30:00-05:00."),
      },
    },
    async ({ patient_id: patientId, doctor_id: doctorId, appointment_datetime: appointmentDatetime }) => {
      try {
        const appointment = store.bookAppointment({ patientId, doctorId, appointmentDatetime });
        return { content: [{ type: "text", text: JSON.stringify(appointment) }] };
      } catch (error) {
        return toolError(error.message);
      }
    },
  );

  return server;
}

function toolError(message) {
  return { isError: true, content: [{ type: "text", text: message }] };
}

function isValidCalendarDate(value) {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.all("/mcp", authenticate, async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Only POST is supported for this stateless MCP endpoint." });
  }

  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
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
    await transport.close();
    await server.close();
  }
});

createServer(app).listen(port, host, () => {
  console.log(`City Hospital MCP server listening on http://${host}:${port}/mcp`);
});
