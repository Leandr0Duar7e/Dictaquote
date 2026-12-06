# Dictaquote · Orçamentos do Acácio

**A one-page web app where my father dictates a construction quote in European Portuguese and prints it.**

> **Why this exists:** my dad is a builder in Portugal and wrote every quote by hand.
> Now he talks, an LLM tidies the text, and he prints. 3 users, €0/month.

![Dictaquote: dictation on the left, the formatted quote on the right, ready to print](assets/screenshot.jpg)

**Status:** in daily use. **Private app (family login)** behind Cloudflare Access, so there is no public demo.

- **The LLM never does arithmetic.** He dictates every number, the total included; a golden test pins that a total that disagrees with its line items is printed as dictated.
- **One string is the whole state.** Dictation, manual edits and the printed page all come from the same `documentoTexto`, so there is nothing to keep in sync.
- **It never leaves him stuck.** Gemini first, Workers AI as the fallback, every error tells him which big button to press, `window.print()` instead of a PDF library so `ã ç õ` just work.

**Language:** the code, comments, prompts and UI are in European Portuguese on purpose: the user is Portuguese, and the model follows instructions best in the language it must answer in.

**Stack:** Cloudflare Workers + static assets · Gemini (`gemini-3.5-flash-lite`) · Workers AI fallback (Llama 3.1 8B) · Web Speech API · vanilla JS, no build step · Vitest on `@cloudflare/vitest-pool-workers`.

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
  spacebar → SpeechRecognition          [Cloudflare Access — allow-list]
       ↓ transcript                              ↓
  documentoTexto  ──POST──────────────▶  Worker  src/index.js
       ↓                                   ├─ Gemini  (secret key)
  render → window.print()                  └─ fallback: Workers AI
```

**All state is one string: `documentoTexto`** (`public/app.js`); the current quote is also kept in `localStorage` until he presses "Novo orçamento".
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
| `src/index.js` | 206 | Whole backend: routing, guards, both model calls, error sanitising |
| `src/acesso.js` | 105 | Second auth layer: verifies the Cloudflare Access JWT |
| `src/prompts.js` | 76 | The two system prompts — more behaviour lives here than in the code |
| `public/documento.js` | 117 | Text → HTML. Pure function. Also the XSS boundary |
| `public/app.js` | 253 | Speech, state, fetch, print |
| `public/config.example.js` | 11 | Business name, phone, company footer. Copy to `public/config.js` (gitignored) — the only file to personalise |
| `public/style.css` | 226 | Screen + print stylesheet |
| `wrangler.jsonc` | 51 | Bindings, custom domain, deploy config |
| `test/` | 24 tests | infra · funcionalidade · documento · segurança |

No runtime dependencies. No framework, no build step. Only devDeps: wrangler, vitest.

## Document format

Both prompts emit this, and `documento.js` parses it:

```
Cliente: André Exemplo
Local: Rua Exemplo, Lisboa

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

## Setup and commands

```bash
npm install
cp public/config.example.js public/config.js   # your name, phone, company (tests do this for you)
cp .dev.vars.example .dev.vars                  # your Gemini key, for wrangler dev only
npx wrangler secret put GEMINI_API_KEY          # the key in production
npx vitest run        # 24 tests, offline, model stubbed
npx wrangler dev      # local at :8787 — needs `wrangler login` (see docs/OPERATIONS.md)
npx wrangler deploy   # straight to Cloudflare. No CI, no GitHub in the path
npx wrangler rollback <version-id>   # undo a bad deploy
```

Deploys go from laptop → Cloudflare API directly; nothing deploys from GitHub.
`public/config.js` is gitignored but still deployed: Workers static assets only honour
`public/.assetsignore`, never `.gitignore`. That file keeps `config.example.js` out of production.

## Decisions and trade-offs

