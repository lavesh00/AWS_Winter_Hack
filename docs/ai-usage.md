# AI usage

Required in the write-up. Lists every AI tool actually used to build this project, and every AI model the product calls.

## Used to write the code
| Tool | Used for |
|---|---|
| Claude Code (Claude Sonnet 5.5, Anthropic), in the Claude desktop app | Wrote and tested the pipeline core, game engine, web app, CDK stack and docs in the first build session. Humans review every commit. |

Add a row here for any other assistant a teammate uses (Copilot, ChatGPT, Cursor, etc.) before it touches the repo.

## Models the product calls
| Model | Job | Status |
|---|---|---|
| Amazon Transcribe (hi-IN, custom vocabulary) | Word-timed speech to text | Designed, **not yet run** |
| Amazon Bedrock Nova 2 Lite (or Nova Lite) | Describe what Dadi's hands do, **estimate how much goes in** (`amountHint`) and say what the food should look like at the end of each step (`lookFor`). Sees no audio. Never states a temperature, cook time or safety claim. | Adapter and Forge Lambda wiring written and tested with fake replies, **never called**. Runs only when the job asks, `AI_ENABLED=true` (CDK `-c enableAi=true`), the kill switch is off and the clip is at most 25 MB; otherwise a labelled template |
| Amazon Polly (Kajal) | Hindi narration | **built, never called**: the API's narration route and Polly adapter are tested for the request they build only, and ship switched off (`-c enableNarration=true`). Until then the browser voice speaks and the screen says so |
| Bedrock Guardrails | Block food-safety and medical claims | **not yet built** |

## What AI is not allowed to do here
Decide scores, XP, authorization, food safety, doneness safety, allergens or cook times. Code enforces this: timers come from Dadi's step length, the AI star cap is 2, the arcade is scored by the server.

## What AI does decide, and how it is kept honest (D-048 to D-051)
Amounts. Nova's reading of the video is one input to `thodasa/estimator.py` (plain code), together with what Dadi said and the family's own history. The code snaps it to a rung, caps a video-only estimate at medium confidence and writes its reasons. Every such amount is labelled "AI estimate" in the recipe, the cookbook and the arcade until Dadi taps yes or corrects it; only her tap counts as hers, and only her amounts teach the family dictionary. The share of estimates she confirms is shown as the agreement rate. **The accuracy of Nova's real hints is unmeasured**: it has never been called.

## Not written by the team
Third-party libraries and fonts are listed with licences in `THIRD_PARTY_NOTICES.md`.
