import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
};

export interface BenchServer {
  origin: string;
  takePdfBytesSent(): number;
  close(): void;
}

/** Serves each URL prefix from its folder on localhost only, with range requests. */
export async function startServer(
  folders: Record<string, string>,
  megabitsPerSecond: number,
): Promise<BenchServer> {
  let pdfBytesSent = 0;
  let linkFreeAt = 0;

  async function* overSharedLink(file: AsyncIterable<Buffer>, isPdf: boolean) {
    for await (const chunk of file) {
      const sendMs = (chunk.length * 8) / (megabitsPerSecond * 1000);
      linkFreeAt = Math.max(performance.now(), linkFreeAt) + sendMs;
      const waitMs = linkFreeAt - performance.now();
      if (waitMs > 1) await sleep(waitMs);
      if (isPdf) pdfBytesSent += chunk.length;
      yield chunk;
    }
  }

  async function sendFile(
    path: string,
    range: string | undefined,
    response: ServerResponse,
  ): Promise<void> {
    const { size } = await stat(path);
    const match = /^bytes=(\d+)-(\d*)$/.exec(range ?? "");
    const start = match ? Number(match[1]) : 0;
    const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    response.writeHead(match ? 206 : 200, {
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "Content-Length": end - start + 1,
      "Content-Type": CONTENT_TYPES[extname(path)] ?? "application/octet-stream",
      ...(match && { "Content-Range": `bytes ${start}-${end}/${size}` }),
    });
    const file = createReadStream(path, { start, end });
    const chunks = overSharedLink(file, extname(path) === ".pdf");
    await pipeline(Readable.from(chunks), response);
  }

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const prefix = Object.keys(folders).find((key) => pathname.startsWith(key));
    const relative = normalize(decodeURIComponent(pathname.slice(prefix?.length)));
    if (!prefix || relative.startsWith("..")) {
      response.writeHead(404).end();
      return;
    }
    const path = join(folders[prefix], relative);
    sendFile(path, request.headers.range, response).catch(() => {
      if (!response.headersSent) response.writeHead(404);
      response.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    takePdfBytesSent() {
      const sent = pdfBytesSent;
      pdfBytesSent = 0;
      return sent;
    },
    close: () => server.close(),
  };
}
