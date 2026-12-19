# Thoda Sa: Dadi's Winter Kitchen Quest

*Draft for the team. Lines in [brackets] are blanks that need a real result or a decision. Delete a claim rather than guess it.*

**Challenge:** Andaaz Se. Record Dadi making gajar ka halwa, line up what she says with what her hands do, and make her vague amounts ("thoda sa") usable.

## The idea
Nobody can know for sure how much a grandmother means by "thoda sa", but a good estimate is possible. A transcript finds the vague
phrases and any number she says aloud. A vision model describes what her hands are doing and how much goes in. Plain code lines the two up and
picks one estimate with its reasons. The recipe and a game, the Rasoi Arcade, appear on their own. Dadi checks the estimates with one tap each;
her answer replaces the AI's, and the family's guessing rounds score against it.
**The AI estimates, Dadi verifies, code enforces.** A model may estimate an amount, and the app labels it "AI estimate" until Dadi confirms it. No model sets a score, XP, a timer or a doneness claim.

## How it works
Upload (with consent) -> S3 -> EventBridge -> Step Functions (QuestForge) -> Transcribe (Hindi, custom vocabulary) -> deterministic
Andaaz lexicon -> Bedrock Nova on the video -> deterministic aligner and amount estimator -> a published quest the Keeper verifies.
**Today the Nova step has never run (an account-level restriction on Bedrock, see the verification log), so a real upload ends as a quest waiting for review.** [Replace with the services actually shown in the video, and only those.]

## Where AWS fits (fill from what is shown on screen)
| Service | What it does here | Ran for real? |
|---|---|---|
| S3 | Private, KMS-encrypted raw clip, deleted after 7 days | Yes |
| EventBridge | Upload starts the pipeline | Yes |
| Step Functions | Runs the stages in order | Yes |
| Transcribe | Hindi transcript with word timings and a cooking vocabulary | Yes (one clip) |
| Lambda, DynamoDB, Cognito | Stages, storage, sign-in | Yes |
| Bedrock Nova | Reads the video for gestures and amounts | [No, blocked: say so, or replace once it runs] |
| Strands Agents | [Not built: remove this row, or add the agent and its trace] | [No] |

## AI tools used
Claude Code (Claude Sonnet 5.5) wrote and edited a large part of the code, tests and docs under the team's direction. [Add every other tool any teammate used, e.g. Copilot, ChatGPT. Detail in `docs/ai-usage.md`.]


## What we built during the event
- A rules engine with golden test vectors (idempotent XP, a blind guessing room that never leaks the sealed amount, a publish gate)
- A Hindi and Hinglish vague-phrase detector, a Transcribe parser, a Nova adapter with validation and a labelled fallback, an aligner, CostGuard spending caps
- A CDK stack and Step Functions definition, deployed to ap-southeast-2 on 2026-12-17; a consented clip uploaded from the app ran through it (Transcribe, lexicon, quest saved)
- A consent-first clip screen, a cook-along, and a Dadi Approval step where only Dadi gives stars
- **Ask Dadi**: a list, in English and Hindi, of every amount or phrase the app could not settle, ready to send or print
- **Evidence moment**: a still from the family's own video and her voice at the second each step was timed, in the browser only (`docs/decisions.md` D-061)
- **An evaluation harness** (`eval/harness/`) that scores a run against hand-made labels and prints every rate with its sample size and interval. It has no results yet

## Measured results
- Detector on [N] hand-labelled cues from [N] clips: precision [..], recall [..], labelled by [initials]. [If N < 20, write "a small sample, anecdotal".]
- Alignment: [..] of [N] cues paired with the right hand action
- One clip through the real pipeline on AWS (2026-12-17): 59 s of Hindi speech, 24 s end to end, Transcribe about $0.006, no model tokens because the video model has not run yet (see the verification log). [Add a Nova run only if one succeeds.]

## Limits we know about
- The detector knows a fixed list of 19 phrase types. A pattern-based suggester flags phrases outside it, and Dadi decides on each before anything is published. How often it flags the right thing, and how often a phrase slips past both, is [measured: ..] on [N] labelled clips.
- Nova 2 Lite takes no audio and samples about one frame a second, so a fast pinch is easy to miss. The Keeper confirms every step.
- Amounts are only as good as Dadi's seal. We measure a family's drift from her, not the truth.
- Cross-Region inference may process a request outside the home Region; the consent screen says so. [Confirm once Bedrock works.]
- [Footage: how many clips, whose, consent kept how.]

## Privacy and cost
Hands-only consented footage, a private encrypted bucket, raw video deleted after 7 days, delete any time, no public leaderboard of minors.
Built on new-customer credits only; spend caps in code, a Bedrock off switch, and budget alerts. [Actual spend: $..]
