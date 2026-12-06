# Dictaquote · Operations

For whoever maintains it (me). The [README](../README.md) is the overview.

## When it breaks

| Symptom | Cause | Fix |
|---|---|---|
| Quotes still work but Portuguese got worse | Gemini model retired → running on the Llama fallback | Update `MODELO_GEMINI` in `src/index.js` |
| "Não consegui escrever o orçamento" | Both models failed | Check Cloudflare Worker logs |
| Speech does nothing | Not Chrome, or mic permission revoked | App says so on screen |
| Just deployed something broken | — | `wrangler rollback` |

**`MODELO_GEMINI` in `src/index.js` is the line most likely to need changing.** Google renames and
retires Flash variants often. When it happens the app does *not* go down — it falls back
to Workers AI and keeps producing quotes until you get to it.

## Build gotchas

Hard-won; don't undo these without knowing why.

- **vitest must stay on 4.x.** `@cloudflare/vitest-pool-workers` requires `^4.1.0`;
  vitest 5 breaks the harness.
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
- **Print:** `@page { margin: 0 }` + padding on `.folha` is what suppresses Chrome's
  auto URL/date header. `min-height: 295mm` (not 297) avoids a phantom blank page.
- **No PDF library on purpose.** jsPDF's built-in fonts mangle `ã ç õ` unless you embed a
  TTF. `window.print()` renders real HTML, so accents just work.
