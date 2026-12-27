import { createServer } from "node:http";
import { createServer as createVite } from "vite";
import sync from "./api/sync";
const vite = await createVite({ server: { middlewareMode: true } });
createServer(async (req, res) => {
  if (req.url !== "/api/sync") return vite.middlewares(req, res);
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 262144) {
        res.writeHead(413).end();
        return;
      }
    }
    await sync(
      Object.assign(req, { body: body ? JSON.parse(body) : null }),
      res,
    );
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
}).listen(5173, "localhost", () =>
  console.log("SplitMate at http://localhost:5173"),
);
