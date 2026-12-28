import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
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

      miniflare: {
        // O pool não lê a secção "assets" do wrangler.jsonc sozinho; sem isto
        // os testes dos ficheiros estáticos não teriam ficheiros nenhuns para servir.
        assets: { directory: "./public", hasUserWorker: true },
        bindings: {
          // Chave falsa. A verdadeira vive num secret do Worker e nunca é
          // commitada. O seguranca.test.js usa este valor para provar que ela
          // nunca chega ao browser.
          MISTRAL_API_KEY: "mistralTESTE-chave-falsa-para-testes",
        },
      },
    }),
  ],
});
