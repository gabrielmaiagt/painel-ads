import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { handle } from './handler.ts';
import { openCommandDb } from './local-db.ts';
import { migrate } from './migrate.ts';
import { seed } from './seed.ts';

const {db,close} = openCommandDb();
try {
  await migrate(db);
  if (!process.env.DATABASE_URL) await seed(db);
} catch (error) {
  console.error('Não foi possível preparar o banco:',(error as Error).message);
  await close();
  process.exit(1);
}
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT) || 3000;
const assets: Record<string,string> = {'/app.js':'text/javascript; charset=utf-8','/estilo.css':'text/css; charset=utf-8'};
const server = createServer(async (incoming,outgoing) => {
  try {
    const url = new URL(incoming.url || '/',`http://${incoming.headers.host || host+':'+port}`);
    const asset = assets[url.pathname];
    if (asset) {
      outgoing.writeHead(200,{'Content-Type':asset});
      outgoing.end(await readFile(fileURLToPath(new URL('../public'+url.pathname,import.meta.url))));
      return;
    }
    const req = new Request(url,{method:incoming.method,headers:incoming.headers as Record<string,string>,
      ...(incoming.method === 'POST' ? {body:Readable.toWeb(incoming) as ReadableStream,duplex:'half'} : {})});
    const response = await handle(req,() => db,incoming.socket.remoteAddress);
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end('Erro no servidor local');
  }
});
server.listen(port,host,() => console.log(`Painel aberto em http://${host}:${port}`));
for (const signal of ['SIGINT','SIGTERM'] as const) {
  process.on(signal,() => server.close(() => { void close().then(() => process.exit(0)); }));
}
