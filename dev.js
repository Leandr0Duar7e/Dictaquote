// `npm run dev`: a app inteira neste computador, com os modelos a sério.
//
// O Worker só aceita pedidos com o token do Cloudflare Access, que aqui não existe.
// Em vez de abrir uma exceção no Worker, este ficheiro faz de Access: tem uma chave
// própria, assina cada pedido e passa-o ao `wrangler dev`. Nunca vai para produção.

import http from "node:http";
import { spawn } from "node:child_process";

const PAGINA = 8787;
const WORKER = 8788;
const CHAVES = 8789;

const equipa = `http://127.0.0.1:${CHAVES}`;
const algoritmo = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const par = await crypto.subtle.generateKey(
  { ...algoritmo, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"],
);
const publica = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "local" };

const parte = (objeto) => Buffer.from(JSON.stringify(objeto)).toString("base64url");
const agora = Math.floor(Date.now() / 1000);
const assinado = `${parte({ alg: "RS256", kid: "local" })}.${parte({ iss: equipa, aud: ["local"], exp: agora + 7 * 86400 })}`;
const assinatura = Buffer.from(await crypto.subtle.sign(algoritmo, par.privateKey, Buffer.from(assinado)));
const token = `${assinado}.${assinatura.toString("base64url")}`;

http.createServer((_, resposta) => resposta.end(JSON.stringify({ keys: [publica] }))).listen(CHAVES, "127.0.0.1");

const daqui = ({ host }) => [`localhost:${PAGINA}`, `127.0.0.1:${PAGINA}`].includes(host);
const comToken = (headers) => ({ ...headers, "cf-access-jwt-assertion": token });

const pagina = http.createServer((pedido, resposta) => {
  const { url: path, method, headers } = pedido;
  // Outro site que aponte para este computador não pode usar a nossa assinatura.
  if (!daqui(headers)) return resposta.writeHead(403).end();
  const destino = http.request(
    { host: "127.0.0.1", port: WORKER, path, method, headers: comToken(headers) },
    (r) => { resposta.writeHead(r.statusCode, r.headers); r.pipe(resposta); },
  );
  destino.on("error", () => { resposta.writeHead(502); resposta.end("O wrangler ainda está a arrancar. Atualize a página."); });
  pedido.pipe(destino);
});

// A transcrição ao vivo é um WebSocket: junta-se a ligação da página à do Worker.
pagina.on("upgrade", ({ url: path, headers }, cliente) => {
  cliente.on("error", () => {});
  if (!daqui(headers)) return cliente.destroy();
  const destino = http.request({ host: "127.0.0.1", port: WORKER, path, headers: comToken(headers) });
  destino.on("upgrade", (r, worker, inicio) => {
    worker.on("error", () => cliente.destroy());
    cliente.on("close", () => worker.destroy());
    const linhas = Object.entries(r.headers).map(([nome, valor]) => `${nome}: ${valor}`);
    cliente.write(`HTTP/1.1 101 Switching Protocols\r\n${linhas.join("\r\n")}\r\n\r\n`);
    cliente.write(inicio);
    worker.pipe(cliente).pipe(worker);
  });
  destino.on("response", () => cliente.destroy());
  destino.on("error", () => cliente.destroy());
  destino.end();
});

pagina.listen(PAGINA, "127.0.0.1", () => console.log(`\n  Abra http://localhost:${PAGINA} no Chrome.\n`));

const wrangler = spawn(
  "npx",
  ["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(WORKER), "--var", `ACCESS_TEAM_DOMAIN:${equipa}`, "--var", "ACCESS_AUD:local"],
  { stdio: ["ignore", "inherit", "inherit"] },
);
wrangler.on("exit", (codigo) => process.exit(codigo ?? 0));
for (const sinal of ["SIGINT", "SIGTERM"]) process.on(sinal, () => wrangler.kill(sinal));
