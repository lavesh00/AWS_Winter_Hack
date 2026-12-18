# Thoda Sa: Dadi's Winter Kitchen Quest

> Dadi says thoda sa. Can you learn what she means?

A family game that turns a grandmother's running commentary and hand gestures into a recipe a first-timer can cook.
**Dadi uploads one video and nothing else.** The app transcribes her words, watches her hands, lines the two up, estimates every
"thoda sa" (labelled "AI estimate"), writes the recipe and turns it into a game, the Rasoi Arcade, where you pour the amounts.
Dadi only checks: one tap per amount, or one tap for all. **The AI estimates, Dadi verifies, code enforces.** It is not specific
to gajar halwa: the amount ladders are chosen by ingredient, not by recipe.

Built for the WeMakeDevs x AWS Builder Center Winter Hacks, challenge "Andaaz Se".

## Honest status

This is an early build. Read this before the rest.

| Works today (verified, see `docs/verification-log.md`) | Designed or written, **not run on AWS** | Not started |
|---|---|---|
| Java 21 API (`services/api`, 64 operations incl. the AI-estimate verify routes, Rasoi Arcade, Dadi Units calibration, Rasoi Live, Cook-Off, streaks, 16 badges, Sardi Pass, festival packs, family digest): every rule server-side; run over an in-memory store and over **DynamoDB Local**. Web **live mode** against it (sign-in stand-in on localhost only). Judge Demo sandbox in the browser: consent-gated clip check (nothing is uploaded), forge replay, evidence review, Thoda Sa? rounds with blind guesses, seal and reveal, idempotent XP, publish gate, cook-along with timers and combo, Dadi Approval photo step, cookbook card, share image, delete and withdraw consent, a Keeper safety net for vague phrases the detector's list does not know, amounts shown in ml and litres with a settable katori size, and Keeper-added choices beyond the first four | Cognito (hosted UI + PKCE client), S3 presigned upload, EventBridge trigger, Step Functions QuestForge, the API Lambda and HTTP API with a JWT authorizer, Polly narration and Guardrail check (Java adapters tested for the request they build, never called), Transcribe parsing, Nova adapter (fake model only), CostGuard. The CDK stack synthesises and passes 23 assertions; **never deployed** | AppSync Events push, Cedar, scheduled nudges, Strands agent, Sonic, Rekognition, cross-family league |
| Web: 188 tests (incl. arcade and verification) (rules, upload, boss, unlisted-phrase, measures, live client, PKCE, state mirror, narration chain, voice commands). Java API: 241 test results, 0 failures (`mvn test`, 18 Dec; the HTTP tests run twice, in memory and over DynamoDB Local), including 120 concurrent votes scored once | | Real footage (the sample quest is **scripted**, labelled as such) |
| Pipeline core: 190 tests (18 Dec, `python -m pytest`; amount estimator, auto-publish, lexicon, aligner, quest builder, schema, handlers on local files, accuracy evaluator) | | Gate 0 (no AWS credentials in the build session) |

Everything in the UI that is a stand-in says so: "Curated sample", "scripted stand-in", "footage pending", "AWS backend not connected".

## Try it (5 seconds, no sign-up)

```powershell
cd apps/web
npm install
npm run dev          # http://localhost:5173
```

1. Pick **Playing as: Dadi (Keeper)** in the header, open **Thoda Sa?**, and open round 1.
2. Switch to **Riya** and lock in a guess. Switch to **Kabir** and lock another.
3. Switch back to Dadi, choose the true amount, seal it, reveal it.
4. Repeat for the other rounds, then **Review** and publish as Dadi, then **Cook** as Riya.
5. After the last step, send a photo as Riya (**Dadi Approval**), then switch to Dadi and give stars.
6. **Add clip** shows the consent gate and the delete and withdraw flow. Nothing is uploaded.

Open a second browser tab as a different person: the state syncs between tabs.
(It is browser-local, not a network room. See `docs/decisions.md` D-010.)

## Repo map

| Path | What |
|---|---|
| `apps/web` | React 19 + TypeScript + Vite + Tailwind + Framer Motion. `src/engine` is the rules engine. |
| `services/pipeline` | Python: Andaaz lexicon, Transcribe parser, Nova adapter, aligner, quest builder, CostGuard, MP4 duration reader, Lambda handlers |
| `services/api` | Java 21 (Maven): the rules, the routes, the DynamoDB store, S3/Cognito/Polly/Bedrock adapters, one Lambda handler, a local dev server |
| `infra` | CDK (TypeScript): buckets, table, Cognito, API Lambda + HTTP API, pipeline Lambdas, Step Functions (`asl/questforge.asl.json`), EventBridge, Budgets, SSM flags |
| `contracts` | `quest.schema.json`, `engine-vectors.json` (shared by TS and Java), `openapi.yaml` (the routes that exist) |
| `fixtures/synthetic` | The scripted sample recipe |
| `scripts` | `gate0.py` (account check), `seed_demo_quests.py` (runs the real pipeline code to build the sample quest), `evaluate.py` (scores the detector against hand labels) |
| `eval` | How to label a clip, and the label template. No results yet. |
| `docs` | `phrases.md` (every phrase the app knows), `decisions.md`, `verification-log.md`, `ai-usage.md`, `privacy-and-cost.md`, `architecture.mmd`, `demo.md`, `submission.md` (checklist), `writeup.md` (draft with blanks) |

