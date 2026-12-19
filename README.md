# Thoda Sa: Dadi's Winter Kitchen Quest

## For judges: try it in two minutes

**Live app (real AWS):** https://thodasa-web.vercel.app  |  **No sign-up sandbox (nothing runs on AWS):** https://thodasa-web.vercel.app/judge/

Sign in on the live app with any of these demo accounts (all three share one password, `1234567890`). They belong to one family, "Judge Demo":

| Role | Email | What it can do |
|---|---|---|
| Family admin | josuel.caster@mallmy.store | Everything an admin can: family, people, clips |
| Dadi (Keeper) | zlaty.azelyn@mallmy.store | Adds videos, checks the estimates, answers cooks' questions |
| Riya (Learner) | elizar.yariel@mallmy.store | Cooks along, plays the game, asks Dadi |

1. Sign in as **Dadi**, open **Add video**, press **Run the demo video**. The real pipeline (Transcribe, Bedrock Nova, Step Functions) runs on the team's own test clip and finishes in about a minute. Or upload your own hands-only MP4 (up to 3 minutes).
2. Open **Check recipe** to tap yes or no on each "thoda sa" estimate, then **Cook** and **Play**.
3. In another window sign in as **Riya** to cook along and use **Live Rasoi**.

These are throwaway demo accounts for this entry. The demo run is limited to 3 per family per day because each run costs a few cents. Footage is deleted after 7 days.

---

> Dadi says *thoda sa*. Can you learn what she means?

**Thoda Sa turns one video of a grandmother cooking into a recipe a first-timer can follow, and then into a game where you learn her amounts by pouring them.**
Dadi uploads a single clip and nothing else. The app listens to her words, watches her hands, lines the two up, estimates every "thoda sa" (labelled *AI estimate* until she says otherwise), writes the recipe, and builds the **Rasoi Arcade**, a pouring game that plays the same recipe with the right amounts.
Dadi only checks: one tap per amount, or one tap for all of them.

Built for the WeMakeDevs x AWS Builder Center Winter Hacks, challenge **Andaaz Se**. It is not a gajar halwa app: the amount ladders are chosen by ingredient, so any recipe works.

**The rule we built everything around: the AI estimates, Dadi verifies, code enforces.**

---

## The problem

> *Record your dadi making gajar ka halwa and turn her running commentary into a recipe a first-timer can follow. Keep the cues that matter, like how the carrots should look before the milk goes in. The hard part: lining up what she says with what she does, especially when "thoda sa" comes with a gesture the microphone can't capture.*

Every family has a dish nobody can write down. Ask Dadi for the recipe and you get a stream of Hindi and gestures:

- "Thoda sa ghee daalo." A little ghee. How little?
- "Itna sa doodh." *This much* milk, said while her fingers show a gap that no microphone will ever hear.
- "Jab tak rang na badle." Until the colour changes. Which colour? How dark?

A transcript alone loses the gesture. A video alone loses the words. The recipe lives in the space between them, and the person who knows it best is the one who will never sit down and fill in a form.

So we made the cooking itself the input. Dadi records, uploads, and is done. Everything else is the app's job. Her only role afterwards is the one nobody else can do: telling us whether we got it right.

## What Thoda Sa is

Three things in one product, each built on the one before.

**1. A recipe that keeps the cues that matter.** From one clip we produce numbered steps with the things Dadi actually watches for: how the carrots should look before the milk goes in, how the halwa should leave the sides of the pan. Every vague phrase keeps its original Hindi words next to the estimate.

**2. An estimate you can trust, because it shows its reasons.** Each "thoda sa" gets a number in ml or litres, and the app says where the number came from, in this order of trust:

1. what Dadi said out loud ("do chammach", "aadha katori"),
2. what her hands showed on camera,
3. what this family confirmed in earlier recipes,
4. a sensible default for that ingredient.

Until Dadi taps, every amount is labelled **AI estimate**.

**3. The Rasoi Arcade.** The same recipe becomes a game. You hold to pour, and your amount is compared with the true one, which the server holds and never sends to your phone:

