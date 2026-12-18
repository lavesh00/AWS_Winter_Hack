# Thoda Sa: audit against "Andaaz Se" and the five criteria

Written Fri 18 Dec 2026, 22:30 IST. Deadline Sun 20 Dec 23:59 IST: **49.5 hours left. Saturday 23:59 is the working deadline: 25.5 hours.**
Evidence is cited as `file:line` or as a command I ran. `UNVERIFIED` means I could not check it. Competitor facts are "README says", not code I read.
Nothing here touched the team's AWS account, spent money, pushed, or changed the remote.

## Do these three tonight

1. **Make the repo public, and check it signed out.** `curl -s -o /dev/null -w "%{http_code}" https://github.com/lavesh00/AWS_Winter_Hack` returned **404** at 22:2x IST on 18 Dec. A judge sees a 404. That is a disqualifier by itself. Only the repo owner can fix it; I did not touch it.
2. **Unblock Bedrock, or decide to drop vision and Strands from the story.** Every Nova call has failed on this account (`docs/stillleft.md` section 2, item 1). So the thing the problem statement calls "the hard part" (a gesture the mic cannot hear) is handled by **nothing that has ever run**, and Strands Agents (a named stack item) does not exist in the code (`git grep -i strands` outside docs returns nothing; `docs/decisions.md:69`, D-060). Ask the account owner to open the verification case tonight; in parallel, the plan below has a fallback that stays honest.
3. **Film the 60 seconds that win it.** One real clip exists (`uploads/MicrosoftTeams-video.mp4`, 59.2 s, 960x540, my frame grab shows ghee into a kadhai at 3 s, grated carrots at 10 s, stirring at 17 s, milk at 24 s, sugar at 31 s). It already contains the cue the problem asks for: how the carrots look *before the milk goes in*. Add one shot nobody else has: **Dadi's "thoda sa" poured into a measuring jug on camera**, with the ml read out. That one measured number is the ground truth for the hardest part of the problem, the best demo moment, and the first row of the evaluation.

## 1. Verdict (five lines)

1. The engineering is deep and unusually honest in its own docs, but **the two things the problem statement is about, vision on gestures and Strands, are not running**, and the repo is not public.
2. Measured today: 190 pipeline tests, 188 web tests, 241 Java tests (in memory and over DynamoDB Local), all passing. **Measured accuracy of the product on real footage: none.** The only detector score (24/24) was written by the detector's author (`docs/verification-log.md`, "What the pipeline tests cover").
3. Ahead of the field on: refusing to invent amounts, the "AI estimate, Dadi verifies" contract, the pour game as the answer to "unknowable", server-side scoring, a deployed and really-run Transcribe + Step Functions path.
4. Behind on: evidence frames (several competitors extract frames at cue times), a stated Strands design, a demo video, a public repo, and a second dish. One competitor publishes a multi-clip held-out table.
5. Odds are decided by **proof, not features**: a public repo, a 3-minute video that shows S3, the Transcribe job and a real run, one honest failure, and a small measured table. Tonight's gap is in those, not in the code.

## 2. The game rules, checked

