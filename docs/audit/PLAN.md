# Plan: from audit to submission

Fri 18 Dec 22:30 IST. Working deadline Sat 19 Dec 23:59 (25.5 h). Hard deadline Sun 20 Dec 23:59 (49.5 h). Sunday is buffer, not work time.

## Budget (of about 20 usable hours before Saturday midnight)
| Share | Hours | Spent on |
|---|---|---|
| 40% | 8 | Demo video and writeup (both are at zero today) |
| 25% | 5 | Measurement: film, label, run the harness |
| 15% | 3 | One differentiator: the evidence moment (frame + her voice at the aligned second) |
| 10% | 2 | Repo hygiene and rules |
| 10% | 2 | Buffer |

## Order (each step unblocks the next)
1. Tonight, owner: repo public and checked signed out; open the Bedrock verification case.
2. Sat morning: film the second dish and the measured pour (jug, ml aloud).
3. Sat morning: label 3 clips with `eval/harness/groundtruth.TEMPLATE.json`; type the reference transcript.
4. Sat midday: run `eval/harness/run_eval.py` on the arm that can run; **decide at 12:00 whether vision ships** (Bedrock working or not). If not, the video and writeup say "transcript-only, vision designed, not run".
5. Sat afternoon: build the evidence moment in the web app against the real clip.
6. Sat evening: record the demo, two takes; upload unlisted; check signed out; finish the writeup from the measured table.
7. Sun: submit early; fix only what the signed-out check finds.

## Done in this pass (branch `audit/winning-plan`)
Ask Dadi list (`5fdbc44`), evaluation harness (`06a1077`), README test counts and a "does not do yet" section, writeup AWS table and AI-tools section, this audit.

## Needs the team (nothing here was done on their behalf)
Public repo; Bedrock access; any AWS call or spend; LICENSE choice; deleting `apps/web/public/media`; filming and labelling; asking organisers about the 16 Dec dated planning docs; pushing.
