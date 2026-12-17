# Still left

Status as of 2026-12-17, evening. This file says what has been done and what is left, with nothing rounded up.
The detail and the exact commands are in `docs/verification-log.md`; the plan is `docs/ULTIMATE_PROMPT.md`; the decisions are `docs/decisions.md`.
Account IDs, URLs and addresses are deliberately not written here.

**Rules that still apply:** never spend, change the plan, publish private media, push or submit without the team lead's yes. No Organizations, Control Tower, Marketplace, domains, support plans or commitments. The only budget is the new-customer credits. No secrets in the repo.

---

## 1. Done

### Local toolchain and tests (all offline)
- JDK 21 (Temurin 21.0.13) and Maven 3.9.16 installed, on PATH, Maven's cache on D:.
- Java API: `mvn -B test` 165 tests pass, then the HTTP tests over DynamoDB Local (75, up from 74) pass. Jar builds.
- Web: `tsc -b` clean, 178 tests pass, production build works.
- Infra: 25 CDK assertions pass, `npm run synth` works, no NAT/EC2/SageMaker/OpenSearch/RDS/ECS/load balancer/CloudFront in the template.
- Pipeline: 178 tests pass in the repo (189 locally with the uncommitted Whisper work).

### AWS account and Gate 0 (read-only parts and the approved paid parts)
- Signed in with `aws login`; Gate 0 run. Passing: identity, Region (`ap-southeast-2`), Transcribe reachable, Polly Hindi voices listed and **one real Polly synthesis** (Kajal, neural, hi-IN).
- The account was on the Free plan; **upgraded to Paid** with the team lead's explicit yes. Credits intact ($100, expire 2027-06-15).
- **Budget alerts created:** `thodasa-gross-usage-5usd` ($5, credits excluded) and `thodasa-real-money-1c` ($0.01, credits included; if it fires a card is being charged, stop). Alert delivery to the inbox is unproven (no test alert sent).
- Transcribe custom vocabulary `thodasa-hi-v1` created and READY (43 phrases; Transcribe rejected the nukta spellings, so the script falls back without them).

### Deployed and exercised on AWS
- CDK bootstrap, then the `ThodaSa` stack deployed to `ap-southeast-2` (58 resources; AI, narration and digest off; no `alertEmail`).
- Authorizer works: no token and the dev stand-in token both get 401.
- **First real run:** a consented 59 s clip uploaded to the raw bucket started QuestForge by itself (S3 -> EventBridge -> Step Functions). It took the real happy path (Validate, CostGuard, StartTranscribe, polling, ParseTranscript, ForgeQuest, Persist). Transcribe returned Hindi (65 words, mean confidence 0.84, no warnings, about $0.006); the lexicon found 9 vague-phrase cues; a quest was saved (`needs_review`, template visuals, 5 AI-estimate amounts).
- Web app connected to the live API (`apps/web/.env.local`, git-ignored). Cognito sign-in worked.

### Bugs found by running it for real, and fixed (pushed)
- **CORS preflight:** every browser call failed after sign-in; fixed in the stack (open `OPTIONS` route only) and in the Java API (204 for `OPTIONS`), with tests.
- **Missing `infra/cdk.json`:** the documented `npx cdk deploy` could not work. Added.
- **Transcribe vocabulary never created:** every upload would have failed. Script added.
- **`gate0.py`:** Polly Hindi check passed on an empty list, and the Nova fallback id was not callable in this Region. Fixed.
- `uploads/` ignored so a private clip cannot be committed.

### In git
- Five themed commits, no co-author lines, **pushed** to `origin/main`.
- Not committed (kept local on purpose): the dormant Whisper fallback (`whisper_backend.py`, `test_whisper.py`, edits to `handlers.py` and `cost_guard.py`). Transcribe is required by the challenge, so Whisper is off and not wired in.

---

## 2. Left: needs a decision or action from the team lead

| # | Item | Why it is blocked / what it needs |
|---|---|---|
| 1 | **Bedrock / Nova is blocked** | **Diagnosed 2026-12-17: an account-level restriction** (Nova quotas read 0, authorization NOT_AUTHORIZED; AWS says only AWS can lift it). Ask AWS through a free Account and billing case or aws-verification@amazon.com. Every call fails: first "account is currently being verified", then `ValidationException: Operation not allowed` on all three model ids. Cause unknown. Check Billing for a pending payment verification; if still blocked well past 2 hours after the Paid upgrade, the account owner emails aws-verification@amazon.com. Then re-run the one-word call (a fraction of a cent). **Until this works: no Nova read of the video, quests stay `needs_review` with template visuals, amount estimates are mostly low confidence, nothing auto-publishes, and a Strands agent cannot be built.** |
| 2 | **Sign in and create a family in the live app** | In progress: the app now reaches the API and shows "Which family?". Create a family, note the invite code. |
| 3 | **Upload through the app** | Add clip (four consent boxes) with the real clip; about $0.006 again. The earlier test run used a family id `team1` that no real family has, so that quest is not visible in the UI. |
| 4 | **Make one person the Keeper** | Role change as admin through the API, then sign out and in. Needed for Review, seal, verify, publish. |
| 5 | **Push identity** | Commits are authored as `LuckyAnsari22` with a personal Gmail, now public on GitHub. The docs say to use real names. History cannot be rewritten once published, so this only affects future commits. |
| 6 | **Every teammate verified as a student and registered separately** | Only people can do this. |
| 7 | **Use a limited IAM identity, not the root user** | All AWS work so far used the account root user. Create a least-privilege identity before more deploys. |
| 8 | **Decide on `alertEmail` vs the existing budgets** | The two budgets already exist under the stack's names, so `cdk deploy -c alertEmail=...` would fail. Deploy without it, or delete those two first. |

