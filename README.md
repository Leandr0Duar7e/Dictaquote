# Orçamentos do Acácio

One-page web app so my father can dictate a construction quote in European Portuguese
and print it, instead of writing it by hand.

**Live:** https://acacio.leandroduarte.dev · **Cost:** €0/month · **Users:** 3

---

## Rules that must not break

1. **The LLM never does arithmetic.** He does all the maths himself and dictates every
   number, the total included. The model only formats text and fixes spelling. If the
   line items say 300 + 150 and he says the total is 500, the document prints **500**.
   Pinned by a golden test (`test/documento.test.js`, "imprime o total ditado").
2. **European Portuguese, never Brazilian.** Every model drifts to pt-BR unless told not
   to; both prompts say so explicitly.
3. **One page, no scrolling, one big button per action.** The user is non-technical and
   this is his real work. Every failure must be recoverable by pressing something large.

---

## Architecture

```
Browser (Chrome)                      Cloudflare edge
  spacebar → SpeechRecognition          [Cloudflare Access — Google login]
       ↓ transcript                              ↓
  documentoTexto  ──POST──────────────▶  Worker  src/index.js
       ↓                                   ├─ Gemini  (secret key)
  render → window.print()                  └─ fallback: Workers AI
```

**All state is one string: `documentoTexto`** (`public/app.js:9`).
Dictation rewrites it, Escrever edits it, the right panel is just it rendered.
No second representation, no parse/serialise round-trip to fall out of sync.

- **Dictating** → `POST /api/compor` with the current document + what he just said →
  returns the whole updated document. Same endpoint creates *and* edits, which is why
  "afinal a pintura são 350" just works.
- **Escrever** → `POST /api/rever` → spelling only, returns the text unchanged if
  there's nothing wrong.

## Files

| Path | Lines | What |
|---|---|---|
| `src/index.js` | 187 | Whole backend: routing, guards, both model calls, error sanitising |
| `src/prompts.js` | 76 | The two system prompts — more behaviour lives here than in the code |
| `public/documento.js` | 117 | Text → HTML. Pure function. Also the XSS boundary |
| `public/app.js` | 253 | Speech, state, fetch, print |
| `public/config.js` | 9 | Business name, phone, company footer — the only file to personalise |
| `public/style.css` | 226 | Screen + print stylesheet |
| `wrangler.jsonc` | 40 | Bindings, custom domain, deploy config |
| `test/` | 19 tests | infra · funcionalidade · documento · segurança |

No runtime dependencies. No framework, no build step. Only devDeps: wrangler, vitest.

## Document format

Both prompts emit this, and `documento.js` parses it:

```
Cliente: André Silva
Local: Rua das Flores, Lisboa

Trabalhos:
- Pintar a parede da sala | 2 dias | 300 €
- Material de pintura | | 150 €

Total: 450 €
Prazo: 1 semana
Notas: Começa na segunda.
```

The renderer is deliberately forgiving: **any line it doesn't recognise renders as a
plain paragraph** rather than being dropped. Nothing he writes is ever lost.

---

## Commands

```bash
npx vitest run        # 19 tests, offline, model stubbed
npx wrangler dev      # local at :8787 — needs `wrangler login` (see gotchas)
npx wrangler deploy   # straight to Cloudflare. No CI, no GitHub in the path
npx wrangler rollback <version-id>   # undo a bad deploy
```

Deploys go from laptop → Cloudflare API directly. GitHub is backup only.

---

## When it breaks

| Symptom | Cause | Fix |
|---|---|---|
| Quotes still work but Portuguese got worse | Gemini model retired → running on the Llama fallback | Update `MODELO_GEMINI` in `src/index.js:6` |
| "Não consegui escrever o orçamento" | Both models failed | Check Cloudflare Worker logs |
| Speech does nothing | Not Chrome, or mic permission revoked | App says so on screen |
| Just deployed something broken | — | `wrangler rollback` |

**`src/index.js:6` is the line most likely to need changing.** Google renames and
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

---

## Security

- **Key** lives in a Worker secret. Never in the bundle, never in git (`.dev.vars` is
  gitignored). `src/index.js:132` throws only the HTTP status, never the upstream body —
  Google's 401 body echoes back the key you sent.
- **Access runs before the Worker.** Verified: `POST /api/compor` with no cookie returns
  302 to the login and never reaches the code. Policy `Familia Leandro`, three exact
  emails (not a domain match), Google only, 1-month sessions.
- **Prompt injection isn't a real threat here**: no untrusted input channel, and the model
  has no tools. Its output is only ever rendered as text, escaped in `documento.js:111`.
- **Quota**: size cap rejects oversized bodies before any model call; Gemini free tier
  fails closed with 429 rather than billing.

Known soft spots, not exploitable today:
- `esc()` doesn't escape `'` — safe only because every interpolation is in a text-node
  position. Breaks if anyone interpolates into an HTML attribute.
- No second auth layer. If the Access policy were removed the Worker would serve everyone.
  Belt-and-braces option: verify `Cf-Access-Jwt-Assertion` in the Worker.
- Access MFA is deliberately off for UX — security rests on his Google account, so 2FA
  belongs there.

## Consoles

- Worker: `dash.cloudflare.com` → Compute (Workers) → `orcamentos-acacio`
- Access policy: `one.dash.cloudflare.com` → Access controls → Policies
- Identity provider: Zero Trust → Integrations → Identity providers
- Team domain: `leandroduarte.cloudflareaccess.com`
- Gemini key: https://aistudio.google.com/apikey

## Not yet verified in the real world

- A real dictation and a real print on his Windows PC.
- The Workers AI fallback on the deployed app — covered by tests against a stubbed model,
  but its first real run will be on a day Gemini is down.

Optional for him later: `--kiosk-printing` on his Chrome shortcut makes IMPRIMIR skip the
print dialog and go straight to the default printer.
