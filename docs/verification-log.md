# Verification log

Every line says what was run, where, and what happened. If a thing is not here, it was not verified.
Dates are the build session's (2026-12-16). Nothing in this file has been run against a real AWS account.

## Gate 0 (account, Region, services): BLOCKED, not passed

| Check | Result | Notes |
|---|---|---|
| `sts get-caller-identity` | **not run** | No `aws` CLI on the build machine, no `AWS_*` variables, and the AWS connector in the session was not authorised. |
| Plan type (Free vs Paid) | **unknown** | Needed for Transcribe. Teammate with a payment method upgrades the one shared account (decision D-002). |
| Home Region | **unknown** | Settings > Project > Overview. India accounts default to ap-southeast-2. Nothing in the repo hardcodes a Region. |
| Transcribe hi-IN + vocabulary | **not run** | `scripts/gate0.py --i-approve-spend --clip s3://...` |
| Whisper container | **not built** | Only needed if Transcribe is blocked. |
| Bedrock `global.amazon.nova-2-lite-v1:0` | **not run** | Fallback `amazon.nova-lite-v1:0` is in `scripts/gate0.py`. |
| Polly Kajal (hi-IN) on the deploy identity | **not run** | |

**To close Gate 0:** run `pip install boto3` then `python scripts/gate0.py` (free, read-only). Add `--i-approve-spend` only after the
team agrees; the paid calls cost a few cents. Paste the JSON it prints below.

## Tests that were run (local machine, no AWS)

| What | Command | Result |
|---|---|---|
| Pipeline unit tests (Python 3.13.0, pytest 9.2, pydantic 2.9) | `cd services/pipeline && python -m pytest` | **165 passed** |
| Game engine tests (vitest 2.1.9) | `cd apps/web && npm test` | **109 passed** (46 rules/room, 12 upload and consent, 6 boss step, 10 unlisted-phrase flow, 27 measures, 8 add-a-choice) |
| Web type check | `cd apps/web && npx tsc -b` | clean |
| Web production build | `cd apps/web && npx vite build` | built |
| CDK assertion tests | `cd infra && npm test` | **10 passed** |
| Two-persona round in the real UI (browser pane) | scripted clicks | see below |

### What the pipeline tests cover
- Andaaz detector: 22 labelled phrases (Devanagari and romanised), 4 negatives. On this set: precision 1.00, recall 1.00 (24 true positives, 0 false positives, 0 misses).
  **This set was written by the person who wrote the detector, so it proves the code does what it says, not that it generalises.** The real number comes from team-filmed clips with Hindi-speaker labels (S8), not yet done.
- Transcribe parsing: word times, punctuation attach, alternative only if more confident, missing time dropped (never 0), negative / reversed / non-monotonic / out-of-duration rejected.
- Nova adapter: valid JSON in a fence, 5 kinds of malformed output, retry-then-recover, throttle goes straight to a labelled template. (Superseded 2026-12-17: the prompt now asks for an amount estimate and still forbids temperatures, times and safety claims.)
- CostGuard: cache hit costs $0, over-size rejected, kill switch, monthly cap (and releases the job slot), daily cap, 2 attempts per asset.
- Quest builder: schema-valid, evidence on every level, (superseded: amounts are labelled AI estimates until Dadi confirms, D-048) timers only from Dadi's step length, publish gate, template fallback forces Keeper review.
- Handlers: MP4 duration read from the file's own `mvhd` box (v0, v1, moov-at-end), parse then forge end to end on local files.

### What the engine tests cover
- Golden vectors in `contracts/engine-vectors.json` (ranks, guess XP, combo, boss XP, improvement-only boss XP, flat awards).
- Ledger idempotency, including 200 replays of one action awarding once.
- Room: full round, no leakage of the sealed amount or other guesses before reveal (viewer projection), idempotent commands, **200 votes scored exactly once even when REVEAL is retried**, role matrix (9 cases), 404 for another family.
- Dadi Units mean and spread.
- Publish gate on the real generated sample quest (TypeScript mirror agrees with the Python gate: closed until every amount is sealed, rung must be on the ladder, rejecting a step removes it from the gate).
  The 200-vote test is **in-process**. It is not the HTTP load test against DynamoDB that S8 asks for.

