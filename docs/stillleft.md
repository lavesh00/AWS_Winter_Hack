# Still left

Status as of 2026-12-18. This file says what is done and what is left, with nothing rounded up.
The detail and the exact commands are in `docs/verification-log.md`; the decisions are in `docs/decisions.md`.
Account IDs, invite codes, URLs and addresses are deliberately not written here.

**Rules that still apply:** never spend beyond the agreed cents, change the plan, publish private media or submit without the team's yes. No Organizations, Control Tower, Marketplace, domains, support plans or commitments. The only budget is the new-customer credits. Never claim a test ran if it did not.

---

## 1. Done

### On AWS (new account, Paid plan, `ap-southeast-2`)
- The `ThodaSa` stack is deployed and was updated in place three times. **On:** Transcribe (Hindi, custom vocabulary `thodasa-hi-v1`), Bedrock Nova (`global.amazon.nova-2-lite-v1:0`), Bedrock Guardrails (`thodasa-spoken-text`), Polly narration (Kajal), the SNS digest topic, Step Functions, EventBridge, Lambda (four Python, one Java), API Gateway with the Cognito authorizer, S3 with KMS, DynamoDB, SSM flags, Budgets.
- **Real run, final form:** the team's own 59 s clip goes through the real path in about 40 seconds and comes out as a published recipe of seven sentence steps, with one AI-estimated amount on each adding step and none on the stir (`verification-log.md`, 2026-12-18).
- Polly narration, the guardrail check and the digest publish were each called through the deployed API and returned success. Archived earlier: sign-in, CORS, the authorizer (401 with no token), the roles and people management (D-062).
- The hosted web app is on Vercel with the current build; Cognito's callback list includes it.

### In the code
- Only steps that add an ingredient have amounts, and every such step has exactly one (D-063), enforced in the pipeline, the Java API and the web app, with tests built from the real transcript and the real Nova reply.
- The guardrail screens the words the model writes and the lines read aloud (D-064).
- Tests: pipeline 212, web 223, Java 175 (then the HTTP tests again over DynamoDB Local: 84), infra 26. All pass.
- Real step videos, fitted amount ladders, role-based screens, a game-feel arcade, an animated front page and push-to-deploy workflows (D-065 to D-069) are in the code and checked locally. **They are deployed (stack and Vercel) and were checked on the real clip; see the verification log. Amounts are still the weak spot: Nova under-reads heaps and varies on sugar (section 5).

---

## 2. Left: needs people

| # | Item | Why it is blocked / what it needs |
|---|---|---|
| 1 | **Subscribe your own email to the digest topic and confirm it** | The stack deliberately subscribes nobody. Until someone confirms, no digest email is delivered and delivery is unproven. |
| 2 | **Dadi's checks** | Every amount is still an AI estimate. Open Review, tap Confirm (or correct one). Only that makes the agreement rate real. |
| 3 | **The old account's verification hold** | Only the account owner can answer AWS (case reference is in the owner's inbox). The new account is the one in use. |
| 4 | **Every teammate verified as a student and registered separately** | Only people can do this. |
| 5 | **Clean up test clips** | Three test uploads of the same clip, and two duplicate families from an early double-click, are in the live family list. Decide which to keep, then delete the rest from the app. |

## 3. Left: verification still to do on the live stack

- **Run the GitHub workflows once.** They have never executed. Add the secrets and variables in `docs/auto-deploy.md`, create the role from `infra/github-oidc.yml` (an IAM change for the team to approve), then push and watch the Actions tab.
- Play the arcade with sound on a real phone: the sounds are synthesised in the browser and were not heard by whoever built them.

- Sign in through the hosted site with this build and walk the whole flow in a browser: upload, Review, the arcade against the real quest, "Hear Dadi" with Polly playing, Cook-along, Dadi Approval.
- API Gateway and the authorizer with this build (the checks on 2026-12-18 called the Lambda directly).
- Delete and withdraw-consent on the server (S3 object removal and the 7-day expiry rule): never exercised on AWS.
- A **second, different recipe** (to show the product is not gajar-halwa-specific). Nova's output on it is unseen.

