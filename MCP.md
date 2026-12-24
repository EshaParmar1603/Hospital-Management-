# City Hospital remote MCP demo

This project includes a stateless Streamable HTTP MCP server at `POST /mcp`.
The local server stores demo bookings in `.data/hospital.json`; Vercel keeps
them in function memory. Both are separate from the browser app's localStorage
data.

## Run locally

```powershell
npm install
npm start
```

The server listens on `http://127.0.0.1:3000/mcp` by default. Configure your MCP
client to use that URL. `/health` is a simple health check.

## Deploy to Vercel and connect Claude

The Vercel function is routed to `https://<your-domain>/mcp`. It requires
PostgreSQL and bearer-key configuration:

1. Push to the connected `main` branch and wait for Vercel to finish deploying.
2. In Claude, add a custom connector with the URL `https://<your-domain>/mcp`
   and choose no sign-in.

For optional access control, set `MCP_API_KEY` in Vercel to a random value at
least 32 bytes long. Then configure Claude to send it as a Bearer token. Never
commit the key or put it in browser code.

`/health` is an unauthenticated health check. For local use, `npm start` serves
`http://127.0.0.1:3000/mcp` without a key. To expose the standalone Node server
directly, set `HOST=0.0.0.0`, configure a 32-byte `MCP_API_KEY`, and use HTTPS.

## Tools

- `search_patients`: match patient name, ID, department, min/max age, and age
  group (`child` 0-17, `adult` 18-64, `senior` 65+). Results omit contact details.
- `search_doctors`: match doctor name, ID, specialty, and department.
- `search_appointments`: find saved appointments by patient ID, doctor ID, or
  UTC date. At least one filter is required.
- `book_appointment`: book a 30-minute slot for existing IDs using a future ISO
  8601 datetime with an explicit timezone offset. Overlapping bookings for the
  same doctor are rejected.

## Demo-only limitations

This MCP endpoint is public when `MCP_API_KEY` is unset; it uses only synthetic
demo records and must not be used with real patient information. It is not
connected to the browser's localStorage or a real clinic scheduling system. On Vercel, bookings
exist only in a function instance's memory: a cold start, redeployment, or
another serverless instance can lose or not see them, so double-booking checks
are not reliable across instances. API-key authentication is shared-key access,
not per-user identity/role authorization; there is no audit logging or
healthcare compliance setup. Use synthetic data only. Do not use it for real
appointments or patient information.