| How close | Band | Points |
|---|---|---|
| within 10% | Perfect | 100 |
| within 25% | Shabaash | 80 |
| within 50% | Close | 50 |
| within 100% | Andaaz | 20 |
| further off | Far | 0 |

XP is paid once per quest per player. Stirring steps are never scored. Family members guess blind, Dadi reveals, and over time the family learns what "thoda sa" means in *her* kitchen.

It is built to feel like a game: Dadi reacts to every pour (and says so in Hindi and English), hold-to-pour speeds up the longer you hold, a drum roll precedes each reveal, you earn stars and a streak, and a finish screen keeps your personal best. Every step also shows **Dadi's own video** looping just the seconds that step was filmed, so you can watch her hands before you guess. Sounds are synthesised in the browser (no audio files) and can be muted.

**Who sees what.** Each person only sees the screens their role can use: a Learner plays, guesses, cooks and reads the cookbook; the Keeper (Dadi) also checks the recipe; the Admin also adds videos and runs the family. The server enforces every one of these rules; the menu simply stops offering doors that would be locked. Recipes are named by dish and date ("Gajar ka Halwa, 18 Dec, 7:41 pm"), newest first.

## How it works

### The AWS architecture at a glance

![Thoda Sa AWS architecture: people, front door, serverless runtime, AI and voice, data and trust, cost and alerts](docs/architecture.svg)

The numbered steps: (1) the browser uploads Dadi's clip straight to a private, encrypted S3 bucket with a presigned link; (2) the S3 "object created" event starts the QuestForge workflow through EventBridge; (3) the workflow calls Transcribe, Bedrock Nova, Guardrails and, on demand, Polly; (4) the quest is saved to DynamoDB, Dadi verifies each amount, and the code enforces the rest. A PNG copy is at [`docs/architecture.png`](docs/architecture.png). The detailed diagram follows.

```mermaid
flowchart TB
  Web["Family web app<br/>React, on phone or laptop"]

  subgraph Front["Front door"]
    direction LR
    Cognito["Amazon Cognito<br/>hosted sign-in, 4 groups"]
    APIGW["Amazon API Gateway<br/>HTTP API, JWT, throttled"]
    ApiFn["AWS Lambda, Java 21<br/>rules, routes, scoring"]
    APIGW --> ApiFn
  end

  subgraph Forge["QuestForge pipeline"]
    direction LR
    EB["Amazon EventBridge<br/>Object Created under uploads/"]
    SFN["AWS Step Functions<br/>QuestForge"]
    Py["AWS Lambda, Python 3.12<br/>validate, cost guard,<br/>parse, forge quest"]
    TR["Amazon Transcribe<br/>Hindi, custom vocabulary"]
    Nova["Amazon Bedrock<br/>Nova reads the video"]
    EB --> SFN
    SFN --> Py
    SFN --> TR
    Py --> Nova
  end

  subgraph Data["Data"]
    direction LR
    Raw[("Amazon S3<br/>raw video, 7-day expiry")]
    Proc[("Amazon S3<br/>processed media")]
    DDB[("Amazon DynamoDB<br/>single table")]
  end

  subgraph Care["Keys, settings and watchfulness"]
    direction LR
    KMS["AWS KMS<br/>customer key"]
    SSM["SSM Parameter Store<br/>flags and spend caps"]
    IAM["AWS IAM<br/>least-privilege roles"]
    CW["CloudWatch Logs<br/>and AWS X-Ray"]
    Budgets["AWS Budgets<br/>spend alerts"]
  end

  subgraph Extras["Optional, off by default"]
    direction LR
    Polly["Amazon Polly<br/>Kajal, hi-IN"]
    Guard["Bedrock Guardrails"]
    SNS["Amazon SNS<br/>family digest"]
  end

  Web -- "sign in" --> Cognito
  Web -- "API calls" --> APIGW
  ApiFn <--> DDB
  ApiFn -- "presigned upload slot" --> Web
  Web -- "upload one video" --> Raw
  Raw -- "event" --> EB
  Py --> Proc
  SFN -- "quest saved" --> DDB
  ApiFn -.-> Polly
  ApiFn -.-> Guard
  ApiFn -.-> SNS
  KMS -.-> Raw
  KMS -.-> DDB
  SSM -.-> Py
  CW -.-> SFN
  IAM -.-> Forge
```