## 4. Left: code the docs list as not built

| Item | Notes |
|---|---|
| **Strands Agents orchestration** | D-060: not built. Must be really run and shown, or not mentioned. |
| AppSync Events for rooms | Rooms poll every 3 s today (the designed fallback). The `ENABLE_APPSYNC` flag is a placeholder. |
| Nova Sonic voice assistant | Not built. The `ENABLE_SONIC` flag is a placeholder. |
| Cedar / Verified Permissions | Role checks are enforced in code and audited today. |
| Scheduled streak nudges | Needs an index of all families and a scheduled Lambda. |
| Clips over 25 MB with Nova | Nova gets the clip inline, so longer clips fall back to the template and wait for review. |
| Cross-family winter league | Deliberately not built (D-043): showing children to other families needs a privacy decision. |

## 5. Left: quality issues seen on the real run

- **Nova's amounts for bulky food and sugar are unreliable.** On the real clip it reads the carrots as 1 katori (the footage shows a big heap) and sugar as 5, then 2 tbsp across runs. The scale now reaches the true amount and Dadi's check decides, but the AI guess is wrong. Ideas not tried: ask for a pan-fullness fraction and convert it in code; sample frames and ask a second time; show Dadi the estimate as a range.
- The live family's saved amounts come from test sealing, so its history is not realistic. Delete the test recipes and families, or start a fresh family, before recording the demo.

- Nova did not return a "turn off the gas" step or a separate stir for the carrots, so the recipe has one stir step. Dadi can add steps in Review.
- Sugar's estimate (4 tbsp) comes from a mis-heard number ("15 से ज्यादा") that the estimator snapped to a plausible amount. The estimator is honest about it ("medium"), but it is a guess.
- Transcribe stores nukta words in the vocabulary without the nukta; the effect on real speech is unmeasured.
- A level's quote can still include a word from the neighbouring sentence when Dadi speaks fast.
- The web build warns about a chunk over 500 kB (advisory only).

## 6. Left: evidence only people can make

- Film **a second consented, hands-only recipe** with Dadi's real voice.
- Hand-label clips with a Hindi speaker (`eval/README.md`), run `scripts/evaluate.py`, and put the real numbers in the write-up. Under 20 labelled cues means "anecdote". **No accuracy number may be claimed today.**
- Write down what Dadi actually used for each vague amount and compare it with the AI estimate: that is the real accuracy of the estimates (D-048).
- Measure Dadi's real katori and set it in Review > Kitchen measures. Until then the litre figure uses a 0.15 L default.
- Usability test with two outsiders, 5 minutes each; note what confused them and fix the top two.

## 7. Left: submission

- Record the demo video, **under 3:00, showing AWS working**, tested signed out. Script and timings in `docs/demo.md`. Every AWS service named must be on screen; anything scripted is labelled "Curated sample"; no number that did not come from a labelled run.
- Fill the blanks in `docs/writeup.md` (measured results, actual spend, footage and consent). Delete a claim rather than guess it.
- Tick `docs/submission.md`; check `THIRD_PARTY_NOTICES.md`.
- Honest-claims check: every AWS service named appears on screen; nothing scripted is presented as Nova's reading; Strands is mentioned only if really run.
- Submit with margin before the deadline (confirm it on the event page).
- After judging: `cdk destroy` (buckets auto-delete). The vocabulary, the guardrail and the two budgets are not in the stack and are not removed by it.

## 8. Costs and cleanup to remember

- Billing now: the KMS key (about $1 a month) plus pay-per-use, covered by the credits while they last. Today's tests cost about ten cents at list prices (not read from the bill).
- Raw uploads expire after 7 days (the `demo/` prefix is kept). Polly audio under `narration/` is cached in the processed bucket.
- The CDK bootstrap stack (`CDKToolkit`, which includes an administrator execution role) is outside this repo; remove it when the account is no longer needed.
- Bedrock is on in the hosted demo (`-c enableAi=true`). Turn it off by redeploying without that flag.
