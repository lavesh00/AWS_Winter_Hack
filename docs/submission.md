# Submission checklist

Status is as of 2026-12-16. Nothing has been submitted, published or deployed. Items with an owner are for the team, not for the build session.
"Done" means done and checked here; "needs team" means a person with the right access or a decision.

## Rules that decide whether the entry counts
| Item | Status | Owner |
|---|---|---|
| Every teammate verified as a student on AWS Builder Center and registered separately | needs team | each member |
| Public GitHub repo with an honest README (status table, test commands) | README ready; repo not created or pushed | team |
| Commits re-authored under real names before pushing (current local commits use a placeholder identity) | needs team | whoever pushes |
| YouTube demo under 3:00 that **shows** AWS working, tested **signed out** | not recorded | team |
| Short write-up | draft in `docs/writeup.md`, numbers blank where unmeasured | team |
| Submit with margin before the deadline (confirm the deadline on the event page) | not done | team |

## Gate 0 (nothing below it should start until this is green)
- [ ] `python scripts/gate0.py` run by someone with AWS credentials; output pasted into `docs/verification-log.md`
- [ ] Home Region chosen and confirmed (Bedrock and Transcribe Hindi both available there)
- [ ] Decision: upgrade the shared account to the Paid plan for Transcribe, **or** use `TRANSCRIPTION_BACKEND=whisper`
- [ ] Confirm Lambda concurrency quota (decision D-008)
- [ ] Nova smoke test (only with `--i-approve-spend`) and Polly Hindi voice check
- [ ] After deploy: upload the demo clip to `demo/gajar-halwa.mp4` in the raw bucket; build the web app with ApiUrl, CognitoDomainUrl and the client id; sign in as a real Cognito user and walk one room end to end

## Things only the team can do
- [ ] Measure Dadi's real katori (fill with water, pour into a jug) and set it in Review > Kitchen measures. Until then litre figures for katori amounts use a 0.15 L default.
- [ ] Film two recipes with consent, hands only (gajar ka halwa plus one more). Replace the scripted sample (M11).
- [ ] Hand-label those clips with a Hindi speaker (`eval/README.md`), run `scripts/evaluate.py`, and paste the real numbers into the write-up. If fewer than 20 cues, say it is anecdote.
- [ ] Usability test with two people outside the team (5 minutes each); note what confused them.
- [ ] Approve spend and deploy: `cd infra; npm run synth`, then `cdk deploy -c alertEmail=<address>`. Add `-c enableAi=true` only when the team has approved Bedrock spend.
- [ ] Never: join AWS Organizations or Control Tower, activate advanced features, buy Marketplace items, domains, support plans or commitments.

## Honest-claims check before recording or writing
- [ ] Every AWS service named in voice-over or write-up appears on screen in the video
- [ ] Anything scripted is labelled "Curated sample"
- [ ] No accuracy number appears that did not come from a hand-labelled run (`claimable: true`)
- [ ] The Under the Hood drawer shows real values from a real run, or "none"
- [ ] No secrets in the repo (`.env*` is ignored; `.env.example` has placeholders only)
- [ ] Third-party notices current (`THIRD_PARTY_NOTICES.md`)

## What is built and checked locally (no AWS)
Sandbox app (consent-gated clip check, forge replay, evidence review, Thoda Sa? rounds, publish gate, cook-along, Dadi Approval, cookbook); the Java 21 API (153 tests, HTTP tests rerun over DynamoDB Local: 64, including 120 concurrent votes scored once) with Dadi Units calibration, Rasoi Live, Cook-Off, streaks, badges, festival packs and the digest; the web app's live mode against it, with hands-free voice commands; pipeline core (165 tests); web (152 tests); CDK stack synthesises (25 assertions). See `docs/verification-log.md`.

## What is not built
AppSync Events push, Cedar, scheduled streak nudges, Strands agent, Sonic, Rekognition, Marathi quests, the cross-family league. See `docs/decisions.md`.
Written but never run against AWS: the API Lambda, Cognito sign-in, Polly narration and the Guardrail check.

## Added for the one-video automatic path (2026-12-17)
- [ ] The video shows one upload and nothing else from Dadi, then the quest, the labelled AI estimates and the Arcade appearing on their own.
- [ ] Every amount on screen says "AI estimate" or "Dadi verified". No scripted hint is presented as Nova's reading.
- [ ] A second, different recipe has been run through the real pipeline (the app must not look gajar-halwa-only).
- [ ] The agreement rate quoted anywhere comes from Dadi's real taps on real estimates, with the number of amounts it is based on.
- [ ] Strands Agents is mentioned only if an agent was really run and shown (it is not built yet: D-060).
