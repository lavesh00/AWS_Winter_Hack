# Saturday, hour by hour

Working deadline: **Sat 19 Dec 23:59 IST**. The form closes Sun 20 Dec 23:59 IST; Sunday is buffer for fixes the signed-out check finds, never for new features. Times below are a target, not a promise: if a block runs over, cut from the **cut list** at the bottom, never from the video or the repo.

## Tonight (about 30 minutes, then sleep)
- [ ] Make the GitHub repo public. Open it in a **private window**. It must show the README, not a 404.
- [ ] Ask the AWS account owner to open the Bedrock verification case (the error text names aws-verification@amazon.com). Write down the time you asked.
- [ ] Download the Transcribe result for `uploads/team1/dadi-clip1.mp4` and save it as `uploads\real\transcribe.json` (`docs/audit/REAL_RUN.md`, step 1).
- [ ] Run `python scripts/real_run.py --check`. It should now list only label gaps, not missing files.
- [ ] Put a measuring jug (ml marked) or a kitchen scale, a spoon, a katori and a pinch-sized dish by the stove. Charge the phone. Wipe the lens.

## Saturday
| When | Block | Done when |
|---|---|---|
| 08:00-08:30 | Re-check the repo signed out. Run `python scripts/real_run.py`. Read the printout. | You know whether the stirring step's frame lands on the carrots (about 17 to 22 s). Note any wrong step and its true second. |
| 08:30-10:00 | **Film.** (1) Close-up of her hand giving a "thoda sa", 5 to 10 s: this opens the video. (2) **The measured pour:** she says "thoda sa" and pours it into the jug; read the ml aloud on camera. Do it for two amounts. (3) A second dish, 60 s, hands only, same rules. Hands and voice only; consent as before. | Three files on disk. Play each once to check sound. |
| 10:00-12:00 | **Label.** Type the reference transcript. For each ingredient set `quantityKind`, `spokenPhrase`, and `measuredMl` for gesture amounts. Move the three `unconfirmed` items. Set `provenance` to `hand_labelled` and add initials. Re-run `python scripts/real_run.py`. | `report.md` shows numbers, each with k/n. The label-gap list is empty or shorter. |
| **12:00** | **Decision gate: Bedrock.** Did access come through? **Yes:** ask the team lead to approve the spend, then run one real Nova read on the clip and look at it before believing it. Build a Strands agent only if you will have its trace on screen by 16:00. **No:** stop. The video and writeup say "transcript-only; vision designed, not run". Do not mention Strands as a feature. | A written yes or no. |
| 12:00-13:00 | Lunch. Away from the screen. | |
| 13:00-15:00 | **Prepare the app for the take.** Load the real quest (Review > Load) and the clip. Fix wording the first read shows is wrong, including steps split mid-sentence. Use Ask Dadi on the real amounts. Pour the arcade against the measured amount. Take screenshots for the writeup. | One clean path from Review to Arcade you can do without a mistake. |
| 15:00-16:00 | **Screen-record AWS**: S3 object (private, 7-day rule), Step Functions execution graph, Transcribe job (hi-IN, vocabulary), the DynamoDB item. Hide the account number. If Nova ran, its call and output too. | Four short clips, each under 15 s, nothing secret on screen. |
| 16:00-18:30 | **Record and edit** to `docs/audit/REPORT.md` section 9, the 3:00 script. Two takes of the voice-over. Show "Curated sample" whenever scripted content is on screen. One honest failure near the end (a low-confidence amount the app refused to publish). Finish at **2:50 or less**. | One MP4, under 3:00, you have watched it through. |
| 18:30-19:30 | Upload to YouTube as unlisted (or public). **Open the link in a private window, signed out**, and watch the first 20 seconds. Paste the link into the writeup. | It plays signed out. |
| 19:30-21:00 | **Writeup and repo.** Fill every `[bracket]` in `docs/writeup.md` with a real result, or delete the claim. The accuracy table goes in with n and the interval; if it is one clip, say "one clip, anecdote". Decide the `LICENSE`. Delete `apps/web/public/media` (unknown provenance, unused). Add the history note to the README. | `git grep -n "\[" docs/writeup.md` shows no blank left. |
| 21:00-22:30 | **Submit the form.** Screenshot the confirmation. Then, in a private window, open the repo and the video from the form. | Submitted, confirmation saved. |
| 22:30-23:59 | Buffer. Fix only what is broken. No features. Do not touch the video link. | |
| Sunday | Only fixes found by a signed-out check. Do not rename the repo or change its visibility after submitting. | |

## Before you press record
- [ ] Say a service's name in the voice-over only in a cut where it is on screen.
- [ ] No account number, email, token or key on screen (check the browser tabs and the AWS console header).
- [ ] Hands-only footage with the consent the app's four boxes describe.
- [ ] Every scripted screen carries its "Curated sample" label.
- [ ] The accuracy shown is exactly what `report.md` says. No number you cannot point to.

## The rules, one last time (PASS only when you have seen it)
- [ ] Repo public, opens signed out
- [ ] Video 3:00 or less, on YouTube, plays signed out, AWS visible in it
- [ ] Short writeup: problem, what you built, where AWS fits (what really ran), AI tools used, credits
- [ ] No live demo needed: the video and repo stand alone
- [ ] Built during the event: the README's history note is honest; do not edit dates
- [ ] Third-party code credited (`THIRD_PARTY_NOTICES.md`) and the licence chosen
- [ ] AI coding tools listed in the writeup (Claude Code, and anything else any teammate used)
- [ ] No secrets in the repo: `git grep -n -E "AKIA[0-9A-Z]{16}|aws_secret_access_key|BEGIN (RSA|EC|OPENSSH) PRIVATE KEY"` returns nothing
- [ ] `uploads/` is not committed: `git ls-files uploads` returns nothing

## Cut list (cut from the top when behind)
1. The second dish.
2. Bedrock and Strands. Say "not run" and move on.
3. Polishing the editing: one clean take beats three effects.
4. Any new feature, any new screen.

**Never cut:** the public repo, the signed-out video check, the measured pour, the honest failure, the limits slide.
