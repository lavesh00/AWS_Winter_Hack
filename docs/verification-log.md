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

### Gate 0 run, 2026-12-17 (read-only; nothing created, nothing spent, `--i-approve-spend` NOT used)
Run from the team laptop with `aws login` credentials and `python scripts/gate0.py` (needs `boto3` and `awscrt`; without `awscrt` boto3 cannot read `aws login` credentials and the first check fails with `MissingDependencyException`).

| Check | Result | Detail |
|---|---|---|
| sts get-caller-identity | **PASS** | account <account-id>. The identity is the account **root user** (`arn:aws:iam::<account-id>:root`). Fine for a first look; deploy with a least-privilege identity (open item). |
| Home Region | **PASS** | `ap-southeast-2` (set with `aws configure set region`; confirm it equals Settings > Project > Overview) |
| Transcribe (`list-vocabularies`) | **FAIL, then PASS after the upgrade** | First run: `SubscriptionRequiredException` (the Free-plan block D-002 predicted). `aws freetier get-account-plan-state` showed `FREE`, $100.00 credits, expiring 2027-06-15. Transcribe is a required challenge tag, so Whisper was dropped. **The account was upgraded to the Paid plan on 2026-12-17 with the team lead's explicit yes** (`aws freetier upgrade-account-plan --account-plan-type PAID`); the plan then read `PAID`, `ACTIVE`, credits still $100.00. Re-run: `list-vocabularies` reachable, 0 vocabularies (the `thodasa-hi-v1` vocabulary is not created yet; the CDK stack or a script must create it). No Transcribe job has been run. |
| Bedrock inference profile | **PASS (listing only)** | `global.amazon.nova-2-lite-v1:0` is listed. Nothing was invoked. `get-foundation-model-availability` for `amazon.nova-lite-v1` in ap-southeast-2 shows `authorizationStatus: NOT_AUTHORIZED` (agreement, entitlement and Region all `AVAILABLE`), so **model access may still need enabling**; unverified until a call is approved. |
| Polly hi-IN voices | **PASS (listing only)** | Kajal (neural, generative), Aditi (standard), Arjun and Kiara (generative) list `hi-IN` in ap-southeast-2. Nothing was synthesised. |
| Paid smoke tests (Polly, Bedrock, Transcribe job) | not run | needs the team's yes |
| Whisper container | not built | only if Transcribe stays blocked |

**Bug fixed in `scripts/gate0.py`:** the Polly check filtered by `LanguageCode="hi-IN"`, which matches only a voice's primary language. Kajal's primary is `en-IN` and `hi-IN` is an additional language, so the first run printed "none" and still said PASS. It now matches either field and fails on an empty result.

Also checked the same day, no AWS involved: JDK 21.0.13.1 (Temurin) and Maven 3.9.16 under `D:\dev-tools`; `mvn -B test` in `services/api` ran **165 tests, 0 failures**, then **74 HTTP tests over DynamoDB Local, 0 failures**.

**Gate 0 is not closed yet.** Open: a real Transcribe hi-IN job and the custom vocabulary (paid, a fraction of a cent, needs a yes), the Bedrock invocation and model access (unverified), the Polly synthesis, the Lambda concurrency quota (D-008), and confirming the Region against Settings > Project > Overview. The account is now on the Paid plan: spending past the $100 credits (or after they expire) is charged to the card on file, so deploy with `-c alertEmail=` to get the two Budgets alerts.

