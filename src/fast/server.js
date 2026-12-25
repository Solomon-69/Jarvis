// The tools of the deciding session out of sight, served by the service itself at /hand (MCP over HTTP). Before, a second Node program
// stood between them for the length of the session: it cost about 60 MB and a hop on every call. Only that session knows the key.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { randomBytes } from "node:crypto";
import { FAST_PROMPT } from "./words.js";
import { fastTools } from "./tools.js";

export const HAND_KEY = randomBytes(18).toString("hex"); // new at each start of the service

export async function handRoute(req, res, channel) {
  if (req.headers.origin || req.headers.authorization !== `Bearer ${HAND_KEY}`) { res.writeHead(403).end(); return; }
  if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }).end(); return; }
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const server = new Server({ name: "jarvis", version: "1" }, { capabilities: { tools: {} }, instructions: FAST_PROMPT.split("\n")[0] });
    const gone = new AbortController(); // a reply that waits for the next words stops waiting when the session goes away
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: fastTools() }));
    server.setRequestHandler(CallToolRequestSchema, async (r) => channel.call(r.params.name, r.params.arguments ?? {}, gone.signal, { fast: true }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => { if (!res.writableFinished) gone.abort(); transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch (e) {
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: e.message }, id: null }));
  }
}