## What this does not do yet

Written on 18 Dec so a reader does not have to find these out. The audit that found them is in `docs/audit/REPORT.md`.

- **No model has looked at a video yet.** Bedrock (Nova) is blocked on our AWS account, so every real run so far is transcript-only. The video-reading code exists and passes tests with a fake model; its accuracy is unmeasured.
- **No Strands agent exists.** The pipeline is a Step Functions state machine of plain Lambdas (`docs/decisions.md` D-060).
- **No accuracy number on real footage.** The evaluation harness is in `eval/harness/` with unit tests; the ground truth has to be labelled by a person. Until then, treat any amount shown as an *AI estimate* (the app labels it as one).
- The sample quest is scripted and labelled "Curated sample". One real 59 s clip went through Transcribe on AWS; its transcript is private.
- Commit history: many commits carry the same timestamp because the early work was committed in bulk. Planning documents are dated 16 Dec; build work for the event is in the later commits.

## Run it on the real clip, offline

`python scripts/real_run.py --check` says what is missing; `python scripts/real_run.py` forges the quest from a downloaded Transcribe result and scores it against hand-made labels. No AWS call. Steps in `docs/audit/REAL_RUN.md` and `docs/audit/LABELLING.md`. The harness itself: `cd eval/harness; python -m pytest -q` (18 tests).

## Test commands

```powershell
cd services/pipeline; python -m pytest          # 193 tests (18 Dec)
cd apps/web;          npm test                  # 195 tests (18 Dec)
cd apps/web;          npx tsc -b                # type check
cd infra;             npm test                  # 25 CDK assertions
cd services/api;      mvn -B test               # 241 results with JDK 21 (HTTP tests run in memory and over DynamoDB Local)
python scripts/seed_demo_quests.py              # regenerate the sample quest from the pipeline code
```

## Run the real API on your laptop (no AWS)

Needs JDK 21 and Maven. The local server seeds a family `demo` (dadi = Keeper, riya and kabir = Learners) and the sample quest.
It trusts `Authorization: Bearer dev:<sub>:<GROUP>` **only here**; the deployed API trusts nothing but a Cognito JWT.

```powershell
cd services/api; mvn -B package -DskipTests
java -cp target/thodasa-api.jar thodasa.api.local.LocalServer     # http://localhost:8787
node scripts/dev-live.mjs                                          # web in live mode on http://localhost:5174
```

Live mode is chosen by `VITE_API_URL`. Without it the app is the browser-only Judge Demo. Other variables:
`VITE_DEV_AUTH=true` (local API only), `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_CLIENT_ID`, `VITE_FAMILY_ID`.

## How it is meant to run on AWS

S3 (private, 7-day expiry) -> EventBridge -> Step Functions Standard -> CostGuard -> Transcribe (hi-IN, custom vocabulary, word times)
-> rule-based Andaaz lexicon -> Bedrock Nova (sees hands, no audio) -> deterministic aligner -> quest builder -> DynamoDB.
Diagram: `docs/architecture.mmd`. Cost and privacy rules: `docs/privacy-and-cost.md`.

## Next steps for the team
1. **Gate 0**: a teammate with credentials runs `python scripts/gate0.py` and pastes the result into `docs/verification-log.md`.
2. Film two recipes with consent. Hands-only. Replace the scripted sample (feature M11).
3. Agree to upgrade the one shared AWS account to the Paid plan (Transcribe needs it) or fall back to `TRANSCRIPTION_BACKEND=whisper`.
4. Build the API (`mvn -f services/api package`), then deploy: `cd infra; npm run synth`, then `cdk deploy -c alertEmail=you@example.com [-c webUrl=https://your-site]` with the team's yes. Upload the demo clip to `demo/gajar-halwa.mp4` in the raw bucket.
5. Build the web app with the stack's outputs: `VITE_API_URL` (ApiUrl), `VITE_COGNITO_DOMAIN` (CognitoDomainUrl), `VITE_COGNITO_CLIENT_ID`.
6. Optional, costs money, needs the team's yes: `-c enableAi=true` (Bedrock Nova), `-c enableNarration=true [-c guardrailId=...]` (Polly voice, capped at 5,000 characters per family per day), `-c enableDigest=true` (one SNS topic; each person subscribes their own email).
7. Everything to do after the deploy, in order, is in `docs/ULTIMATE_PROMPT.md`.

Licence notes: `THIRD_PARTY_NOTICES.md`. AI tools used: `docs/ai-usage.md`.