**DEPLOYED to AWS, 2026-12-17, with the team lead's explicit yes (account id, URLs and ARNs are deliberately not written here; the deploy outputs are kept outside the repo).**
- `cdk bootstrap` (one-time, approved: creates the `CDKToolkit` stack: asset bucket, ECR repo, deploy roles, the CloudFormation execution role has AdministratorAccess) then `npx cdk deploy ThodaSa --require-approval never` in **ap-southeast-2**. Deploy time 157 s. No `alertEmail` (the two budgets already exist), AI, narration and digest **off**.
- **Docs bug fixed:** the repo had no `infra/cdk.json`, so `npx cdk deploy` as written in Step 3 failed with "--app is required". Added `infra/cdk.json` (`npx tsc && node dist/bin/app.js`).
- Checked after deploy: stack `CREATE_COMPLETE` with 58 resources; state machine `ACTIVE` (STANDARD); Lambdas present (API: java21, 1536 MB, 20 s; four Python 3.12 pipeline functions); `ApiLogs` log group exists (7-day retention).
- **Step 3 "done" test passed:** `GET /families/x/me` with **no token returns 401**, and with the local-only dev stand-in token `Bearer dev:dadi:KEEPER` also **401**, so the authorizer is on and the deployed API ignores the dev token.
- **Not verified:** everything the API does behind the authorizer (needs a real Cognito sign-in), (superseded the same evening: the S3 upload, EventBridge trigger and a QuestForge run through Transcribe and Forge are now verified, see "FIRST REAL RUN ON AWS"; Nova is still not), cold start and the 20 s limit on the real Lambda. The raw bucket is empty; the demo clip is not uploaded.
- Cost note: about $1 a month for the customer KMS key; everything else is pay-per-use and covered by the credits while they last. Budgets alerts are the two created above.

