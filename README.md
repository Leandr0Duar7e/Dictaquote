# Dictaquote

My dad is a builder in Portugal and wrote every quote by hand. Now he presses the spacebar, says what the job is, and prints a clean quote. He uses it every day.

![Dictaquote: dictation on the left, the formatted quote on the right, ready to print](assets/screenshot.jpg)

> [!NOTE]
> **Private app.** It sits behind a family login (Cloudflare Access), so there is no public demo.

**What's technically interesting**

- **The LLM never does arithmetic.** He dictates every number, the total included; the model only formats and fixes spelling. A golden test pins it: a total that doesn't match its items still prints as he said it.
- **One text is the whole state.** Dictating, typing and printing all use the same text, so nothing can fall out of sync, and one call both writes and corrects the quote.
- **Built for a non-technical user.** One page, one big button per action, and every error tells him what to do next. If Gemini fails, Workers AI answers.

**Stack:** Cloudflare Workers + Access · Gemini 3.5 Flash-Lite · Workers AI (Llama 3.1 8B) · Chrome Web Speech API · vanilla JS, no build step · Vitest<br>
**Language:** European Portuguese throughout (code, prompts, UI), on purpose: models follow instructions best in the language they answer in, and drift to Brazilian Portuguese unless told not to.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/how-it-works-dark.svg">
  <img src="assets/how-it-works-light.svg" alt="He presses the spacebar and talks; Chrome transcribes. Behind a Cloudflare Access family login, a Worker sends the current quote plus what he just said to Gemini, which formats it and never does the maths, with Workers AI as the fallback, and gets the whole quote back. The quote is one text he can edit or print in one click." width="100%">
</picture>

Typing in the **Escrever** (Write) box uses a second call that only fixes spelling. The renderer never drops a line: anything it doesn't recognise prints as a plain paragraph.

## Tests and security

24 offline tests, with the model stubbed. Writing quality is checked by hand against real dictations.

- **Two locks.** Cloudflare Access lets only the family in, and the Worker verifies Access's signed token itself. If the Access policy were ever removed, the API would refuse everyone.
- **The key never leaks.** It lives in a Worker secret, and no served file or error message contains it.
- **Only its own page can call the API.** Cross-site and oversized requests are refused before they reach the model.

## What's next

- **v2 with a more capable agent** that writes the quote freely instead of filling a fixed format.
- **Speech recognition tuned to him,** biased toward the words he uses most.

## Setup

```bash
npm install
cp public/config.example.js public/config.js   # business name, phone, footer
cp .dev.vars.example .dev.vars                 # Gemini key for local dev
npx wrangler secret put GEMINI_API_KEY         # Gemini key in production
npx vitest run
npx wrangler deploy
```

Before deploying, point the Access settings and the domain in `wrangler.jsonc` at your own Cloudflare account. Local dev, rollback, and what to do when it breaks: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Licence

[MIT](LICENSE)