| Decision | Why | Cost |
|---|---|---|
| **The LLM formats text, never computes.** | A quote with a wrong total is worse than no app. He already does the maths; the model only transcribes ("trezentos euros" → "300 €") and fixes spelling. | If he dictates a wrong total, it prints wrong. That's his call, by design. |
| **Gemini first, Workers AI fallback.** | Gemini Flash-Lite writes the best European Portuguese on a free tier. Workers AI is in the same account, needs no key, and keeps quotes flowing when Google renames a model or rate-limits. | The Llama fallback drifts to pt-BR more often and doesn't always return clean JSON (`extrairDocumento` accepts three shapes). |
| **A Cloudflare Worker, not a server or a phone app.** | Static assets + one function on the same domain, behind Access, deployed with one command, €0. He uses it in Chrome on his laptop. | Web Speech needs Chrome; AI bindings have no local mode. |
| **One string as the whole state.** | Dictation, the Escrever box and the rendered page are all the same `documentoTexto`. Corrections like "afinal a pintura são 350" are just "send the whole doc + what he said, get the whole doc back". | Every dictation resends the full document (tiny: one page). |
| **`window.print()`, no PDF library.** | Real HTML, real fonts, accents intact; nothing to embed. | Print layout depends on Chrome's print engine (see gotchas). |
| **Plain-text document format with a forgiving renderer.** | Any line the parser doesn't recognise becomes a paragraph, so nothing he writes is ever dropped. | Formatting is only as structured as the model's output. |

## Evaluation

`npx vitest run`: **24 tests**, offline, model stubbed, about 1 s.

| Suite | Tests | What it pins |
|---|---|---|
| `documento` | 6 | **Golden test: "imprime o total ditado mesmo quando não bate certo com as parcelas"** (300 + 150, total dictated as 500, prints 500). Unknown lines kept, accents intact, HTML escaped, full format parsed, empty input. |
| `funcionalidade` | 4 | New quote from dictation; a correction sends the current doc and gets it back whole; review returns clean text unchanged; empty dictation never reaches the model. |
| `segurança` | 6 | The API key is never in any served file nor in an error; oversized bodies are rejected before any model call; POST with exact `application/json` only; cross-site requests refused; no CORS. |
| `acesso` | 4 | No token, forged signature, wrong audience, wrong issuer, expired or malformed token: all refused before the model; no configuration means refuse everything. |
| `infra` | 4 | Assets served; `/api/*` falls through to the Worker; unknown API routes answer JSON, not the page. |

Model quality (European Portuguese, no invented items) is checked by hand against real
dictations, not in CI: the tests prove the plumbing and the rules, not the prose.

## Limitations / what I'd do next

- **Chrome only.** The Web Speech API is Chrome's; Safari/Firefox show a message instead.
- **No quote history.** The current quote survives a reload (`localStorage`) until "Novo orçamento"; older ones are only on paper. Next: keep the last few.
- **The fallback model is weaker** at European Portuguese. Next: an eval set of real dictations scored for pt-PT vocabulary and untouched numbers, run against both models whenever the Gemini model changes.
- **Free-tier Gemini.** It fails closed with 429 instead of billing; fine for 3 users, not for more.

---

## Security

- **Key** lives in a Worker secret. Never in the bundle, never in git (`.dev.vars` is
  gitignored). `comGemini()` throws only the HTTP status, never the upstream body —
  Google's 401 body echoes back the key you sent.
- **Cloudflare Access with an allow-list runs before the Worker.** A request without a
  session is redirected to the login and never reaches the code.
- **The Worker checks Access's signed token itself** (`src/acesso.js`): RS256 signature
  against the team's keys, issuer, audience, expiry. If the Access policy were ever
  removed, the API would refuse everyone instead of serving them. Fails closed.
- **The API only answers its own page:** exact `application/json` content type, and
  requests a browser marks as coming from another site (`Sec-Fetch-Site`) are refused.
- **Prompt injection isn't a real threat here**: no untrusted input channel, and the model
  has no tools. Its output is only ever rendered as text, escaped by `esc()` in `documento.js`.
- **Quota**: size cap rejects oversized bodies before any model call; Gemini free tier
  fails closed with 429 rather than billing.

Known soft spots, not exploitable today:
- `esc()` doesn't escape `'` — safe only because every interpolation is in a text-node
  position. Breaks if anyone interpolates into an HTML attribute.

## Operations

Runbook, build gotchas and what to do when it breaks: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Licence

[MIT](LICENSE).