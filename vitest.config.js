import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { existsSync, copyFileSync } from "node:fs";

// public/config.js tem os dados reais e não está no git. Num clone novo, os
// testes usam o modelo com o telefone fictício. Nunca escreve por cima.
if (!existsSync("./public/config.js")) {
  copyFileSync("./public/config.example.js", "./public/config.js");
}

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },

      // O binding AI só funciona contra os servidores da Cloudflare. Nos testes
      // não queremos rede nenhuma: fica local e falha, que é precisamente o que
      // o caminho de reserva tem de aguentar sem estoirar. A reserva a valer é
      // verificada à mão (M3).
      remoteBindings: false,

      miniflare: {
        // O pool não lê a secção "assets" do wrangler.jsonc sozinho; sem isto
        // os testes 1 e 2 não teriam ficheiros nenhuns para servir.
        assets: { directory: "./public", hasUserWorker: true },
        bindings: {
          // Chave falsa. A verdadeira vive num secret do Worker e nunca é
          // commitada. O seguranca.test.js usa este valor para provar que ela
          // nunca chega ao browser.
          GEMINI_API_KEY: "AIzaTESTE-chave-falsa-para-testes",
        },
      },
    }),
  ],
});