### Real UI run (browser pane, Judge Demo sandbox)
Scripted clicks through the actual React app, as three personas:
- Dadi opened round 1; Riya and Kabir locked guesses; Riya's view showed no sealed amount before reveal; Dadi saw "2 guesses locked in".
- Dadi sealed 2 tbsp and revealed. Riya got "Exact, +100 XP", Kabir "One step off, +50 XP", Dadi's stamp +50. Ledger matched.
- A Learner has no Seal button and a disabled Publish button.
- Rounds 2-5 completed, all 5 amounts sealed, every level became ready, quest status ready.
- Dadi published (+150). Riya cooked all 7 levels: finishing the timed level early was refused ("Let the timer finish first"), combo ramped 40, 50, 60, 70, 80, 90, 100, finish +300. Cookbook card unlocked.
- Mobile: checked at 375 px for horizontal overflow only (none). Not covered: two real tabs at once (BroadcastChannel sync was not exercised), screen-reader pass, keyboard-only pass.

### Added after the first slice (2026-12-16, all local, nothing committed yet)
- **Upload gate and consent (M2/M3, sandbox only).** `engine/media.ts` checks type, size (100 MB), length (180 s), role, and all four consent boxes, mirroring CostGuard. 12 tests cover limits, consent, 7-day expiry to the millisecond, delete, revoke, and who may delete.
  In the real UI: a `.txt` file was refused with both reasons listed; a real MP4 made by the browser's own recorder passed the checks, was added, then deleted: the record kept the consent proof and lost the file name, and the audit log showed `ADD_MEDIA` and `DELETE_MEDIA`.
  **The file is never uploaded, transcribed or stored.** That needs the deployed API (presigned S3 PUT). Not verified: the Withdraw consent button in the browser (same code path as Delete, covered by the store test only in spirit), and a Learner trying to delete someone else's clip in the browser (covered by the engine test).
- **Dadi Approval boss step (S3, sandbox only).** `engine/boss.ts`: photo needs a finished quest, an image under 10 MB; only the Keeper scores; stars 0-3; XP only for improvement. 6 tests. In the real UI: Riya submitted, Dadi gave 2 stars (+100), a worse retry of 1 star gave +0, a 3-star retry gave +50: 150 in total, ledger matched. The AI star count is `null`: no model scores anything.
  Photos live only in the memory of the tab that chose them and are never written to storage. A Keeper in a different tab cannot see them.
- **Nova wiring in the Forge Lambda.** `handlers._ai_invoker` runs Nova only when the job asks, `AI_ENABLED=true`, the kill switch is off, a media URI is given and the clip is at most 25 MB. Anything else gives a labelled template with the reason. 6 tests use a **fake invoker**: no Bedrock call has ever been made. Token usage is passed on only when a real call set it.
  CDK: `AI_ENABLED` is `false` and no role may call Bedrock unless deployed with `-c enableAi=true` (2 new assertions). The state machine now passes the media URI to the forge step (`cdk synth` still passes).
- **Unlisted vague phrases (suggester).** The lexicon is a fixed list of 19 phrase types, so a speaker could say a vague amount it does not list. `thodasa/suggest.py` flags phrases shaped like one (five grammar patterns) as **suggestions, never amounts**; the Keeper adds each as an amount (still needs her seal, no AI guess) or dismisses it, and **an open suggestion blocks publishing**. She can also add an amount by hand. 26 pipeline tests (9 missed phrases found, 7 ordinary cooking lines not flagged, no re-suggesting what the lexicon found, the publish block, add/dismiss/replay, no mutation) and 10 web tests, including a check that the TypeScript and Python answer ladders are the same (`contracts/ladders.json`).
  Real UI: a Learner sees the suggestion read-only; as Dadi, sealing all 5 listed amounts left Publish disabled with "might be a vague amount"; adding it as a kaju amount made a new unsealed amount, which blocked publishing until sealed, then publishing worked. After a reset, dismissing it and adding an amount by hand also worked. Both are in the audit log.
  **Correction to an earlier claim:** I first said "zara si dhaniya" would be missed. It is not: the lexicon catches it by fuzzy match on "zara sa" (checked). "kuch boondein", "swad anusar", "apne hisaab se", "jitna ghee chahiye utna", "adha katori" and "thode se" were real misses and are now flagged.
  **How well the suggester finds real phrases is unmeasured.** The test phrases were written by the same person who wrote the patterns. It can also over-flag, which is why the Keeper can dismiss with one click. The sample recipe now contains one scripted unlisted phrase ("कुछ काजू") so this path can be shown.
