# Dictaquote · Operations

For whoever maintains it (me). The [README](../README.md) is the overview.

## When it breaks

| Symptom | Cause | Fix |
|---|---|---|
| Quotes still work but Portuguese got worse | Gemini model retired → running on the Llama fallback | Update `MODELO_GEMINI` in `src/index.js` |
| "Não consegui escrever o orçamento" | Both models failed | Check Cloudflare Worker logs |
| Speech does nothing | Not Chrome, or mic permission revoked | App says so on screen |
| "Entrar outra vez" on the big button | Access session expired | He presses it and logs in; his words are kept |
| Just deployed something broken | — | `wrangler rollback` |

**`MODELO_GEMINI` in `src/index.js` is the line most likely to need changing.** Google renames and
retires Flash variants often. When it happens the app does *not* go down — it falls back
to Workers AI and keeps producing quotes until you get to it.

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
- **AI bindings have no local mode.** They always reach Cloudflare's servers, so
  `wrangler dev` won't start until `wrangler login`. Tests are unaffected —
  `remoteBindings: false` in `vitest.config.js`.
- **In tests, `SELF` bypasses the static-asset router.** Assets go through `env.ASSETS`,
  API through `SELF`. Testing everything via `SELF` returns 404 for every file and looks
  like a broken app.
- **Pool 0.22 removed `fetchMock`** and replaced `defineWorkersConfig` with a
  `cloudflareTest()` plugin. Outbound calls are stubbed with `vi.stubGlobal("fetch")`.
- **Don't use Chrome's on-device speech model.** It is the only one that accepts `phrases`, but asking
  for pt-PT installs the pt-BR pack. The server recogniser rejects `phrases` (checked in Chrome 159).
- **Print:** `@page { margin: 0 }` + padding on `.folha` is what suppresses Chrome's
  auto URL/date header. `min-height: 295mm` (not 297) avoids a phantom blank page.
- **No PDF library on purpose.** jsPDF's built-in fonts mangle `ã ç õ` unless you embed a
  TTF. `window.print()` renders real HTML, so accents just work.