*Solid lines carry data. Dashed lines are keys, settings, optional features and watchfulness.*

### From one video to a quest

```mermaid
sequenceDiagram
  autonumber
  actor Dadi
  participant Web as Web app
  participant API as API Lambda (Java)
  participant S3 as S3 raw bucket
  participant SF as Step Functions
  participant TR as Transcribe
  participant NV as Bedrock Nova
  participant DB as DynamoDB

  Dadi->>Web: records a clip and gives consent
  Web->>API: ask for an upload slot
  API-->>Web: presigned PUT (KMS, 7-day expiry)
  Web->>S3: upload the video
  S3-->>SF: Object Created, via EventBridge
  SF->>SF: validate the file, check spend caps
  SF->>TR: transcribe Hindi with the custom vocabulary
  TR-->>SF: words with times and confidence
  SF->>SF: lexicon finds the thoda-sa phrases
  SF->>NV: look at the hands, how much goes in
  NV-->>SF: amount hints and what to look for
  SF->>SF: align words with gestures, estimate amounts
  SF->>DB: save the quest with every estimate and its reasons
  Dadi->>Web: opens the quest
  Web->>API: Rasoi Arcade, verify with one tap
  API->>DB: her answer replaces the AI estimate
```

### Inside the state machine

QuestForge is an AWS Step Functions Standard workflow. Every failure ends in a recorded reason, so a bad upload never disappears silently.

```mermaid
flowchart TD
  Start(["Video lands in S3"]) --> Validate["Validate<br/>real MP4, duration"]
  Validate --> Guard["CostGuard<br/>caps, cache, kill switch"]
  Guard --> Route{"Route"}
  Route -- "transcribe" --> StartT["Start Transcribe job"]
  Route -- "cached transcript" --> Forge
  Route -- "rejected or manual" --> Failed
  StartT --> Wait["Wait"]
  Wait --> Poll["Get job status"]
  Poll --> Check{"Done?"}
  Check -- "still running" --> Wait
  Check -- "completed" --> Parse["Parse transcript<br/>find vague phrases"]
  Check -- "failed or timed out" --> Failed
  Parse --> Forge["Forge quest<br/>Nova, aligner, estimator,<br/>family history"]
  Forge --> Persist["Persist to DynamoDB"]
  Persist --> Done(["Quest ready"])
  Failed["Record the reason"] --> Done
```

### How an amount is chosen

```mermaid
flowchart LR
  Said["Dadi said a number<br/>do chammach, aadha katori"] --> Pick
  Saw["Nova saw the pour<br/>on camera"] --> Pick
  Family["This family confirmed<br/>it before"] --> Pick
  Default["Default for<br/>the ingredient"] --> Pick
  Pick{"Highest trust wins<br/>spoken, seen, history, default"} --> Est["Amount in ml or litres<br/>with its reasons<br/>labelled AI estimate"]
  Est --> Tap{"Dadi taps"}
  Tap -- "confirm" --> Truth["Verified amount<br/>the game scores against"]
  Tap -- "correct" --> Truth
```

## Where the AI stops and the code starts

A model can be wrong in ways that are charming in a recipe and dangerous in a rulebook. So the line is firm:

| The AI may | Code alone decides |
|---|---|
| Estimate an amount, and label it "AI estimate" | Scores and XP |
| Describe what the hands do and what to look for | Who may publish, verify or play |
| | Timers, cook times and doneness |
| | Food safety and allergens |
| | Consent, deletion and the 7-day expiry |

If the video cannot be analysed, the quest is not published automatically. It waits for Dadi's review instead, and the screen says so. Amounts only ever become "verified" through her tap, and the **agreement rate** (confirmed amounts divided by verified amounts) tells us honestly how often the AI was right.