**FIRST REAL RUN ON AWS, 2026-12-17 19:08 IST (team lead's consented clip, 59.2 s, 9.4 MB, hands and Hindi speech; the clip and transcript are private and not in the repo).** Uploaded to `uploads/team1/dadi-clip1.mp4` in the raw bucket; the S3 -> EventBridge trigger started QuestForge by itself.
- Path taken (from `get-execution-history`, not from the status, because this machine turns every failure into a record and still ends `SUCCEEDED`): Validate -> CostGuard -> Route -> StartTranscribe -> 2 polls -> ParseTranscript -> ForgeQuest -> Persist -> Done. **No failure branch.** Total 24 s.
- **Transcribe worked:** job `COMPLETED`, `hi-IN`, custom vocabulary `thodasa-hi-v1` applied; 65 words, 13 segments, mean word confidence 0.84, no alternative words used, no warnings. Billed 59 s, about $0.006. This also shows CostGuard, the MP4 duration reader (59.17 s) and the transcript parser working on real audio.
- **The detector found 9 vague-phrase cues** in the transcript (thoda sa, bas itna, chalati raho x2, jab tak rang, ek katori, chutki bhar, khushboo, gaadha) and the suggester flagged 1 more. **This is not an accuracy number:** nobody has hand-labelled this clip, so precision and recall are unknown (eval/README.md).
- **Quest built and saved:** `needs_review`, `visualSource: template`, 13 levels, 5 vague amounts, all `ai_estimated`. DynamoDB item written (`LIVE_UPLOAD`, v1). Estimates: one **high** (1 katori, from the spoken "ek katori") and four **low** (typical-reading defaults, because the video model did not run).
- **Why `template` and `needs_review`:** Bedrock is still blocked, so no Nova read of the video. This is the designed fallback (D-050), not a bug: the quest correctly did not auto-publish.
- **Observed quality issue, not fixed:** levels follow Transcribe's segment breaks, so one sentence can split in two (for example a sugar step cut after "15 से" and continued in the next level). The Keeper can edit wording in Review.
- **Not verified:** Nova (blocked), the API serving this quest to a signed-in user, the Review/seal/publish flow on AWS, the Forge and Under the hood screens reading a real run, Polly narration in the app, and Transcribe accuracy against a reference transcript.

**BUG FOUND IN THE LIVE APP AND FIXED, 2026-12-17: every call from the browser failed ("Could not reach the server").** After a real Cognito sign-in the app's first call (`GET /me/families`) was blocked by CORS. Cause: the API's only route is the JWT-protected `$default`, and a browser's CORS preflight (`OPTIONS`) carries no token, so API Gateway answered it with **401** and the browser refused to send the real request. The CORS headers were configured correctly; they just rode on a 401. Reproduced with curl (`OPTIONS` -> 401). **The local dev server hid it** (it has no authorizer and answers `OPTIONS` itself), and an existing infra test titled "...and only the preflight is open" asserted the opposite of its title.
- Fix 1 (`infra/lib/thodasa-stack.ts`): one explicit unauthenticated route `OPTIONS /{proxy+}`. The test now requires exactly that one route to be open and every other route to be JWT. `cdk diff` showed only 3 additions (route, integration, Lambda permission).
- Fix 2 (`services/api` `Api.handle`): after fix 1 the preflight reached the Lambda and got **405**, which browsers also reject. `OPTIONS` is now answered with an empty 204 before any routing; it reads no data. New Java test (HTTP tests over DynamoDB Local now 75, was 74).
- Verified on the deployed API with curl: preflight -> **204** with the CORS headers; `GET /me/families` and `POST /families` without a token -> **still 401**. Verified in the browser pane after sign-in: the app now reaches the API and shows "Which family?" (join or create).
- Not yet done: creating a family, the upload through the UI, and everything after it.

**Full local test run, 2026-12-17 (all offline; Windows, Node 22.16, JDK 21.0.13, Python 3.12.7):**

| Suite | Command | Result |
|---|---|---|
| Java API | `cd services/api && mvn -B test` | 165 tests, 0 failures; then 74 HTTP tests over DynamoDB Local, 0 failures |
| Java jar | `mvn -B package -DskipTests` | BUILD SUCCESS, `thodasa-api.jar` 19.8 MB |
| Pipeline | `cd services/pipeline && python -m pytest` | **189 passed** (178 original + 11 for the dormant Whisper fallback) |
| Web type check | `cd apps/web && npx tsc -b` | clean |
| Web tests | `npm test` | 13 files, **178 passed** |
| Web build | `npx vite build` | built (only the usual chunk-size warning) |
| CDK tests | `cd infra && npm test` | **25 pass, 0 fail** |
| CDK synth | `npm run synth` | succeeds; template has 24 resource types. No NAT gateway, EC2, SageMaker, OpenSearch, RDS, ECS, load balancer or CloudFront. One customer KMS key (about $1 a month). No Budgets in the template because `alertEmail` was not passed (the two budgets already exist, see below). |

These match the counts in the README. Nothing here touched AWS.

**Gap found while reading the synthesised stack: the Transcribe custom vocabulary is never created.** The state machine's `StartTranscribe` state passes `VocabularyName: thodasa-hi-v1`, but no CDK resource or script creates it in AWS (`scripts/seed_demo_quests.py` only writes the local file `infra/vocab/thodasa-hi-v1.tsv`). A job that names a missing vocabulary fails, so after a deploy **every upload would end in `FAILED_NEEDS_MANUAL` at the Transcribe step**. **Fixed the same day (approved by the team lead):** new `scripts/create_vocabulary.py` (plus `vocab.phrases()` and one test; pipeline total now 190). Run for real against ap-southeast-2: the first attempt with the full list was **rejected by Transcribe: "unsupported characters ("़") on line 2"** (the nukta, exactly the failure `vocab.py` warned about). The script's fallback without nukta/chandrabindu spellings then reached **READY with 43 phrases**; `get-vocabulary` confirms `thodasa-hi-v1`, `hi-IN`, `READY`; a second run reports "already READY, nothing to do". Free (no Transcribe charge for vocabularies).
- It uses the inline phrase-list format, so there is no `DisplayAs` ("ghee", "medium flame" keep Devanagari spelling) and no S3 file. The vocabulary is a decoder hint; **its effect on recognition is unmeasured** (no Transcribe job has run yet).
- Nukta words (`थोड़ा-सा`, `तेज़-आँच` etc.) are stored without the nukta, so they hint a slightly different spelling than Transcribe may output. The lexicon matches on a transliterated skeleton, so this is expected to be fine, but it is **not tested on real speech**.
- The vocabulary lives in the account, not in the stack. `cdk destroy` does not remove it, and a new account or Region needs the script again. Run it before the first upload.

**Paid smoke test, 2026-12-17 (`python scripts/gate0.py --i-approve-spend`, approved by the team lead; cost: fractions of a cent):**
- Polly `synthesize_speech`, voice Kajal, neural, hi-IN, one word: **PASS**, 6236 bytes of MP3 returned. Audio was not played, so how it sounds is unchecked.
- Bedrock Converse on `global.amazon.nova-2-lite-v1:0` and on the fallback `amazon.nova-lite-v1:0`: **FAIL, AccessDeniedException**: "Your account is currently being verified. Verification normally takes less than 2 hours... If you are still receiving this message after more than 2 hours, please let us know by writing to aws-verification@amazon.com." This is an account-verification hold (it began after the Paid upgrade), not a model-access or IAM problem, so it is **not** a verdict on Nova. Re-run later.
- Transcribe job: **not run** (needs a clip in S3, `--clip`).
- **Bedrock re-run, 2026-12-17 18:42 to 18:50 local (approved by the team lead):** the error changed from the verification hold to `ValidationException: Operation not allowed`, and it is the **same on all three ids tried**: `global.amazon.nova-2-lite-v1:0`, `amazon.nova-lite-v1:0` and `apac.amazon.nova-lite-v1:0`. `get-foundation-model-availability` for `amazon.nova-2-lite-v1` still says `authorizationStatus: NOT_AUTHORIZED` (agreement, entitlement and Region `AVAILABLE`). So this is an account-level restriction, not a bad model id; the cause is **unknown** (possibly the same verification still propagating). Nova is **not verified**.
- **Script bug fixed in `scripts/gate0.py`:** it claimed `amazon.nova-lite-v1:0` "is an in-Region model id". In ap-southeast-2 that model is inference-profile only (`list-foundation-models` shows `INFERENCE_PROFILE`), so the plain id cannot be called. The fallback is now `apac.amazon.nova-lite-v1:0` (override with `BEDROCK_FALLBACK_PROFILE`) and the check reports whether it is actually listed.
- **Next:** wait, then re-run. If it is still `Operation not allowed` after the 2-hour verification window, the account owner writes to aws-verification@amazon.com (as the first error message asks) and checks Billing for a pending payment verification.

**Budget alerts created, 2026-12-17, with the team lead's yes** (`aws budgets create-budget`, account <account-id>; read back with `describe-budgets`). The alert address is the team lead's own Gmail. These are the same two budgets the CDK stack defines:
- `thodasa-gross-usage-5usd`: $5 per month, credits **excluded**. Alerts: actual over 20%, 50%, 100%; forecast over 100%.
- `thodasa-real-money-1c`: $0.01 per month, credits **included**. One alert at actual over 100%. **If this one fires, a card is being charged: stop.**
- Email subscribers were confirmed present on both. **No test alert was sent**, so delivery to the inbox is unproven. Budgets lag by hours and are a warning, not a cap. They cost nothing.
- **Deploy note:** because these already exist under the stack's names, `cdk deploy -c alertEmail=...` would fail on a name clash. Deploy **without** `alertEmail`, or delete these two first.

A dormant Whisper fallback (`thodasa/whisper_backend.py`, `transcribe_whisper` handler, 11 tests; pipeline total 189) exists in the working tree, uncommitted, off by default (`ENABLE_WHISPER=false`) and not wired into the state machine or CDK. Transcribe is the backend.

### Read-only AWS check through the Claude AWS connector, 2026-12-17 (no resource created, nothing spent)
Signed in as the account **root user** (still open: use a limited identity; a policy to attach is in `infra/iam/thodasa-dev-policy.json`, not yet created in AWS). Calls: `sts GetCallerIdentity`, `freetier GetAccountPlanState`, `cloudformation DescribeStacks`, `budgets DescribeBudgets`, `bedrock GetFoundationModelAvailability`, `service-quotas ListServiceQuotas`, `transcribe ListVocabularies`. Results:
- Plan **PAID**, active. **Remaining credits: $160** (the $100 plus earned credits). Both budgets exist with actual spend $0.00.
- Stack `ThodaSa`: `UPDATE_COMPLETE` (the CORS fix is deployed). Vocabulary `thodasa-hi-v1`: `READY`.
- **Bedrock cause found: an account-level restriction, not a plan or model-access problem.** `GetFoundationModelAvailability` for Nova 2 Lite and Nova Lite: `authorizationStatus NOT_AUTHORIZED` while entitlement, agreement and Region are all `AVAILABLE`. The Service Quotas value for "Global cross-region model inference requests per minute for Amazon Nova 2 Lite" and for Nova Lite cross-region requests per minute is **0**. AWS's troubleshooting page describes exactly this (`ValidationException: Operation not allowed`, quotas of 0) as an account security restriction that IAM and model-access settings cannot fix; AWS must lift it. **Next:** the account owner opens an Account and billing support case (free) or emails aws-verification@amazon.com with the account id, Region and model ids.

### Live state seen by a read-only scan, 2026-12-17 (connector, nothing changed)
One confirmed Cognito user with an email; a family exists; **a second clip was uploaded through the app itself** (a `MEDIA` record with its consent document, status `uploaded`) and its Step Functions execution `SUCCEEDED`, taking the happy path with no failure event (Validate, CostGuard, Route, StartTranscribe, two polls, ParseTranscript, ForgeQuest, Persist, Done). Two executions in total, both succeeded. Two quest records exist, both `needs_review` with `visualSource: template` (Bedrock blocked). This shows the app's presigned upload, the EventBridge trigger and the pipeline working together on AWS. **Not checked:** the quest's contents, who is Keeper, anything after sign-in beyond the records above.

### Offline code changes after the merge, 2026-12-17 (no AWS)
- Template steps now join sentences Transcribe split (D-061); family history reaches the estimator through the forge Lambda (D-059, `history.py`, `familyId` in the state machine, `dynamodb:GetItem/Query` for the forge Lambda). Runs: pipeline **187 passed**, infra **26 passed**, `npm run synth` ok. **Not run on AWS:** the DynamoDB read in `history.load` has only been tested with fakes. It was not run against real DynamoDB; the IAM grant is only asserted in the synthesised template.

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


### All the AWS services on, and the clip re-run with the fixed pipeline (2026-12-18, deployed, pushed)
Why: the first real run (2026-12-17) showed that Nova answered with one-word actions ("add", "stir"), the title was the upload id, stirring steps had amounts, and Polly, the guardrail and the digest were never switched on. All of that was fixed and then run for real.
- **Nova, one test call** (approved first, under one cent: 15,841 input and 420 output tokens, `global.amazon.nova-2-lite-v1:0`, the clip passed from S3). It named the dish and returned seven events with full sentences, amount hints and a "look for" cue each. The reply is kept as `services/pipeline/tests/fixtures/nova_halwa_reply.json` and the real transcript is in `test_real_halwa.py`, so the same case runs offline in the tests.
- **Bedrock Guardrail** `thodasa-spoken-text` created (hate, insults, sexual, violence, misconduct at MEDIUM). `ApplyGuardrail` on a recipe sentence returned NONE; abusive text returned GUARDRAIL_INTERVENED. It does not read video, so it now screens the words Nova writes and the lines Polly reads (D-064).
- **Stack updated in place** (`enableAi`, `enableNarration`, `enableDigest`, `guardrailId`, `webUrl`; three redeploys, each succeeded). The SSM flag `ENABLE_AI` used to say false while AI was on; it now follows the flag. Cognito sign-in callbacks now include the hosted site.
- **Polly through the API**: Hindi narration of step 1 returned 200, synthesized and stored under `narration/` in the processed bucket; the same call again came back cached. Hindi and English narration of step 3 of the final quest returned 200. (The browser can only play it after sign-in; playback in a browser was not re-checked.)
- **Digest**: `GET /families/{f}/digest` built the text (Hindi and English) and `POST .../digest/send` published it to the SNS topic. Nobody is subscribed, so **no email was sent and delivery is unproven**.
- **The user's own 59 s clip, run three times** through the real path (presign, S3, EventBridge, Step Functions, Transcribe, Nova): each run succeeded in about 40 seconds, and each exposed one more flaw that was fixed before the next. Run 1: dry fruits had two amounts (one from the video, one from the phrase "थोड़ा ड्राई"). Run 2: no duplicate amount, but the left-over suggestion kept it from publishing by itself. **Run 3 (final):** published automatically, titled "Gajar ka Halwa", seven steps written as sentences (ghee, carrots, milk, sugar, cardamom, one stir, dry fruits), one amount on each of the six adding steps and none on the stir; amounts: ghee 1 tbsp, carrots ½ katori, milk 1 katori (heard from Dadi), cardamom ⅛ tsp, sugar 4 tbsp, dry fruits ½ katori. All are AI estimates; **none has been checked by Dadi, so there is no accuracy figure.**
- **Arcade on that quest** (API): six pour stages, one stir stage, each with the cue the video showed. The same quest shape is also played end to end in the Java tests.
- **Web**: type check clean, 199 tests; the live build was deployed to the hosted site and the served bundle was checked for the new screen and the API address.
- **Estimated cost**: three Transcribe minutes plus four short Nova calls, about ten cents at list prices (not read from Cost Explorer).
- **How these checks were made, and what they do not cover**: the API checks called the Lambda directly with a hand-made API Gateway event carrying the Keeper's membership, so **API Gateway and the Cognito authorizer were not exercised** in them (they were on 2026-12-17). Not checked: a real sign-in through the hosted site with this build, the arcade and "Hear Dadi" in a browser against the live quest, email delivery of the digest, a second recipe, and anything about accuracy. There is still no Strands agent (D-060).

### Real video on each step, fitted amounts, role doors, a game feel, an animated front page and CI/CD (2026-12-18, deployed)
Why: the team reported that the step video was missing after an upload, that amounts and units were all wrong, that every role saw every screen, that the arcade did not feel like a game and asked for a push-to-deploy pipeline. The stack was redeployed three times today (first with the web-facing changes, then twice more with estimator fixes found by the real runs) and the site was republished to Vercel. The served bundle contains the new screens and the API address, and the API still answers 401 without a token.
- **Run locally** against the Java dev API with the team's own clip served by the dev server (`-Dthodasa.devClip`, which only the local server has): the Review and Cook steps show the real Halwa.mp4 looping inside each step's seconds, muted, one visible video at a time. Confirmed in the browser pane after a hard reload.
- **Roles, in the browser:** a Learner's menu has only Play, Guess together, Cook, Cookbook and Family; opening Check recipe shows the locked page; the Keeper sees all seven doors.
- **Arcade, in the browser sandbox:** start screen, hold-to-pour (value rises and snaps to a whole step), lock-in, reveal (stamp, stars, points counting up, Dadi's line, confetti), a streak badge after consecutive good pours, the stir level, and the finish screen (54%, 10 stars, best streak, personal best). Sound was not audible to me and is not verified; only that nothing threw.
- **Front page:** the animated kadhai scene, the rotating phrase, the scrolling band and the try-one-pour taster (pour, lock, Andaaz result, "Another pour") worked with no sign-in. A taster uses a made-up amount and pays no XP, and says so.
- **The team's clip, run three times through the deployed path** (API Lambda invoked directly as the Keeper with a hand-made event, so API Gateway and the Cognito authorizer were not exercised; presign, upload to S3, EventBridge, Step Functions, Transcribe, Nova; each run SUCCEEDED in 39 to 54 s). Every run: the recipe is titled "Carrot Halwa" and published automatically, appears in `GET /quests` with its title and time, and `GET /quests/{id}/playback` returned a link that answered 206 to a ranged request. Eight steps, each with its own clip range.
- **What the real runs said about amounts (our own reading of the frames: ghee about 3 to 4 tbsp, carrots a big heap of several katori, sugar about half a cup, cardamom a pinch, dry fruit a handful).** Run 1: ghee 1 tbsp, carrots 1 katori, sugar 6 tbsp, dry fruit ½ katori, none of the ladders could hold the carrots' true amount. Run 3, after the ladle table and the wide katori scale (D-065): ghee 3 tbsp (right), cardamom a pinch (right), dry fruit ½ katori (reasonable), milk 1 katori (Dadi said it), but **carrots are still read as 1 katori** (the true amount is on the ladder, which now runs ½ to 8 katori, so Dadi can pick it, but the AI's own guess is wrong) and **sugar went from 5 tbsp in run 1 to 2 tbsp in run 3** (Nova's reading of the same footage changes from run to run; our reading is about 8). So the app now makes the right answer reachable and the guess better for scoops, but **Nova's volume reading of heaps and of sugar is not reliable, and Dadi's check is what makes an amount correct**.
- **The family history in that family is from our own testing** (every amount was sealed to the same rung while testing), so "this family's own measurements agree/differ" in those runs reflects test data, not a real kitchen.
- **Workflows:** both YAML files and the CloudFormation template parse; their `on:` triggers were read back. **They have never run on GitHub**; a first push will be their first run.
- **Estimated cost of today's runs:** three clips (about one minute of Transcribe each) and three Nova calls, roughly ten cents at list prices (not read from Cost Explorer).
- **Tests:** web 223 (type check clean), pipeline 212, Java 175 then 84 over DynamoDB Local, infra 26. All pass.

## Not verified (explicit)
Everything that needs an AWS account: the API Lambda actually running (cold start, memory, the 20 s limit), API Gateway and the JWT authorizer, Cognito hosted UI and token groups, S3 presigned PUT with SSE-KMS, EventBridge trigger, Step Functions execution (the `RecordFailure` intrinsic functions were checked only as a graph), Transcribe, Nova, Polly, Bedrock Guardrails, DynamoDB IAM and throttling, X-Ray, Budgets. AppSync Events and Cedar are not built. `cdk deploy` has never been run and Gate 0 has never been run.

## Rasoi Live, two-way (local only, not yet on AWS)
Checked on the local Java API with the stand-in sign-in, in the browser: Riya (learner) tapped "It is smoking" and asked "Is this the right colour?"; Dadi's screen showed the question under "Questions for you", Riya's card sorted to the top with her report and the suggested replies ringed. Dadi's answer was sent from the UI; the cook-side read-back of the answer, the Got-it tap and the sounds were covered by the Java tests (180 + 89 over DynamoDB Local) and the 218 web tests, not by two real people. Not deployed, so it has not run on AWS.

## Design merge (branch design/merge-dadi-kitchen, local only)
Type check clean, 223 web tests pass, production build succeeds. In the browser (judge sandbox) I looked at the front page and its pinned film, Quest Forge, Cook, Cookbook, Family, Add video and Check recipe as Dadi, and the start and first level of the Play game. Review, Arcade and Play files are byte-identical to `main`. Not checked: the live (signed-in) screens on this branch, phone widths below 640 px, the night theme on every page, and screen readers. Not deployed.

## Sandbox plays the test clip (local build)
In the judge sandbox, Cook step 1 loops the ghee being poured at 0:02 to 0:07 of `halwa.mp4` (59 s), muted with a sound toggle. The video element reported a 59.17 s duration and no error. The front page has no video. Step times were matched by hand, so they are close but were not produced by the pipeline. Not yet checked on the deployed site; the other steps, the Check recipe page and phone widths were not viewed.
On the deployed site (checked 2026-12-19): `/judge/#/cook` loads the sandbox and its video element reported 59.17 s with no error; the live front page has no video element and shows the link to `/judge/`; `/judge/demo/halwa.mp4` answers 206 (range requests work) and `/demo/halwa.mp4` is 404 on purpose. Signed-in screens on the live side were not re-tested.