## 3. Left: verification on the live stack (free after deploy, needs 2-4 above)

- Walk every flow in the live app and write what actually happened, dated, into the verification log: Forge and Under the hood reading a real run (real execution ARN, status, timings, or "none"), Review (read evidence, Confirm every AI estimate, correct one on purpose), publish, Arcade (target shown as "AI estimate" until verified), Thoda Sa? rounds on two phones, cook-along with timers, Dadi Approval photo, cookbook card, Dadi Units calibration, Rasoi Live, Cook-Off, streak and badges, digest.
- Narration on AWS: Polly through the API (`-c enableNarration=true`), with the browser voice as fallback. Polly itself works; the API path is untested.
- The API on the real Lambda: cold start, memory, the 20 s limit.
- Upload through the API's own presigned-URL flow with real S3 (SSE-KMS).
- Withdraw consent and delete on the server (S3 object deletion and the 7-day expiry rule) have never been exercised on AWS.
- Real Cognito group claims after a role change.
- Re-check Gate 0's remaining items: Lambda concurrency quota (D-008), the Region against Settings > Project > Overview.

## 4. Left: code the docs list as not built

| Item | Notes |
|---|---|
| **Strands Agents orchestration** | A required challenge tag (like Transcribe). D-060: not built. Needs Bedrock (item 1) and spend approval. Must be really run and shown, or not mentioned. |
| ~~Family history into the state machine (D-059)~~ **Code done 2026-12-17** | The forge Lambda now reads the family's verified amounts and katori size (`history.py`); infra and pipeline tests pass. Still to do: deploy it and confirm on AWS that the DynamoDB read works and the IAM grant is enough. |
| AppSync Events for rooms | Rooms poll every 3 s today (the designed fallback). |
| Cedar / Verified Permissions | Role checks are enforced in code and audited today. |
| Scheduled streak nudges | Needs an index of all families (none exists) and a scheduled Lambda. |
| Clips over 25 MB with Nova | Nova gets the clip inline, so longer clips fall back to the template and wait for review. |
| Optional: Sonic "Ask Dadi-bot", Rekognition, Marathi quests | Need Bedrock/footage. Delete anything not demonstrated. |
| Cross-family winter league | Deliberately not built (D-043): showing children to other families needs a privacy decision. |

## 5. Left: quality issues seen on the real run (not fixed)

- ~~Quest levels follow Transcribe's segment breaks~~ **Fixed in code 2026-12-17 for the template path (D-061)**; not re-checked on the real transcript, and the Nova path takes its steps from the model, not from segments.
- Four of five amount estimates were low-confidence defaults (expected with Nova blocked). The agreement rate means nothing until Dadi verifies real estimates.
- Transcribe stores nukta words in the vocabulary without the nukta; the effect on real speech is unmeasured.
- The Web build warns about a chunk over 500 kB (advisory only).

## 6. Left: evidence only people can make

- Film **two different consented, hands-only recipes** (gajar halwa plus one with spices and a liquid) with Dadi's real voice, so the app is shown not to be recipe-specific. The sample quest is still scripted and labelled "Curated sample".
- Hand-label them with a Hindi speaker (`eval/README.md`), run `scripts/evaluate.py`, and put the real numbers in the write-up. Under 20 labelled cues means "anecdote". **No accuracy number may be claimed today.**
- Write down what Dadi actually used for each vague amount and compare it with the AI estimate: that is the real accuracy of the estimates (D-048).
- Measure Dadi's real katori (fill with water, pour into a jug) and set it in Review > Kitchen measures. Until then the litre figure uses a 0.15 L default.
- Usability test with two outsiders, 5 minutes each; note what confused them and fix the top two.

## 7. Left: submission

- Record the demo video, **under 3:00, showing AWS working**, tested signed out. Script and timings in `docs/demo.md`. Every AWS service named must be on screen; anything scripted is labelled "Curated sample"; no number that did not come from a labelled run.
- Fill the blanks in `docs/writeup.md` (measured results, whether it was deployed and when, actual spend, footage and consent). Delete a claim rather than guess it.
- Tick `docs/submission.md`; update `docs/demo.md` if it still describes the old guess-and-seal flow; check `THIRD_PARTY_NOTICES.md`.
- Check the honest-claims list: every AWS service named appears on screen; nothing scripted is presented as Nova's reading; Strands is mentioned only if really run.
- Public GitHub repo with the honest README (it exists; keep the status table current), commits under real names.
- Submit with margin before the deadline (confirm it on the event page).
- After judging: `cdk destroy` (buckets auto-delete). Note that the vocabulary and the two budgets are not in the stack and are not removed by it.

## 8. Costs and cleanup to remember

- Deployed and billing now: the KMS key (about $1 a month) plus pay-per-use, covered by the credits while they last. Spending past $100 or after 2027-06-15 is charged to the card on file.
- Raw uploads expire after 7 days (the `demo/` prefix is kept).
- `D:\dev-tools` (JDK, Maven, caches) and the CDK bootstrap stack (`CDKToolkit`, which includes an AdministratorAccess execution role) are outside this repo; remove the bootstrap stack when the account is no longer needed.
- Bedrock stays off by default (`AI_ENABLED=false`); turning it on (`-c enableAi=true`) is a team decision.