## Every AWS service we use

| Layer | Service | What it does for Thoda Sa |
|---|---|---|
| Speech | **Amazon Transcribe** | Hindi (`hi-IN`) transcription with word timings and a custom vocabulary of kitchen words (`thodasa-hi-v1`) |
| Vision and language | **Amazon Bedrock** (Amazon Nova) | Reads the video the microphone can't hear: how much goes in, what the carrots look like. Called through the Converse API with a cross-Region inference profile, and only from the forge Lambda |
| Safety | **Amazon Bedrock Guardrails** | Screens the words the model writes (every step and cue from Nova) and every line read aloud, before the family sees or hears them. Fails closed: if the check cannot run, the text is not used |
| Voice | **Amazon Polly** | Dadi's step read aloud in Hindi (neural voice Kajal), cached in S3 and capped per family per day; the browser's own voice is the fallback and the screen says which one spoke |
| Orchestration | **AWS Step Functions** (Standard) | The QuestForge workflow, with retries, a poll loop and recorded failures |
| Trigger | **Amazon EventBridge** | One rule: an object created under `uploads/` starts QuestForge |
| Compute | **AWS Lambda** | Four Python 3.12 functions for the pipeline and one Java 21 function for the API |
| API | **Amazon API Gateway** (HTTP API) | Routes with a Cognito JWT authorizer, throttled to 20 requests a second, plus an open CORS preflight route |
| Identity | **Amazon Cognito** | Sign-up and sign-in through the hosted UI with PKCE; four groups: Keeper, Learner, Family admin, Judge demo |
| Storage | **Amazon S3** | A private raw-video bucket (KMS, SSL only, 7-day lifecycle) and a separate processed-media bucket |
| Database | **Amazon DynamoDB** | One table with a global index for the family leaderboard, point-in-time recovery and TTL |
| Encryption | **AWS KMS** | A customer-managed key with rotation for raw video |
| Settings | **AWS Systems Manager Parameter Store** | Feature flags and spend caps under `/thodasa/*`, including the kill switch |
| Identity and access | **AWS IAM** | Least-privilege roles for each function, and a managed policy that denies costly APIs on the workflow |
| Observability | **Amazon CloudWatch Logs** and **AWS X-Ray** | API logs (7-day retention) and tracing on the state machine |
| Spend control | **AWS Budgets** | A gross-usage tripwire and a real-money alert, emailed to the team |
| Messaging | **Amazon SNS** | The weekly family digest goes to one topic; people subscribe their own email, and nobody is subscribed for them |
| Deployment | **AWS CDK** and **AWS CloudFormation** | The whole stack in TypeScript, deployed from one command |

Optional features (Polly, Guardrails, SNS, Bedrock) are switched off by default and turned on with a CDK flag, because each one can cost money.

## Design choices we are proud of

- **The recipe is the product, the game is the proof.** Playing the recipe with the right amounts is how a first-timer learns what Dadi meant.
- **Raw video is the most private thing we touch.** It goes to a private, KMS-encrypted bucket, expires in 7 days, can be deleted or withdrawn at any time, and footage is hands-only and consented. There is no public leaderboard of minors.
- **Spend is a design constraint.** Caps live in Parameter Store, `CostGuard` runs before every job, the workflow role is denied expensive APIs, and budget alerts email the team. We run on new-customer credits only.
- **One trigger path.** S3 to EventBridge to Step Functions. Nothing else can start the pipeline, so there is one place to look when something goes wrong.
- **The amount scale fits the amount.** The choices Dadi sees for a "thoda sa" are built around the estimate (five round numbers that contain it, in teaspoons, tablespoons or katoris as the size demands), so a heap of carrots is never offered as "½ katori". The video model is told to count the pours and say how it got the number; that reasoning is shown under "Why this amount?".
- **The server keeps the answer.** In the arcade the true amount never reaches the browser. It is compared on the server, so a clever player cannot read it from the network tab.
- **Every stand-in says so.** The sample recipe in the sandbox is scripted and labelled *Curated sample*. Nothing pretends to be footage.