- **Real measures and custom amounts.** Every spoon and katori choice now also shows its volume in ml and litres ("4 tbsp = 60 ml (0.06 L)"). 1 tbsp = 15 ml and 1 tsp = 5 ml are standard. **A katori is not standardised**, so 0.15 L is a labelled *default* ("default, not measured") and the Keeper sets her own in Review (valid range 0.05 to 0.5 L; it changes display only, never a sealed amount). The Keeper can also add her own choice beyond the generated four (e.g. 6 tbsp, or 250 ml): it takes the next free id, is placed by real volume, keeps every earlier id so locked guesses stay valid, and is refused if it duplicates a choice, has more than two decimals, is over 5 L, or the round already has 8 choices.
  27 + 8 web tests and 21 pipeline tests; TypeScript and Python run the **same** vectors (`contracts/measures-vectors.json`).
  Real UI: katori set to 0.2 L (2 L refused), katori choices re-labelled 100/200/300/400 ml; 6 tbsp added in Review with a live "= 90 ml (0.09 L)" preview; a duplicate and a 3-decimal entry were refused with a reason; during a live round Riya locked 4 tbsp, Dadi added 8 tbsp, sealed it and revealed: shown as "8 tbsp = 120 ml (0.12 L)", Riya two steps away so 0 XP; a Learner has no add control; the quest's ladder and the room's ladder were identical afterwards; both adds are in the audit log.
  **Not verified:** that 0.15 L suits any real katori (it is a guess); the Withdraw/other flows were unchanged. Added choices follow the same rule as generated ones: "one step away" means the neighbouring choice, so a big gap between choices still counts as one step.
- **Accuracy harness (S8 tooling).** `thodasa/evaluate.py` and `scripts/evaluate.py` compute cue precision and recall, start-time error, word error rate and alignment accuracy against a label file. 17 tests. It also reports how many lexicon misses the suggester flagged and how many stayed silent. `claimable` is true only for hand-labelled sets with at least 20 cues; synthetic labels print "Not a claim". **No accuracy number has been produced from real footage.** A plumbing run on labels copied from the detector's own output printed 100 percent: that is circular and is not a result.

### Java API, live mode and CDK (2026-12-16, all local, nothing committed)
Toolchain: JDK 21.0.12.1, Maven. Final runs:
- `mvn -B test` in `services/api`: **124 tests, 0 failures** (default run), then the **HTTP tests again over the real `DynamoStore` on DynamoDB Local: 42 tests, 0 failures**. The store contract (12 tests) runs on both the in-memory store and DynamoStore.
  Covered: golden vectors shared with the web engine, room state machine, role and family isolation (another family is 404, a stale token group is 403 STALE_ROLE, no token is 401), sealed answers never in a response before REVEAL, learner redaction until publish, idempotency, Keeper-only edits, publish gate with reasons, server-timed cook steps, idempotent XP, boss rules, media consent and expiry, narration (server-chosen words, per-day cap before any synthesis, guardrail refusal audited, cache counted once).
  DynamoDB Local found three real bugs the in-memory store hid (empty `SET`, two operations on one item in a transaction, duplicate grants), and a key mismatch between the pipeline and the API; all fixed (D-032, D-033).
- Real browser run, web live mode against the local Java API: Riya's view showed the server quest with Learner restrictions; Dadi created a room and opened round 1; Riya locked "2 tbsp" and saw "Nobody sees them until Dadi reveals"; Dadi sealed 2 tbsp and revealed; Riya saw "Exact. +100 XP". The server's own ledger, leaderboard, sealed amount and audit log (CREATE_ROOM, OPEN_ROUND, SUBMIT_GUESS, SEAL, REVEAL) matched via curl. Default sandbox mode was re-checked afterwards.
  **Not exercised in the browser:** cook-along, boss photo, publish and media upload in live mode (covered by the Java HTTP tests only), and narration playback.
- `apps/web`: `tsc -b` clean, `vite build` ok, **147 tests** pass. `services/pipeline`: **165 tests** pass. `infra`: **23 CDK assertions** pass and `npm run synth` succeeds with the real shaded jar (19.5 MB, no test-only dependencies inside).
- The Polly and Guardrail adapters are tested only for the **request they build** (voice Kajal, neural, hi-IN / en-IN, plain text; guardrail source OUTPUT). No call was made.

