# Dictaquote · Operations

For whoever maintains it (me). The [README](../README.md) is the overview.

## When it breaks

| Symptom | Cause | Fix |
|---|---|---|
| Quotes still work but are a bit worse | Mistral 5 Flash retired or changed → running on the Medium backup | Update `FLASH` in `src/modelos.js` |
| "Não consegui passar a texto o que disse" | Voxtral failed. The recording is kept in his browser | Check the Worker logs; if it is a 404, update `MODELO_VOZ` in `src/modelos.js` |
| "Não consegui escrever o orçamento" | Both models failed | Check Cloudflare Worker logs |
| He talks but no words appear over the sheet | The live connection failed. The quote still works | Worker logs for `/api/ao-vivo`; `MODELO_AO_VIVO` in `src/modelos.js` |
| Speech does nothing | Not Chrome, or mic permission revoked | App says so on screen |
| Everything fails with 401 or 402 in the logs | Mistral key revoked, or out of credit | console.mistral.ai |
| "Entrar outra vez" on the big button | Access session expired | He presses it and logs in; his words are kept |
| Just deployed something broken | — | `wrangler rollback` |

**The model names at the top of `src/modelos.js` are the lines most likely to need changing.**
Both Voxtral models and Flash are previews, which Mistral can retire with a month's notice. Medium 3.5 retires
on **30 April 2027**. After changing one, run the evals ([EVALS.md](EVALS.md)).

## Running it locally

`npm run dev`, then open http://localhost:8787 in Chrome. It uses the real models and the key in
`.dev.vars`. `dev.js` plays the part of Cloudflare Access, because the Worker refuses any request
without its token.

## Deploying

Production always matches `main`: branch, test, merge to `main`, push, then `npx wrangler deploy`
from `main`. Never deploy from a branch.

## Build gotchas

Hard-won; don't undo these without knowing why.

- **The test harness is `@cloudflare/vitest-plugin`.** It replaced
  `@cloudflare/vitest-pool-workers`, which gets no more updates. It accepts vitest 4.1+ and 5.
- **Page security headers live in `public/_headers`.** The CSP only allows files from the app
  itself, so an inline script or style, or a CDN, will be blocked until it is added there.
- **`compatibility_date` is 2026-08-22, not "today".** The workerd bundled with the test
  pool rejects anything newer.
- **In tests, `SELF` bypasses the static-asset router.** Assets go through `env.ASSETS`,
  API through `SELF`. Testing everything via `SELF` returns 404 for every file and looks
  like a broken app.
- **Pool 0.22 removed `fetchMock`** and replaced `defineWorkersConfig` with a
  `cloudflareTest()` plugin. Outbound calls are stubbed with `vi.stubGlobal("fetch")`.
- **The recording goes to `/api/ouvir` as raw bytes, not base64 in JSON.** Decoding a 5 minute
  recording took about 50 ms of CPU, and the Workers free plan allows 10.
- **Mistral 5 models refuse `temperature`.** Their setting is `reasoning_effort`.
- **Print:** `@page { margin: 0 }` + padding on `.folha` is what suppresses Chrome's
  auto URL/date header. `min-height: 295mm` (not 297) avoids a phantom blank page.
- **No PDF library on purpose.** jsPDF's built-in fonts mangle `ã ç õ` unless you embed a
  TTF. `window.print()` renders real HTML, so accents just work.
