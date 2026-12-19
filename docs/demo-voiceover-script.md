# Thoda Sa demo: voice-over script (about 2:15, under 2:30)

How to use it: paste each block below into your voice AI, one block at a time, at normal speed. Then record the screen to match the audio (the table says what to show for each block). The whole thing is 315 words, which a voice AI reads in about 2 minutes 10 seconds at normal speed.

If the voice mispronounces a name, use the spelling in brackets. Write "A I" and "S three" as shown so they are read as letters.

## Part 1: the application (about 1:20)

**Block 1** (36 words, show the home page)
Every family has a dish that nobody has ever written down. Dadi says, add a little ghee, and she shows the amount with her hand. A microphone cannot hear a hand. Thoda Sa solves this problem.

**Block 2** (36 words, show Add video, the four boxes, then upload)
Dadi records one short video of her hands and the food. She confirms that the video is hers, that it shows no faces, and that it will be deleted after seven days. Then she uploads it.

**Block 3** (40 words, show the Forge page with the helpers marked "ran on AWS")
Now AWS does the work. It listens to her Hindi words, watches her hands, and matches what she says with what she does. Every vague amount, like thoda sa, becomes an estimate that is marked as an A I estimate.

**Block 4** (29 words, show Check recipe and tap "Looks right")
Dadi stays in control. She watches each step and taps looks right, or she corrects the amount. The A I estimates, Dadi verifies, and the code enforces the rules.

**Block 5** (35 words, show the learner's Cook page, then Rasoi Live and Dadi's answer)
Then a first time cook follows along, with Dadi's own video beside every step. The cook can tell Dadi what is in the pan, or ask a question, and Dadi answers in her own words.

**Block 6** (37 words, show the Play game, then the Family page without the invite code)
The same recipe is also a game, where you learn Dadi's amounts by pouring them. Every family has an admin, a keeper and learners, and each person sees only what they should. It works for any recipe.

## Part 2: the AWS architecture (about 50 seconds, show docs/architecture.png)

**Block 7** (102 words, show the diagram and move down the lanes in order)
Here is how it works on AWS. People sign in with Amazon Cognito, and every request goes through Amazon API Gateway to a Lambda function that enforces the rules. The video goes straight into a private S three bucket that is encrypted and deleted after seven days. That upload starts an AWS Step Functions workflow, which calls Amazon Transcribe for Hindi, Amazon Bedrock Nova to watch the hands, Guardrails to block unsafe food claims, and Amazon Polly to read the steps aloud. The recipe is saved in DynamoDB, and budgets and alarms keep the cost small. Thank you for watching Thoda Sa.

## What to show while Block 7 plays (diagram lanes, top to bottom)
| Words in the block | Show |
|---|---|
| "People sign in with Amazon Cognito ... API Gateway ... Lambda" | Lanes A and B, then the Lambda box in lane C |
| "private S three bucket ... deleted after seven days" | The S3 raw video box in lane E, and badge 1 |
| "That upload starts an AWS Step Functions workflow" | EventBridge and Step Functions in lane C, badge 2 |
| "Transcribe ... Nova ... Guardrails ... Polly" | Lane D, badge 3 |
| "saved in DynamoDB" | DynamoDB in lane E, badge 4 |
| "budgets and alarms keep the cost small" | Lane F |

## If the voice reads names wrongly
- Thoda Sa: write "Thoda Saa" (toh-da saa).
- Dadi: write "Daadee".
- gajar ka halwa: write "gaajar kaa halwaa".
- Lambda: write "Lam-da".

## Tips
- Keep the speed at normal. If the audio comes out longer than 2:25, trim Block 6 first.
- Record the screen after you have the audio, and cut each screen clip to match its block.
- Show first names only. Do not show the account number, the execution ID, the invite code or anyone's email.
