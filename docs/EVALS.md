# Dictaquote · Model evals

Run on 2026-12-28, to decide what replaces Gemini 3.5 Flash-Lite. Every name, address and price is made up.

**Decided:** Voxtral Small 3.1 listens and Mistral 5 Flash writes, with Mistral Medium 3.5 as the backup for writing.
Training on this usage is accepted.

**Never put a real quote or a real recording in this repo: it is public.**

## Running them

```bash
node evals/avaliar.js                  # 60 dictations as text → quote. About 90 s and a few cents
node evals/avaliar.js 1-18,41          # only some
node evals/avaliar.js voz <folder>     # recordings of the scripts in guioes.js, named p1.webm, o1.webm...
```

They run the app's real code against the real models. The key comes from `.dev.vars`. A **critical error** could reach a client: a wrong, missing or invented number, a lost
line, a changed name, or something changed that he did not mention. `evals/casos.js` has the 60 cases, and
`evals/guioes.js` the 20 scripts read aloud for the voice tests.

## The app as built

| | Right | Median | Slowest |
|---|---|---|---|
| 60 written cases, final code | 60 | 1.6 s | 6.0 s |
| 60 written cases, Medium alone | 54 | 1.1 s | 5.3 s |
| 20 spoken scripts, clean, computer voice | 19 | 2.4 s | 7.8 s |

The last row counts the final quote. A 3 minute recording took 31 s. An earlier run had one 14 s reply. The rest of this file is the comparison that led here.

## Comparison of models

"Fields": the model returns the whole quote as fields. "Changes": it returns only what changes, and code applies it. The scripts behind this comparison were not kept, so these tables cannot be re-run. Cost is for 600 dictations, from the tokens actually used.

| Model | Design | Correct | Critical | Median | Slowest | Cost | Trains on his data? |
|---|---|---|---|---|---|---|---|
| **Mistral 5 Flash** | fields, code numbers | 58/58 | 0 | 1.4 s | 5.9 s | $0.24 | **Yes, no opt-out** (preview) |
| **Mistral Medium 3.5** | changes, code numbers | 111/116 | 1 | 0.7 s | 1.9 s | $1.46 | Can opt out |
| Mistral Large 4 | fields | 49/50 | 1 | 6.8 s | 28.5 s | $1.73 | Can opt out |
| GLM 5.3 Flash | changes | 52/58 | 6 | 1.1 s | 9.7 s | $0.13 | not checked |
| Mistral 5 Nano | fields | 40/42 | 2 | 1.2 s | 9.3 s | $0.12 | Yes, no opt-out (preview) |
| Gemini 3.5 Flash-Lite (before) | whole text | 23/28 | 5 | 0.8 s | 4.2 s | free tier | No, for EU users |
| Mistral Small 4 | changes | 29/36 | 6 | 1.6 s | 4.5 s | $0.13 | Can opt out |
| Ministral 3 14B | fields | 36/50 | 10 | 2.5 s | 13.3 s | $0.14 | Can opt out |

The rows did not all see the same cases: the prompt improved along the way, and weaker models were dropped early.
Gemini answered 503 (overloaded) to 20 of 161 calls. Those count as failures, because in production they fell to Llama.

**Spoken amounts** (a price and a total, in words):

| | Model converts them | Code converts them | Plus one retry when the check objects |
|---|---|---|---|
| Mistral 5 Flash | 57/60 | 58/60 | 79/80 |
| Mistral Medium 3.5, changes | 88/100 | 96/100 | 95/100, figures right but "Total" written as a job |

## Design

1. **The model never writes the quote's text.** It fills in fields, and code builds the text.
2. **Code checks the answer** (`parecemErrados`): no number he did not say, no number he said gone missing, no job
   dropped. If it objects, Medium tries. If Medium fails the check too, the page asks him to look at the numbers.
3. **Dropped as not worth it:** converting spoken numbers to digits in code. Voxtral already writes digits, except on
   very bad audio.
4. **Gemini and Llama are gone.** Gemini was overloaded too often to be a backup, and if Mistral is down
   there is no transcription either.

## Voice

20 scripts (92 key words, 26 of them numbers) read by the macOS Portuguese voice: clean, with loud noise, and far away.
Chrome 159 and Voxtral got the same clips. **This is a computer voice fed straight in, not Acácio and not a real microphone.**

**Key words lost, of 92** (numbers lost, of 26):

| | Clean | Noise | Far away |
|---|---|---|---|
| Chrome (before) | 9 (3) | 58 (11) | 90 (24) |
| Voxtral Small 3.1 + word list | 2 (0) | 17 (2) | 45 (6) |
| Voxtral Mini 3.1 + word list | 3 (0) | 21 (2) | 49 (5) |

**Final quotes after Mistral 5 Flash, of 20:**

| | Clean: right / wrong / asks again | Noise: right / wrong / asks again |
|---|---|---|
| Chrome (before) | 14 / 6 / 0 | 4 / 9 / 7 |
| Chrome + its 5 best guesses | 15 / 5 / 0 | 4 / 9 / 7 |
| Voxtral Small + word list | 18 / 2 / 0 | 9 / 10 / 1 |
| **Both, compared** | **19 / 1 / 0** | **5 / 4 / 11** |

Voxtral alone was chosen: on clean audio it is as good as both together, and it is simpler.

- **Both, compared:** Flash gets the two transcripts and picks what makes sense. If they share under 40% of their words,
  the app asks him to repeat. In noise this also threw away 5 dictations that Voxtral alone got right.
- On clean audio 19 against 18 is a tie. The reason to use both is fewer wrong quotes in noise.
- **Voxtral makes up fluent sentences when it cannot hear**, and gives no warning. Silence gives empty text.
- The one miss they all share is the heading "remodelar a cozinha" being dropped. That is Flash, not the hearing.
- Voxtral took 0.7 s (median) and 5.2 s at most. A 42-second clip took 3.7 s.
- Flash took over 8 s on 15 of 145 replies, all in the noise set. Asked again, 10 of those 15 came back under 8 s.
- Voxtral Small costs $0.004 a minute, and the live words (Voxtral Realtime) $0.008: $7.20 for 600 one-minute dictations.

**Settings tried:**

| | Setting | Result |
|---|---|---|
| Voxtral | word list (`context_bias`) | Helps in noise: 15 lost instead of 32 in the same pass |
| Voxtral | `temperature` 0, or a sentence of context | No real difference |
| Voxtral | segment `score` | Always empty, so it cannot flag a bad transcript |
| Chrome | `maxAlternatives` 5 | One more clean quote right, none in noise |
| Chrome | word list (`phrases`) | Refused for pt-PT: `phrases-not-supported` |
| Chrome | on-device recognition | pt-PT can be downloaded. Not tried |
| Chrome | noise suppression | Needs a real microphone. Not tried |

Voxtral sometimes writes "€2,275" the English way; `passarATexto` turns it into 2275.

Not tested with Acácio's own voice and microphone: production will tell.

## Terms to remember

- Mistral previews (Mistral 5, Voxtral 3.x) train on what is sent, and no setting turns that off
  ([terms, 4.3](https://legal.mistral.ai/terms/commercial-terms-of-service)).
- For the others, turn it off in Admin → Privacy → "Anonymous improvement data".
- Medium 3.5 retires on **30 April 2027**.
