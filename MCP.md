# City Hospital remote MCP demo

This project includes a stateless Streamable HTTP MCP server at `POST /mcp`.
It initializes its store from `data/mcp-demo-seed.json` into `.data/hospital.json`;
this file is separate
from the browser app's localStorage demo data.

## Run locally

```powershell
npm install
npm start
```

The server listens on `http://127.0.0.1:3000/mcp` by default. Configure your MCP
client to use that URL. `/health` is a simple health check.

## Remote hosting

Set `HOST=0.0.0.0`, `PORT` as needed, and a strong `MCP_API_KEY` in the hosting
environment. Remote binds without an `MCP_API_KEY` of at least 32 bytes are refused at startup. MCP
requests must include `Authorization: Bearer <MCP_API_KEY>`. Put the service
behind HTTPS; do not put the key in source control or expose it in browser code.
`HOSPITAL_DATA_FILE` can point to a persistent writable JSON file.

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

This MCP endpoint is not connected to the browser's localStorage, a real clinic
scheduling system, or a production database. The JSON file is intended for a
single-process demo and does not provide production-grade concurrent writes,
identity/role authorization, audit logging, or healthcare compliance controls.
Use synthetic data only. Do not deploy it with real patient information; connect
it to an appropriately secured and compliant backend before any real use.