### The remaining offline features (2026-12-16, all local, nothing committed)
Built: Dadi Units calibration, Rasoi Live verdicts, Cousin Cook-Off, daily streak with Kambal Freeze, 16 badges and the Sardi Pass, festival packs, the family digest, voice commands. Final runs:
- `mvn -B test`: **153 tests, 0 failures**; the HTTP tests rerun over DynamoDB Local: **64, 0 failures**. New: 21 feature tests, 6 streak tests, an SNS request test, and a **120-learner concurrent vote test** (32 threads, retrying on stale versions like the app does: every vote lands, the count is exact, every learner is paid exactly once, replays pay nothing). It ran over the in-memory store and over DynamoDB Local.
  **The load test found a real bug**: one reveal needed more than DynamoDB's 100-item transaction limit once about 45 people had guessed. Fixed by splitting the payout (D-046) and by making the store count items the way DynamoDB does.
- `apps/web`: `tsc -b` clean, `vite build` ok, **152 tests** (5 new for voice commands). `infra`: **25 assertions** (2 new for the digest topic).
- Real browser run, web live mode on the local Java API: as Dadi, saved "mutthi of atta = 3.5 tbsp" (+60 XP; it showed as 52.5 ml under "Measured with real spoons", apart from the amounts sealed in games); sent the "Lower the flame" verdict to Kabir from the Cook screen; as Kabir the Cook screen showed it in Hindi and English with the honest label "browser voice: default voice (no Hindi voice installed)"; the Streak and badges tab showed 0 of 16 badges, the Sardi Pass tiers and the nudge; Family digest was refused for a Learner; Cook-Off listed none. This also caught a display bug (a katori was shown as ml), now fixed.
- **Not exercised in a browser:** creating and judging a Cook-Off, the digest and its Send button, the voice-command listener (only the parser is tested, in a test; the browser's speech recognition was never run), Polly audio, and the festival tag picker. They are covered by the API tests, not by clicking.
- Voice commands use the browser's own recognition (Chrome and Edge). Firefox has none, and the button then does not appear.

### Automatic recipe from one video, and Rasoi Arcade (2026-12-17, all local, nothing committed)
What changed: Dadi uploads a video and nothing else. The pipeline transcribes, finds the vague phrases, reads the video (Nova), lines words and hands up, **estimates each amount** (D-048 to D-049), builds the recipe and publishes it (D-050). Dadi verifies with one tap. Rasoi Arcade plays the same recipe as pours. Final runs:
- `services/pipeline`: **178 passed** (new: estimator, amount-hint validation, auto-publish handlers, a packaging test that no module needs a third-party package).
- `apps/web`: `tsc -b` clean, `vite build` ok, **178 vitest** passed (new: arcade rules against shared vectors, AI-estimate verification, agreement rate, locks).
- `services/api`: `mvn -B package` **165 tests, 0 failures**, then the HTTP tests again over DynamoDB Local **74, 0 failures** (new: arcade routes, verify, verify-all, estimates, rooms on published quests, arcade vectors).
- `infra`: **25 CDK assertions** pass and `npm run synth` succeeds.
- Real browser run (web live mode on the local Java API, auto sample quest): Riya opened the Arcade, poured 2 tbsp for the ghee stage and got "Perfect +100", target shown as "AI estimate, not yet checked by Dadi"; as Dadi, Review showed "6 amounts estimated, 0 checked", one tap on "Confirm every AI estimate" made all six "verified by dadi" with agreement 100%, and +150 XP for the first verification. Home, Upload and Forge copy were read in the page.
- **Fixed on the way:** the pipeline's Nova module imported pydantic, which a plain-zip Lambda does not have (D-058).
**Not verified:** anything on AWS. **Real Nova amount hints have never been seen**: the sample's hints are scripted by the team in `fixtures/synthetic/gajar-halwa.script.json`, so the sample proves the code path, not the model's accuracy. The agreement rate in the sample is meaningless until Dadi checks real estimates. Only one recipe (gajar halwa) has ever been run through; the code is generic but a second recipe has not been filmed. Not exercised in a browser: Arcade stir mini-game, the correction flow ("No, use the amount I picked"), Cook-along on the auto quest, sandbox mode after these changes. Arcade in the real UI was on desktop width only.

## Not verified (explicit)
Everything that needs an AWS account: the API Lambda actually running (cold start, memory, the 20 s limit), API Gateway and the JWT authorizer, Cognito hosted UI and token groups, S3 presigned PUT with SSE-KMS, EventBridge trigger, Step Functions execution (the `RecordFailure` intrinsic functions were checked only as a graph), Transcribe, Nova, Polly, Bedrock Guardrails, DynamoDB IAM and throttling, X-Ray, Budgets. AppSync Events and Cedar are not built. `cdk deploy` has never been run and Gate 0 has never been run.
