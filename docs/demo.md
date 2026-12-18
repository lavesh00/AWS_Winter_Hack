# Demo plan (target 2:40 to 2:55, hard limit 3:00)

The video must **show** AWS working. Features that exist only in the write-up do not count.
**Today the AWS parts cannot be shown** because nothing has been deployed (Gate 0 is open). The shots marked AWS below need a deployed stack and real footage.

| Time | Shot | Source | Ready? |
|---|---|---|---|
| 0:00-0:15 | Real Dadi clip, "thoda sa ghee...", then Riya's face | team footage | no: not filmed |
| 0:15-0:35 | Problem: Nova sees no audio, Transcribe sees no hands | voice-over on the architecture slide | slide data ready (`docs/architecture.mmd`) |
| 0:35-1:10 | **Dadi uploads one video and does nothing else.** Consent boxes, upload. Helpers light up from the REAL Step Functions run. Cut to console: Transcribe job, Nova JSON (amount hints), DynamoDB item. Label any time-compressed wait. | AWS | **partly**: consent screen and Forge replay yes; the real run needs a deployed stack, Bedrock (spend OK) and real footage |
| 1:10-1:45 | The quest is already there, published, every amount labelled "AI estimate" with its reasons (what she said, what the hands showed). Open **Rasoi Arcade** and pour a stage: "Perfect", target shown as the AI's. | app | **yes in the sandbox** with the scripted sample (label "Curated sample"); real once a real run exists |
| 1:45-2:15 | Dadi taps "Confirm every AI estimate" (one tap), corrects one; the agreement rate appears. Cook-along with the "Look for" cues; Polly Hindi if enabled. | app + AWS | yes offline (browser voice); Polly needs `-c enableNarration=true` |
| 2:15-2:35 | Cookbook card, Under the Hood drawer (execution ARN, tokens, cost, authorization log) | app + AWS | card yes; drawer shows "none" until a real run exists |
| 2:35-2:55 | Architecture slide of services actually shown, measured accuracy, honest limits | slide | accuracy numbers need S8 |

## Rules for the recording
- Show a Curated sample label whenever scripted content is on screen. Never present the scripted sample as Dadi.
- Do not claim a service in voice-over unless it appears on screen in that cut.
- Test the uploaded video **signed out** (public or unlisted) before submitting.

## 90-second judge path (no sign-up)
Open the app (it starts on the automatic sample), **Arcade**: pour the first stage as Riya; switch to Dadi, **Review**: read the evidence and the AI's reasons, press **Confirm every AI estimate**; then **Thoda Sa?** for the family guessing round (guess, seal, reveal); **Under the hood** shows what is real and what is "none".

## Updated 18 Dec
The timed 3:00 script, shot list and the two shots that win it (the real clip's carrots before the milk, and a measured pour in a jug) are in `docs/audit/REPORT.md`, section 9. The "Ready?" column above is still the honest one: the AWS shots need a screen recording of the deployed stack, and nothing here has been filmed.