## What we learned on AWS

- **A fresh account has real friction.** Transcribe needs the Paid plan, and Bedrock can refuse calls until AWS has verified the account. `scripts/gate0.py` checks these up front so the next team finds out in a minute, not an afternoon.
- **Region matters.** We deploy to `ap-southeast-2` and use cross-Region inference profiles for Nova, because the model ID alone is not enough; IAM has to allow the profile as well.
- **Browsers need a preflight.** An S3 presigned upload and an authorised API both need CORS to line up. One open `OPTIONS` route fixed what looked like an auth bug.
- **Step Functions earns its keep.** A Transcribe job takes seconds to minutes. A poll loop with a timeout keeps the Lambdas short and cheap, and every failure state records why.
- **A video model answers with one word unless you stop it.** Nova first named steps "add" and "stir". The prompt now demands one full instruction per step and one step per ingredient, and the builder turns any bare verb into a sentence anyway ("Add the carrots"), so a lazy answer never reaches the family (decision D-063).
- **Guardrails do not read video.** We first attached the guardrail to the video call, which would have been a claim with no effect. It now screens the words Nova writes, and the lines Polly reads aloud (decision D-064).
- **Only steps that add something have an amount.** An early real run gave "thoda sa" amounts to stirring and chopping. Now stirring, waiting, preparing and serving never get one, and every adding step gets exactly one, from what Dadi said, what her hands showed, or a default.
- **Small transcripts split mid-sentence.** Transcribe sometimes breaks "thoda sa ghee daalo" across segments. We merge unfinished fragments before looking for phrases (decision D-061).

## Try it in five seconds (no sign-up, no AWS)

```powershell
cd apps/web
npm install
npm run dev          # http://localhost:5173
```

1. Pick **Playing as: Dadi (Keeper)** in the header, open **Thoda Sa?**, and open round 1.
2. Switch to **Riya** and lock in a guess. Switch to **Kabir** and lock another.
3. Switch back to Dadi, choose the true amount, seal it and reveal it.
4. Repeat for the other rounds, then **Review** and publish as Dadi, then **Cook** as Riya.
5. After the last step, send a photo as Riya (**Dadi Approval**), then switch to Dadi and give stars.
6. **Add clip** shows the consent gate and the delete and withdraw flow.

The sandbox runs in your browser with a scripted sample recipe, so you can see every screen without an account. Open a second tab as a different person and the state syncs between them.

## Run the real API on your laptop

You need JDK 21 and Maven. The local server seeds a family called `demo` (dadi is the Keeper, riya and kabir are Learners) and the sample quest. It trusts a `Bearer dev:<sub>:<GROUP>` header **only on your machine**; the deployed API accepts nothing but a Cognito JWT.

```powershell
cd services/api
mvn -B package -DskipTests
java -cp target/thodasa-api.jar thodasa.api.local.LocalServer     # http://localhost:8787
```

```powershell
node scripts/dev-live.mjs                                          # web in live mode on http://localhost:5174
```

## Deploy it on your own AWS account

You need Node 20+, JDK 21, Maven, Python 3.12+ and the AWS CLI signed in to an account on the **Paid plan** (Transcribe requires it).

```powershell
python scripts/gate0.py                      # checks the account, Region and model access
```

```powershell
cd services/api; mvn -B package -DskipTests; cd ../../infra
```

```powershell
npm ci
npx cdk bootstrap aws://<ACCOUNT-ID>/ap-southeast-2
npx cdk deploy ThodaSa --require-approval never -c alertEmail=you@example.com
```

```powershell
cd ..; pip install boto3 awscrt; python scripts/create_vocabulary.py --region ap-southeast-2
```

Switch on the paid features only when you mean to (the hosted demo runs with all of them on):

