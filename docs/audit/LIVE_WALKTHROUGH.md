# Live walkthrough of thodasa-web.vercel.app

Date: 2026-12-19. Method: driven by hand in a browser pane, as Dadi (Keeper),
Lucky (Learner) and Lavesh (Admin), plus the public landing page and the
no-login sandbox at `/judge/`. Nothing was changed in the code or in AWS.
Credentials are deliberately not recorded here.

State this run left in the live family: 2 demo runs of the pipeline, 5 of 6
amounts on the 6:44 pm recipe sealed by Dadi, one game room (3 rounds, rounds
1 and 2 revealed), Dadi at 592 XP, Lucky at 90 XP, Lavesh at 0 XP. The cook-along
was not finished, so the cookbook is still locked.

## 1. What was exercised

| Area | Public / sandbox | Dadi | Lucky | Lavesh |
|---|---|---|---|---|
| Landing, pour taster, reveal, ticker | yes | n/a | n/a | n/a |
| Arcade (7 or 8 levels, stir mini-game, results) | yes | yes (live, +42 XP) | not played | not played |
| Check recipe (Looks right, change, add own amount, Why) | yes | yes | blocked | blocked |
| Guess together (open, seal, guess, reveal) | yes | yes | yes (guess) | view only |
| Cook-along (steps, timer, combo) | yes | read | step 1 done | read |
| Rasoi Live (signal, question, answer, phrase) | read | yes | yes | read |
| Cookbook | yes (unlocked) | locked | locked | locked |
| Family (5 tabs) | not faked | yes | yes | yes |
| Add video, demo run | sandbox note | yes (1 run) | blocked | yes (read) |
| Forge and AWS drawer | replay | live run | live | live |

Not exercised: Polly "Hear Dadi", Dadi Approval photo, finishing the cook-along
(unlocks the cookbook), starting a Cook-Off, sending the digest, Share my score,
Print/Download of the card, and any direct call to the API with a wrong role.

## 2. Findings, in priority order

### P1. The screen lags the server and gives no feedback

Several actions look like they did nothing, so the user clicks again.

- Repro: as Dadi, Check recipe, click "Looks right" on three amounts in quick
  succession. The page still shows "1 of 6 checked" while the server has
  accepted three (XP rose by 150). The extra clicks get HTTP 409 and the
  banner "That amount is not waiting for a check." which then stays on screen
  after a later click succeeds.
- Repro: Guess together, click "Open round 1". Nothing changes for several
  seconds. A second click returns 409 "cannot open a round while OPEN".
- Same with Create the game room, Seal my answer and Reveal to everyone: the
  result appears after a delay, with no spinner and no disabled button.
- Fix: disable the button and show a working state until the response arrives,
  update local state from the response instead of waiting for a poll, and clear
  error banners on the next successful action. Do not show raw server
  messages ("cannot open a round while OPEN").

### P1. Same clip, different amounts, and one self-contradicting card

- The same demo clip gave sugar = 6 tbsp (6:37 run) and sugar = 2 tbsp (6:44
  run). The estimator is not repeatable. The Forge page says the lexicon makes
  results repeatable ("the same words always give the same result"), which is
  true for finding phrases, not for amounts.
- On the 6:37 card the "Why this amount?" text said the model read "about 15
  tsp" but "saw three tablespoons", and the card showed 6 tbsp (90 ml). None of
  the three agree. The transcript contained a stray "15" ("15 से ज्यादा").
- Fix: when the model's own number and its spoken evidence disagree, drop the
  confidence to low (or refuse to pick) instead of showing a clean figure. Say
  on the Forge page that amounts come from Nova and can vary between runs.

### P2. XP paid for a guess the screen says is worth 0

- Round 2 (sugar): Dadi sealed 2 tbsp, Lucky guessed 3 tbsp (one step off).
  The screen says "One step off is worth 0". Lucky's XP went from 40 to 90
  (+50) with no other action in between.
- It may be a deliberate participation award, but nothing on screen explains it.
- Fix: either show it ("+50 for guessing") or make the code match the text.

### P2. "Got it" acknowledgement never fires

- Dadi sent the phrase "Shabaash! Well done." The Learner's Cook screen shows
  it ("step 2, 2 min ago") but there is no "Got it" button, and Dadi's board
  still says "sent, not seen yet" several minutes later. The copy on the
  Learner screen says "Tap Got it so she knows you heard."
- Fix: either mark it seen when the Learner's screen renders it, or show the
  "Got it" button for any unacknowledged phrase, not only a banner that may
  already be gone.

### P2. The AWS drawer's rule counters look wrong

- "Denied commands: 0 (role or phase check failed)" even after the 409 phase
  errors above. The log lists only allowed calls.
- "Publish gate: open, every amount is sealed" while Home says "5 of 6 amounts
  checked" and round 3 is still unplayed.
- A judge reading the drawer will test these. Either count 409s and refused
  role checks, or reword the labels so they do not over-claim.
- Open question: Learner and Admin are blocked from Review and Upload by the
  page. A direct API call with the wrong role was not tried; confirm the API
  itself refuses it.

### P3. Copy and display bugs

- The phrase "sugar" and "dry fruits" were taken as the vague phrase, giving
  "How much is "sugar" of sugar?" and "Dadi's sugar of sugar is 2 tbsp". The
  Dadi's units dictionary then shows "visual amount of sugar", a different
  label for the same thing.
- Sandbox level 7: "Dadi stirred for a while seconds. Here it is 12 seconds."
- The arcade ending says "9% of Dadi's amounts" next to 340 of 600 points. The
  sandbox shows 56% for 280 of 500. The percentage seems to count only
  Dadi-verified amounts but does not say so.
- "Checked by c90ef4e8-..." on a verified amount shows a raw user id. The
  sandbox shows "dadi".
- Festival dates read "10/1 to 15/1" (day/month, no month name).
- Forge shows a "Review the recipe" button to Learners, which leads to the "not
  your part of the kitchen" page. Hide it for roles that cannot use it.
- Rasoi Live showed Lucky's question as "35 min ago" a few minutes after it was
  sent. Possibly caused by the time spent switching accounts, but not confirmed.
- "Run the demo video" says "Starting..." for the whole run and gives no
  sign that it worked until the new recipe appears in the selector.
- Transcribe wrote "इतना ही" and "dry fruits" in English or Hinglish, so the
  phrase list mixes scripts ("sugar", "dry fruits" beside "थोड़ा सा").

## 3. What worked well

- Role gating on the page: each role sees only its own tabs and gets a clear
  "not your part of the kitchen" page with what they can do.
- The full Guess-together loop across three accounts: open, seal, lock in,
  reveal, with the guess hidden until the reveal.
- Rasoi Live across roles: Lucky's signal and question reached Dadi's board,
  and Dadi's answer and phrase reached Lucky.
- Labelling of AI against Dadi: every amount says "AI estimate" until Dadi
  taps, then "Dadi verified (matches the AI)" with a stamp.
- The Forge page and AWS drawer give real values (execution, Transcribe job,
  model, region) and say honestly where something was scripted or not run.
- Consent and privacy copy on Add video is clear and gated by four boxes.

## 4. Suggested order

1. P1 loading and feedback states (one shared fix touches most of the pain).
2. P1 estimator consistency, then the Forge wording.
3. P2 XP explanation and the "Got it" flow.
4. P2 drawer counters, then confirm the API itself refuses wrong roles.
5. P3 copy bugs, which are quick.
