import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v4";

export function createMcpServer(store) {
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
      const patients = await store.searchPatients({ query, minAge, maxAge, ageGroup, department });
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
      const doctors = await store.searchDoctors({ query, department });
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
      const appointments = await store.searchAppointments({ patientId, doctorId, date });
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
        const appointment = await store.bookAppointment({ patientId, doctorId, appointmentDatetime });
        return { content: [{ type: "text", text: JSON.stringify(appointment) }] };
      } catch (error) {
        return toolError(error.message);
      }
    },
  );

  return server;
}

export function respondToEventStreamRequest(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.end(": connected\n\n");
}

function toolError(message) {
  return { isError: true, content: [{ type: "text", text: message }] };
}

function isValidCalendarDate(value) {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}