| Flag | What it turns on |
|---|---|
| `-c enableAi=true` | Bedrock Nova reads the video |
| `-c enableNarration=true` | Polly speaks the steps |
| `-c guardrailId=<id>` | Bedrock Guardrails screen generated text (create one in the console or with the SDK; the id is not a secret) |
| `-c enableDigest=true` | SNS family digest topic (subscribe your own email to it) |
| `-c webUrl=https://your-site` | Allowed sign-in redirect for your hosted web app |

Then build the web app with the stack outputs: `VITE_API_URL` (ApiUrl), `VITE_COGNITO_DOMAIN` (CognitoDomainUrl) and `VITE_COGNITO_CLIENT_ID` (UserPoolClientId).

### Push to `main`, and it deploys

`.github/workflows/ci.yml` runs all four test suites on every branch and pull request. `.github/workflows/deploy.yml` runs them again on every push to `main` and, only if they pass, runs `cdk deploy` and publishes the website to Vercel. It uses no stored AWS key (GitHub's short-lived token is exchanged for a role, template in `infra/github-oidc.yml`), and a deploy step that is not set up says so and does nothing. Setup is ten minutes: [`docs/auto-deploy.md`](docs/auto-deploy.md).

## Tests

```powershell
cd services/pipeline; python -m pytest          # 212 tests
cd apps/web;          npm test                  # 223 tests
cd apps/web;          npx tsc -b                # type check
cd infra;             npm test                  # 26 CDK assertions
cd services/api;      mvn -B test               # 175 tests, then the HTTP tests again over DynamoDB Local (84)
python scripts/seed_demo_quests.py              # rebuild the sample quest from the pipeline code
```

## Repo map

| Path | What |
|---|---|
| `apps/web` | React 19, TypeScript, Vite, Tailwind, Framer Motion. `src/engine` is the rules engine |
| `services/pipeline` | Python: Andaaz lexicon, Transcribe parser, Nova adapter, aligner, amount estimator, family history, quest builder, CostGuard, MP4 reader, Lambda handlers |
| `services/api` | Java 21 (Maven): rules, routes, DynamoDB store, S3, Cognito, Polly and Bedrock adapters, one Lambda handler, a local dev server |
| `.github/workflows` | `ci.yml` (tests on every push and PR) and `deploy.yml` (tested, then deployed, on push to `main`) |
| `infra` | CDK (TypeScript): buckets, table, Cognito, API, pipeline Lambdas, Step Functions (`asl/questforge.asl.json`), EventBridge, Budgets, SSM flags |
| `contracts` | `quest.schema.json`, `engine-vectors.json` (shared by TypeScript and Java), `openapi.yaml` (64 routes) |
| `fixtures/synthetic` | The scripted sample recipe |
| `scripts` | `gate0.py`, `create_vocabulary.py`, `seed_demo_quests.py`, `evaluate.py`, `dev-live.mjs` |
| `eval` | How to hand-label a clip and score the detector |
| `docs` | `phrases.md`, `decisions.md`, `verification-log.md`, `ai-usage.md`, `privacy-and-cost.md`, `architecture.mmd`, `demo.md`, `writeup.md`, `submission.md` |

## Honest notes

- Everything that runs in the browser sandbox is a scripted stand-in and is labelled as one.
- Amounts are only as good as Dadi's verification. We measure a family's drift from her answer, not the truth.
- The vague-phrase detector knows 19 phrase types and flags phrases outside that list for Dadi to decide on before anything is published.
- A model that sees about one frame a second can miss a fast pinch. That is why Dadi confirms each step.
- Every claim about what ran on AWS, with dates and numbers, is in `docs/verification-log.md`.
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

## Docs worth reading

- `docs/decisions.md`: every design decision with its reason (D-001 onwards)
- `docs/verification-log.md`: what we actually ran, and what it showed
- `docs/privacy-and-cost.md`: consent, deletion, caps and budgets
- `docs/ai-usage.md`: where AI is used, where it is not, and why
- `docs/phrases.md`: every Hindi and Hinglish phrase the app understands

---

*Most days the recipe is just a recipe. The day a first-timer pours exactly as much as Dadi would have, you will know what "thoda sa" meant.*
