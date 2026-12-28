# Dictaquote

My dad is a builder in Portugal and wrote every quote by hand. Now he presses the spacebar, says what the job is, and prints a clean quote. He uses it every day.

![Dictaquote: dictation on the left, the formatted quote on the right, ready to print](assets/screenshot.jpg)

> [!NOTE]
> **Private app.** It sits behind a family login (Cloudflare Access), so there is no public demo.

**What's technically interesting**

- **The LLM never does arithmetic.** He dictates every number, the total included; the model only formats and fixes spelling. A golden test pins it: a total that doesn't match its items still prints as he said it. The Worker checks every number against what he said; if one was invented or lost, a second model writes it again, and if that fails too, the page asks him to check.
- **One text is the whole state.** Dictating, typing and printing all use the same text, so nothing can fall out of sync, and the model only fills in fields: code writes the text, so the format never varies.
- **Built for a non-technical user.** One page, one big button that always holds the next step, and nothing he says is lost: a recording stays saved in his browser until it becomes a quote, and one button undoes the last change.

**Stack:** Cloudflare Workers + Access · Mistral Voxtral (speech) · Voxtral Realtime (live words) · Mistral 5 Flash (writing) · Mistral Medium 3.5 (backup) · vanilla JS, no build step · Vitest<br>
**Language:** European Portuguese throughout (code, prompts, UI), on purpose: models follow instructions best in the language they answer in, and drift to Brazilian Portuguese unless told not to.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/how-it-works-dark.svg">
  <img src="assets/how-it-works-light.svg" alt="He presses the spacebar and talks; the page records him. Behind a Cloudflare Access family login, a Worker has Mistral Voxtral turn the recording into text, then Mistral 5 Flash fills in the quote and never does the maths, with Mistral Medium as the backup. The quote is one text he can edit or print in one click." width="100%">
</picture>

While he talks, the sheet blurs and his words appear over it, so he can see it is listening. Those live words are only for show: the full recording is transcribed again by a more accurate model, so a dropped live connection never costs him a quote.

**Escrever** (Write), or a click on any line, turns the sheet itself into boxes he can type in. What he typed is saved first; a second call then only fixes spelling, and the page rejects it if it changed a number or the client's name. A list of trade words (*pladur*, *betonilha*) goes to both the speech and the writing model, so they are heard right or fixed after. The renderer never drops a line: anything it doesn't recognise prints as a plain paragraph.

## Tests and security

49 offline tests, with the models stubbed. Quality is measured with 60 made-up dictations and 20 spoken scripts against the real models: [docs/EVALS.md](docs/EVALS.md).

- **Two locks.** Cloudflare Access lets only the family in, and the Worker verifies Access's signed token itself. If the Access policy were ever removed, the API would refuse everyone.
- **The key never leaks.** It lives in a Worker secret, and no served file or error message contains it.
- **Only its own page can call the API.** Cross-site and oversized requests are refused before they reach the model. The live connection goes through the Worker, so the page never holds a key.

## What's next

- **v2 with a more capable agent** that writes the quote freely instead of filling a fixed format.
- **His own words in the glossary,** once we know which ones get misheard most.

## Setup

```bash
npm install
cp public/config.example.js public/config.js   # business name, phone, footer
cp .dev.vars.example .dev.vars                 # Mistral key for local dev
npm run dev                                    # http://localhost:8787, with the real models
npm test
npx wrangler secret put MISTRAL_API_KEY        # Mistral key in production
npx wrangler deploy
```

Before deploying, point the Access settings and the domain in `wrangler.jsonc` at your own Cloudflare account. Local dev, rollback, and what to do when it breaks: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Licence

[MIT](LICENSE)
