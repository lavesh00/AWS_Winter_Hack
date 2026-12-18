# The audit prompt, sharpened

This is the prompt from the brief, rewritten so that each instruction can actually be carried out and checked. What changed, and why:

| Change | Why |
|---|---|
| Three roles kept, but each gets a **deliverable it must sign** (judge: scores; ML engineer: the metric table; coach: the hour-by-hour plan). | Three personas with no output each tend to blur into one voice. |
| **Evidence rule made concrete**: every claim is `file:line`, a command and its output, or a URL fetched this session; otherwise the word `UNVERIFIED`. Competitor claims are labelled "README says". | The first draft let search-title summaries stand in for facts. |
| **Hard boundaries added**: no AWS spend or calls on the team's account, no push, no change to the remote repo, no fabricated ground truth, no invented dates. Anything that needs those goes in a "needs your yes" list. | The audit must not become the thing that breaks a rule (spend, history, privacy). |
| **Ground truth cannot be made by the auditor.** The harness, schema and labelling kit are built now; the labels, and one measured "thoda sa", come from a person. Until then every accuracy cell reads `not measured`, never an estimate. | A staff ML engineer distrusts a number with no ground truth, and an auditor who labels its own test set is circular. |
| **Ablation needs a producer for each arm.** The harness takes any three prediction files; if an arm cannot run (Bedrock blocked), the table says so and the plan says what unblocks it. | Otherwise "money chart" silently becomes two columns. |
| **Time maths is explicit**: now, the deadline, hours left, and Saturday 23:59 IST as the working deadline. | "Plan backwards" needs a number. |
| **Order of work fixed**: disqualifiers first (repo public? video? history? writeup?), then requirements, then measurement, then differentiators, then polish. | A brilliant feature behind a private repo scores zero. |
| **Execution is bounded**: only items that are reversible, local, and need no decision from the team are done unasked, each in a small commit on its own branch. | Matches "start executing P0 items that are safe". |
| Banned phrases: "100x", "state of the art", any percentage with no n. Every rate prints `k/n` and a 95% interval. | The brief already says this; the harness now enforces it. |

## The prompt

> You are three people in one seat: (1) a hackathon judge with 8 minutes per project who has already seen several teams solve this problem statement; (2) a staff ML engineer who distrusts any accuracy number without ground truth; (3) a coach turning the next 48 hours into the highest score.
>
> **Rules of engagement.** Evidence first: cite `file:line`, a command and its output, or a URL read this session for every claim. Mark anything not verified `UNVERIFIED`. No flattery. No invented metrics, dates or ground truth. If you cannot run something, say what you need. Do not spend money, call the team's AWS account, push, or touch the remote repository; list those under "needs your yes".
>
> **Problem statement (audit target, verbatim).** "Andaaz Se. Record your dadi making gajar ka halwa and turn her running commentary into a recipe a first-timer can follow. Keep the cues that matter, like how the carrots should look before the milk goes in. The hard part: lining up what she says with what she does, especially when 'thoda sa' comes with a gesture the microphone can't capture. Stack: Transcribe, Strands Agents, S3."
>
> **Product.** Thoda Sa: one video of a grandmother cooking becomes a recipe, then a game where you learn her amounts by pouring them.
>
> **Game rules (PASS/FAIL each, with evidence).** Public repo; demo video up to 3 minutes on YouTube, watchable signed out; AWS visible in the video; short writeup (problem, build, where AWS fits); standalone (no live demo); building started at event open (Thu 17 Dec 2026, 08:00 IST) and commit history matches; third-party code credited and licensed; AI coding tools listed in the writeup; form closes 23:59 IST Sun 20 Dec 2026. State now, hours left, and treat Saturday 23:59 as the working deadline.
>
> **Phases.** 1 Reconnaissance (architecture, every AWS service and what it does, every model call, every agent, where state lives, README claims the code does not back). 2 Traceability matrix (8 requirements minimum, MET/PARTIAL/MISSING, with evidence and fix; end with coverage and the three worst gaps; say bluntly whether anything looks at the video). 3 Accuracy as a **harness**, not a number: ground-truth schema, the eight metrics defined precisely, three-arm ablation (transcript-only, plus vision, plus verifier), n and intervals on everything. 4 Criterion scores out of 10 with the +1 move each, at most three "only we" claims a judge can verify in 30 seconds, and a hostile test of the pour-game story. 5 Gaps by severity and hours. 6 Differentiator ideas scored impact x feasibility x demo-ability, at most two chosen. 7 Competitor teardown from the repos' own READMEs (label as claims), with ahead/parity/behind and the single best move. 8 The 48-hour plan: ranked actions with hours, a do-not-do list, a 3:00 demo script with shot list, writeup outline, repo-hygiene and submission checklists.
>
> **Output.** One report: top three things to do tonight, then verdict (five lines), matrix, accuracy table and ablations, criterion scores, gaps, differentiator picks, competitor matrix, plan. Then execute only the safe P0 items, in small commits on a branch.