| Rule | Status | Evidence |
|---|---|---|
| Public repo | **FAIL** | `curl` signed-out: HTTP 404 for `github.com/lavesh00/AWS_Winter_Hack` (it could be a rename; verify in a private window). |
| Demo video, <= 3:00, YouTube, signed out | **FAIL (not recorded)** | `docs/demo.md` table: "not filmed". |
| AWS visible in the video | **Achievable, not done** | Stack is deployed and one real run exists (`docs/verification-log.md`, "FIRST REAL RUN ON AWS"). Needs screen recording of S3, the Transcribe job, Step Functions. |
| Short writeup (problem, build, AWS) | **PARTIAL** | `docs/writeup.md` is a draft with blanks, no AWS-by-service section, no accuracy, **no AI-tools section**. I added those sections in this pass (blanks kept as blanks). |
| Stands alone, no live demo | **AT RISK** | Everything in the demo depends on a signed-in live stack or a labelled "Curated sample". |
| Built during the event; history matches | **AT RISK, needs your judgement** | 27 commits share the timestamps 13:38:09 to 13:38:12 on 17 Dec, all by one author, covering the whole API, pipeline and contracts (`git log --format='%h %ad'`). `docs/submission.md:3` and `docs/verification-log.md:4` are dated **2026-12-16**, a day before the event opened. I cannot tell whether this breaks the rule. Do not alter dates. Say plainly in the README how the history was produced, and ask the organisers if planning on the 16th counts. |
| Third-party credit and licence | **PARTIAL** | `THIRD_PARTY_NOTICES.md` exists. **No `LICENSE` file** at the root. `apps/web/public/media/` (untracked, unknown provenance, **not referenced by any source file**) should be deleted, not shipped. |
| AI coding tools listed in the writeup | **FAIL until my edit** | Listed in `docs/ai-usage.md` but not in `docs/writeup.md`. Added in this pass. Add any other tool a teammate used. |
| Form by 23:59 IST Sun 20 Dec | **49.5 h left** | Treat Sat 23:59 as the deadline. |

Privacy: the personal Gmail of one contributor is in public commit metadata (`git log` shows `LuckyAnsari22 <...@gmail.com>`; `docs/stillleft.md` item 5 already notes it). History cannot be fixed once public; use a noreply address from now on.

## 3. Reconnaissance: what the system is

Browser (React 19, Vite) with a full **sandbox mode** (all game rules in TypeScript, localStorage) and a **live mode** against a Java 21 API.

```
Upload (consent, <= 100 MB, <= 180 s)  ->  S3 raw bucket (private, KMS, 7-day expiry)  ->  EventBridge  ->  Step Functions "QuestForge"
   Validate -> CostGuard -> Route -> StartTranscribe (hi-IN, custom vocabulary thodasa-hi-v1) -> poll -> ParseTranscript
   -> ForgeQuest Lambda: lexicon (19 vague-phrase types) + suggester -> [Nova on the video: ONLY if AI_ENABLED] -> aligner (+/-3 s)
   -> estimator (spoken > visual > family > default) -> quest builder -> Persist (DynamoDB)
Java API (Lambda behind an HTTP API, Cognito JWT): families, roles, review/seal/publish, arcade scoring, rooms, cook-along, XP ledger.
```

| AWS service | What it does | Real or designed |
|---|---|---|
| S3 | Raw clip (KMS, 7-day expiry), processed media | **Real**: a 59 s clip uploaded and triggered the run |
| EventBridge | S3 upload starts the state machine | **Real**, same run |
| Step Functions | The pipeline | **Real**: Validate -> ... -> Persist observed (`verification-log.md`) |
| Transcribe | hi-IN transcript with word times and the custom vocabulary | **Real**: 65 words, mean confidence 0.84, about $0.006 |
| Lambda (Python 3.12 x4, Java 21 x1) | Stages and API | **Real** |
| DynamoDB | Quests, rooms, XP | **Real** (one quest item written) |
| Cognito | Sign-in | **Real** sign-in observed |
| KMS, Budgets | Encryption, alerts | Real; alert delivery unproven |
| Bedrock Nova | Reads the video, estimates amounts, writes "look for" cues | **Never ran** (blocked) |
| Polly | Hindi narration | One synthesis in Gate 0; the app route never run |
| Strands Agents | Required stack item | **Does not exist** |

Model calls that have actually executed: **zero** Bedrock calls. Agents: **none**. State: DynamoDB (live), localStorage (sandbox).

README claims the code does not back: none are dishonest (the README has a status table that says so), but **numbers are stale and contradict each other**: the table says 178 pipeline tests, the command list says 165, the real count today is 190 (all dots, no failures, `python -m pytest -q`); web says 178 and 152, the real count is 188; `mvn test` today reports 241 tests across 24 classes, 0 failures. I fix the README numbers in this pass.

## 4. Traceability matrix

