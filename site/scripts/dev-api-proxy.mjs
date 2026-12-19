// Local stand-in for the API's CORS allowance.
//
// The API only answers browsers on origins it has been told about, and a dev
// server on localhost is not one of them. This forwards requests to the API
// and adds the CORS headers itself, so the pages can be worked on locally:
//
//   API_PROXY_TARGET=https://api.example.org node scripts/dev-api-proxy.mjs
//   PUBLIC_API_BASE=http://localhost:8787 npm run dev
//
// Development only. A deployed site talks to the API directly, and its origin
// has to be added to the API's allowed origins.
import { createServer } from "node:http";

const target = process.env.API_PROXY_TARGET;
const port = Number(process.env.API_PROXY_PORT ?? 8787);
if (!target) {
  console.error("Set API_PROXY_TARGET to the API's address.");
  process.exit(1);
}

createServer(async (req, res) => {
  const cors = {
    "Access-Control-Allow-Origin": req.headers.origin ?? "*",
    "Access-Control-Allow-Headers": "authorization, content-type, idempotency-key",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors).end();
    return;
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const headers = {};
  for (const name of ["authorization", "content-type", "idempotency-key"]) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }

  try {
    const upstream = await fetch(target.replace(/\/$/, "") + req.url, {
      method: req.method,
      headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    res.writeHead(upstream.status, { ...cors, "Content-Type": upstream.headers.get("content-type") ?? "application/json" });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    res.writeHead(502, cors).end(String(error));
  }
}).listen(port, "localhost", () => console.log(`API proxy on http://localhost:${port} -> ${target}`));