| # | Requirement | Implemented | Tested how | Status | Evidence | Fix |
|---|---|---|---|---|---|---|
| 1 | Accepts a cooking video; other dishes do not break | `mp4meta.py`, `cost_guard.py:25,45` (<= 180 s, <= 100 MB), ladders by ingredient `docs/decisions.md:65` (D-056) | One real gajar halwa clip through AWS | **PARTIAL** | One dish only ever run; "two different recipes on camera are still needed" (D-056) | Film one more dish (chai or dal tadka, 60 s); run it; show it. |
| 2 | Transcribes Hindi/English code-switching and cooking words | Transcribe hi-IN + custom vocab; `translit.py`, `lexicon.py` | One real job | **PARTIAL** | 65 words, 0.84 mean confidence; **WER never measured** (no reference transcript); vocabulary effect unmeasured | Type a reference for the 59 s clip (10 min); harness computes WER. |
| 3 | A recipe a first-timer can follow | `quest_builder.py` | Real run produced a quest; unit tests | **PARTIAL** | Real quest: `needs_review`, `visualSource: template`, 13 levels, 5 amounts all AI-estimated, one high and four low confidence; levels follow Transcribe's segment breaks, so a sentence can split in two (`verification-log.md`) | Merge levels on sentence end; shown in Review. |
| 4 | Keeps the cues that matter, tied to the right step, with visual evidence | Cue text only from Nova `lookFor` (`nova.py:87`) or the template | Scripted sample only | **MISSING on real footage** | No code anywhere extracts a frame (`git grep cv2\|ffmpeg\|keyframe` in services, infra, web: nothing). The "carrots softened" cue in the demo quest is hand-written in the scripted fixture. | Client-side evidence frame at the aligned time (section 6, pick B). |
| 5 | Word timestamps mapped to video; alignment window and error | `aligner.py:12` window **+/-3 s** (+1.5 s for segment-only timing) | Unit tests on scripted events | **PARTIAL** | Window is a stated heuristic; **measured error: none**; on the real run there were no visual events to align to | Harness `alignment_error` once one clip is labelled. |
| 6 | "Thoda sa" plus a gesture: does anything look at the video? | `nova.py` is the only component that sees video; `handlers.py:192-201` gates it on `AI_ENABLED` | Fake-model tests only | **MISSING in practice. The pipeline is transcript-only on every real run.** | Bedrock blocked (`stillleft.md`); Nova 2 Lite samples about 1 frame per second and has no audio (the repo's own docs), so a fast pinch is easy to miss | Unblock Bedrock **and** do not lean on vision for pinches; see section 6. |
| 7 | Honesty under uncertainty | `estimator.py` (confidence, `DEFAULT_RUNG` labelled "typical reading"), "AI estimate" labels, publish gate, **Ask Dadi list (new)** | Unit tests | **MET for labelling, PARTIAL for conflict detection** | A guess is never shown as hers until she taps (D-051). **There is no speech-versus-action conflict detector** (`grep conflict estimator.py`: nothing; it only compares vision with family history, D-049). | Conflict flag needs vision; fallback in section 6. |
| 8 | Transcribe, Strands, S3 used meaningfully | S3 + Transcribe real | Real run | **PARTIAL: 2 of 3** | Strands absent (`decisions.md:69`) | Build only if Bedrock works; otherwise **do not claim it**. |

**Coverage: 0 MET fully, 1 MET-in-part (7), 6 PARTIAL, 2 MISSING (4, 6) of 8.** If you count requirement 7 as met: 1 of 8 MET.
**Three most damaging gaps:** (1) nothing has ever looked at the video (req 6 and 4); (2) Strands Agents is missing from a three-item stack; (3) no measurement of anything on real footage.

## 5. Accuracy: measured, not felt

**Measured today: nothing on real footage.** What exists and what it is worth:

| Number in the repo | What it is | Worth |
|---|---|---|
| Detector "precision 1.00, recall 1.00 (24 TP, 0 FP, 0 misses)" | 22 phrases written by the detector's author | Proves the code runs. Not generalisation (the log says so). |
| Real run: "9 cues found" | Not hand-labelled | **Not an accuracy number** (the log says so). |
| Transcribe 0.84 mean word confidence | Transcribe's own score | Not WER. |

What I built so the numbers can exist by Saturday: `eval/harness/` (commit `06a1077`). It defines the ground-truth schema (`thodasa.groundtruth.v2`), the eight metrics you listed (ingredient P/R, quantity exact and within-25% split into explicit and gesture, Kendall tau on step order, cue recall captured and on the correct step, alignment median/p90, hallucination rate, abstention coverage versus accuracy, WER), a three-arm report with `k/n` and a 95% Wilson interval on every rate, and a refusal to call a result "claimable" unless the truth is hand-labelled on at least 3 clips. 14 tests check the metrics against hand-computed values; writing them caught one real bug in my own cue metric (time proximity alone was being credited), now fixed.

**Ablation table (what it will look like; every cell currently `not measured`):**

| Arm | Can run today? | Gesture amounts within 25% | Explicit within 25% | Cue recall (correct step) | Hallucination | Coverage vs accuracy |
|---|---|---|---|---|---|---|
| transcript only | **Yes** (estimator with no hints) | not measured | not measured | not measured | not measured | not measured |
| + vision (Nova hints) | **No**, Bedrock blocked | not measured | not measured | not measured | not measured | not measured |
| + verifier agent | **No**, no agent exists | not measured | not measured | not measured | not measured | not measured |

If the middle row cannot be run by Saturday noon, report **one arm honestly** plus the measured-jug result. That still beats unmeasured claims: of the ten competitor READMEs I read, one publishes a multi-clip table (`ImranFarhat01/andaaz-se`: recall 75%, precision 74%, amount coverage 35% on clips 4 to 9, with parser tuning on clips 1 to 3 admitted), and one a single-clip result (`omya3/andaaz-se`: 22 of 27 captions, 14 of 18 quantities).

**What I need from you:** 3 clips (the existing 59 s one plus two more), 20 minutes of labelling per minute of footage, and one measured pour. Use `eval/harness/contact_sheet.py` to read off timestamps.

## 6. Criteria, strengths, differentiators

| Criterion | Score now | Evidence | +1 move (cheapest) |
|---|---|---|---|
| Idea and impact | 7 | The framing ("some amounts cannot be known, so learn them from her") is the best honest answer to the problem's hard part; family game is distinctive. Crowded field with the same stack. | Open the video with the gesture and the measured jug: 8. |
| AWS integration | 4 | Real: S3, EventBridge, Step Functions, Transcribe, Lambda, DynamoDB, Cognito, KMS. Missing: Bedrock, Strands, Polly in the app. A judge sees "no Strands" immediately. | Show the Step Functions execution and Transcribe job on screen; if Bedrock unblocks, one real Nova call: 6. |
| Design and usability | 8 | Redesigned, live flows verified end to end this session (upload, review, publish, arcade, multiplayer rounds, cook-along, share card), mobile tab bar. Footage is still a drawing. | Replace the drawn clip slot with the real clip: 9. |
| Execution | 6 | 619 tests across three languages; real run on AWS. But the real quest is `needs_review` with template visuals, repo private, history dump, no measured accuracy. | Public repo, README run in one command, a measured table: 7 to 8. |
| Demo video | **0 today** (nothing exists) | `docs/demo.md` "not filmed". | A flawless 3:00 with signed-out check: potential 8. Weakest criterion, work here first. |

**"Only we" claims, each verifiable in 30 seconds** (keep only those you can show):
1. **The app refuses to invent an amount, and says whose number it is.** Every amount carries "AI estimate" or "Dadi verified"; the arcade scores only against hers (`docs/decisions.md` D-048 to D-054). Check: Review page, any amount.
2. **"Ask Dadi" list of what the system could not settle**, in English and Hindi, ready to send (new this pass; I saw none of the ten competitors claim it).
3. **A measured "thoda sa"**: her pour in a jug, in ml, used as the arcade's target. Only true once you film it.

**The pour-game story, tested hostilely.** Attack: "The game does not solve the problem; it avoids it." Answer that survives: the problem's hard part is *unknowable from a mic*, and a 1-frame-per-second model cannot read a pinch either; so the product treats an amount as a measurement only Dadi can make, estimates it with a stated confidence, and turns the verification into the game. It survives if, and only if, (a) the demo shows a **real measured pour** as the target and (b) the video shows the AI estimate missing it and being corrected, with the agreement rate on screen. It does not survive if the arcade target is the scripted sample (labelled "Curated sample") because then the headline is a prop.

**Differentiator ideas, scored (impact x feasibility-in-time x demo-ability, 1 to 5 each).**

| Idea | I | F | D | Product | Note |
|---|---|---|---|---|---|
| 5 Ask Dadi list | 4 | 5 | 4 | 80 | **Done** (commit `5fdbc44`). |
| B (merge of 4 and 7) Evidence moment: the video frame and her own voice clip at the aligned time, per step | 5 | 4 | 5 | **100** | Pure browser: seek the user's own file, draw a canvas frame, play her audio span. No Bedrock, no server cost. Needs real footage and timestamps. **Pick.** |
| 8 Strands trace on screen | 4 | 2 | 5 | 40 | Only if Bedrock unblocks by Saturday noon. |
| 2 Cross-modal conflict | 5 | 2 | 4 | 40 | Needs vision. |
| 1 Vessel-calibrated volume | 5 | 1 | 4 | 20 | Hard in 48 h; do not. |
| 3 Audio cues (sizzle, whistles) | 3 | 2 | 3 | 18 | Do not. |
| 6 Photograph your katori | 3 | 3 | 3 | 27 | There is already a settable katori size; skip the photo. |

**Picks: Ask Dadi (done) and the Evidence moment (next).** Everything else goes on the do-not-do list.

## 7. Gaps

| P | Gap | Hours | Criterion |
|---|---|---|---|
| P0 | Repo is not public (404) | 0.2 | disqualifier |
| P0 | Demo video does not exist | 6 | demo |
| P0 | Writeup has blanks, no AWS section, no AI tools (**fixed in this pass, blanks kept**) | 1 | rules |
| P0 | Nothing has looked at the video; Bedrock blocked | 1 (ask) + wait | AWS, idea |
| P0 | No measured accuracy | 6 (labelling + run) | execution |
| P0 | Commit-history story, one-author bulk timestamps, pre-event dated docs | 0.5 (a README note) | rules |
| P1 | Strands agent does not exist | 4, only if Bedrock works | AWS |
| P1 | No `LICENSE`; untracked media of unknown provenance | 0.2 | rules |
| P1 | README test counts stale (**fixed**) | 0.2 | execution |
| P1 | Levels split mid-sentence on real transcripts | 2 | usability |
| P1 | Footage is a drawing in the clip slot | 3 (with Evidence moment) | design |
| P1 | One-command run: `npm run dev` works for the sandbox; live mode needs JDK 21 + two terminals | 1 (a script) | execution |
| P2 | Bad-audio, no-speech, long-video, Hindi-only behaviour untested on real clips | 3 | execution |
| P2 | Rate limits and timeouts on Bedrock untested (it never ran) | 1 | execution |
| P2 | Secrets in repo: none found (`git grep` for AWS key patterns over 80 commits: clean; `.env.local` ignored; `.env.example` present) | 0 | hygiene |

## 8. Competitors (from their READMEs, 18 Dec; claims, not verified code)

| Capability | Thoda Sa | Best competitor claims | Position |
|---|---|---|---|
| Looks at video for gestures | Code exists, **never ran** | `sudiptok19`: Nova reads S3 video; `Aarush-bigO` and `RutujaDeshmukh427`: FFmpeg frame bursts per cue plus a vision model | **Behind** |
| Evidence frames | none | `Sagnik120`, `Aarush-bigO`, `RutujaDeshmukh427`: frames at cue times; `omya3`: each quantity linked to a frame | **Behind** |
| Cue capture ("carrots before milk") | Scripted sample only | `Aarush-bigO`, `RutujaDeshmukh427`, `ImranFarhat01`: "look for" / "move on when" lines | **Behind** |
| Strands actually used | **No** | `sudiptok19`, `RutujaDeshmukh427`, `Aarush-bigO`, `Sagnik120`, `adi6543` say yes | **Behind** |
| Multilingual | hi-IN + Hinglish | `Sandeep-Bharadwaj`: Hindi, English, Kannada; `sudiptok19` lists 10 languages | Parity or behind |
| Eval / accuracy | Harness built; **no numbers** | `ImranFarhat01` (clips 4 to 9: 75% / 74% / 35% coverage), `omya3` (one clip), `RutujaDeshmukh427` (harness vs weighed bowls, no numbers) | **Behind**, closable by Saturday |
| Refuses to invent amounts | **Yes**, enforced in code and scoring | `omya3`: publishes only when several frames agree; `rookiemaniesh`: "never an invented number" | **Ahead / parity** with `omya3` |
| Game / learning loop | **Yes, server-scored, multi-player** | none claim one | **Ahead** |
| Real deployed run on AWS | **Yes: Transcribe + Step Functions + S3 + EventBridge** | `sudiptok19`, `omya3`: say Transcribe or Bedrock refused on their accounts, so no live run | **Ahead** |
| UX polish | Strong, now with real flows verified | Most: no screenshots in README; `sudiptok19`: 5 screenshots | **Ahead** |
| Licence / repo hygiene | No LICENSE; private repo | Several MIT | **Behind** |
| Demo video | none | none linked on any README I read | Parity (all missing) |

Where I am ahead: the honesty contract, the game, a real AWS run, polish. At parity: refusing to invent numbers (`omya3`). Behind: vision, evidence frames, Strands, any measurement, repo and licence hygiene. **Single move that most raises the odds: a public repo plus a 3-minute video that shows a real run on the real clip with an evidence frame of the carrots before the milk, a measured pour, and one honest miss.**

## 9. The plan (49.5 h; Saturday 23:59 is the deadline)

Budget: correctness and eval 30%, one differentiator 15%, UI 20%, demo and writeup 25%, buffer 10%. Re-cut: **demo and proof get 40%** because they are at zero.

### Ranked actions
| # | Action | Hours | Moves |
|---|---|---|---|
| 1 | Make the repo public; verify signed out | 0.2 | rules |
| 2 | Ask the account owner to resolve the Bedrock verification (write to aws-verification@amazon.com per the error text); decide at Sat 12:00 whether vision ships | 0.5 | AWS |
| 3 | Film: second dish (60 s) and the **measured thoda sa** in a jug (2 min); note ml | 1.5 | idea, eval |
| 4 | Label 3 clips with `groundtruth.TEMPLATE.json` + `contact_sheet.py`; type a reference transcript for WER | 4 | execution |
| 5 | Run transcript-only arm; produce the table with n and intervals (`run_eval.py`) | 1 | execution |
| 6 | Evidence moment (frame + her voice, client-side) on Review and Cook | 4 | design, idea |
| 7 | Record the demo (script below), two takes, upload unlisted, check signed out | 5 | demo |
| 8 | Finish writeup (blanks filled from the table), screenshots, architecture diagram from `docs/architecture.mmd` | 2.5 | all |
| 9 | If Bedrock works: one real Nova read + minimal Strands skeptic agent with trace on screen | 5 | AWS |
| 10 | Repo hygiene: LICENSE (your choice), delete untracked media, README one-command run, history note | 1.5 | rules |

### Do not do
A second visual theme; more badges, festivals, digest or league (`docs/decisions.md` D-043); AppSync; Cedar; Sonic; Rekognition; vessel-volume estimation; audio-cue detection; any accuracy number without n; a Strands claim with no trace on screen.

### Demo script, 3:00 max
| Time | Show | Record |
|---|---|---|
| 0:00-0:10 | Close-up: her hand, a "thoda sa" of sugar. Voice: "Her mouth said 'thoda sa'. Her hand said the rest." | Real clip |
| 0:10-0:30 | The problem in one line: a microphone cannot hear a gesture; a video model sees about one frame a second. So we ask her once. | Slide |
| 0:30-1:05 | **The AWS moment.** Upload with the four consent boxes. Cut to S3 console (object, KMS, 7-day rule), Step Functions execution graph, Transcribe job (hi-IN, vocabulary), the DynamoDB item. Time-compressed waits labelled. If Nova works: the Bedrock call and agent trace. | Console screen recording |
| 1:05-1:40 | The recipe from **her real video**: steps, "carrots deep red-orange and glossy before the milk" with the **frame at that second** and her own voice clip. Every amount tagged AI estimate. | App on real clip |
| 1:40-2:05 | **Ask Dadi** list; she taps. The jug: her thoda sa is X ml. The AI said Y; the miss is shown. Agreement rate on screen. | App + jug shot |
| 2:05-2:30 | Pour game: family pours to her measured amount; score, stamp. | App |
| 2:30-2:45 | **One honest failure**: a phrase the system could not place, or a low-confidence amount it refused to publish; show how it handled it. | App |
| 2:45-3:00 | The accuracy table with n and intervals, limits slide, one line: "We do not claim to know thoda sa. We make it learnable." | Slide |

Shot list: close-up of hand; jug on kitchen scale or measuring jug (read the ml aloud); S3, Step Functions, Transcribe consoles with the account id hidden; Review page; Ask Dadi list; arcade; accuracy slide. Do not name an AWS service in voice-over unless it is on screen in that cut (`docs/submission.md`).

### Writeup outline
Problem (the hard part, quoted) -> What we built -> Where AWS fits, service by service, **with what really ran** -> Accuracy: table, method, n, limits -> AI tools used (Claude Code, Claude Sonnet 5.5, and any teammate's tools) -> Credits and licences -> How history was made. (Sections added to `docs/writeup.md` in this pass.)

### Repo hygiene
- [ ] Public, verified signed out
- [ ] One-command run: sandbox works with `npm install && npm run dev`; add a script for live mode
- [ ] `.env.example` present (yes); no secrets (clean)
- [ ] `LICENSE` (team's choice; MIT is common here), `THIRD_PARTY_NOTICES.md` (present)
- [ ] Delete `apps/web/public/media` (unknown provenance, unused)
- [ ] README numbers current (fixed), limitations section (added), architecture diagram embedded
- [ ] Note on history: how and when the commits were produced

### Submission
- [ ] Video unlisted or public, plays in a private window
- [ ] Form submitted once per team, **by Sat 23:59**, leaving Sunday as buffer
- [ ] Every AWS service in voice-over appears on screen
- [ ] Anything scripted is labelled "Curated sample"

## 10. Needs your yes (I did not do these)
Make the repo public; any AWS call (Bedrock re-test, a second Transcribe job); choosing a `LICENSE`; deleting `apps/web/public/media`; recording; labelling; telling the organisers about the 16 Dec dates; pushing anything.

## 11. Status after the implementation pass (18 Dec, late)
Done and committed on `audit/winning-plan`, nothing pushed, no AWS call:
- **Ask Dadi** list (differentiator pick 1). **Evidence moment** (pick 2): a still from the family's own video and her voice at each step's timed second, in the browser only; checked in a real browser on the real 59 s clip for Review and Cook.
- **Evaluation harness** (`eval/harness/`, 18 tests) and **`scripts/real_run.py`**, one command that checks inputs, forges the quest offline from a downloaded Transcribe result, and scores it. Draft labels for the real clip exist (frames only, `assistant_draft`).
- README counts and a limitations section, writeup AWS table and AI-tools section, decisions D-061 to D-063, a PourStage crash fix (negative radius during the target reveal).
- Tests: pipeline 193, web 195, harness 18, Java 241, all passing.

Still open, and only the team can do it: repo public; Bedrock access (then vision and a real Strands agent); the Transcribe download, audio labels and a measured pour; the demo video; a LICENSE; deleting `apps/web/public/media`; the 16 Dec question to the organisers. Not attempted: merging mid-sentence levels (needs her real transcript to tune without guessing).
