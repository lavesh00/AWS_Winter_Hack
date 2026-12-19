# Thoda Sa demo: voice-over script (about 2:25, under 2:30)

How to use it: paste each block into your voice AI one at a time, at normal speed, and join the audio files. Then record the screen to match, using the "Show" line under each block. The blocks add up to 340 words, about 141 seconds of speech at a normal pace, and the pauses between them bring it to roughly 2:25. If your voice AI comes out longer than 2:28, raise its speed a little (1.05 or 1.1) rather than cutting words.

Tip for a natural voice: choose a warm, slightly slower voice, and keep the punctuation exactly as written. The commas are where the voice takes a breath.

## Part 1: the app

**Block 1**
Ask your dadi how much ghee goes into the halwa, and she'll say, thoda sa. Just a little. Then she shows you with her hand, and no microphone can hear that. So we built Thoda Sa.
*Show:* the home page, then Dadi signing in.

**Block 2**
Dadi only has to record herself cooking and upload the video. First, she confirms that the clip is hers, that only hands and food are on camera, and that it will be deleted after seven days.
*Show:* Add video, the four boxes being ticked, choosing the clip, pressing upload.

**Block 3**
Then AWS gets to work. It listens to her Hindi, watches her hands, and puts the two together. When she says thoda sa while she pours, the app works out roughly how much that was, and labels it as an A I estimate.
*Show:* the Forge page with the helpers marked "ran on AWS", then the list of vague words it found.

**Block 4**
But Dadi always has the final word. She watches each step, taps looks right or fixes the amount, and the app keeps small cues, like how the carrots should look before the milk goes in.
*Show:* Check recipe: the step video, the amount with its AI estimate label, a tap on Looks right, and the "look for" cue.

**Block 5**
Now a first time cook can follow along. Each step plays Dadi's own video, and can be read aloud in Hindi. If something looks wrong, the cook taps what they see in the pan, or asks a question, and Dadi answers.
*Show:* the learner's Cook page with the video, the Hindi listen button, then Rasoi Live: a status tap, a question, and Dadi's answer on her board.

**Block 6**
There's also a game, where you pour amounts and slowly learn what thoda sa really means. Everyone in the family has a role, and it works for any recipe, not just gajar ka halwa.
*Show:* the Play game, then the Family page (cover the invite code), then the Cookbook.

## Part 2: how it runs on AWS (show docs/architecture.png)

**Block 7**
Here is how this runs on AWS. Amazon Cognito signs people in, and Amazon API Gateway sends each request to a Lambda function, which decides what that person is allowed to do. Dadi's video goes straight into a private, encrypted S three bucket, and it is deleted after seven days. The upload then starts an AWS Step Functions workflow, which asks Amazon Transcribe to understand the Hindi, asks Amazon Bedrock Nova to watch her hands, uses Guardrails to keep the food advice safe, and uses Amazon Polly to read the steps aloud. The finished recipe is saved in DynamoDB, and budget limits keep the cost to a few cents. Thank you for watching Thoda Sa.
*Show:* the diagram, moving down the lanes in this order: sign-in and API (lanes A and B), the S3 raw video box (badge 1), Step Functions (badge 2), the four AI services (badge 3), DynamoDB (badge 4), and the cost lane at the end.

## If the voice reads a name wrongly
- Thoda Sa: write "Thoda Saa".
- Dadi: write "Daadee".
- gajar ka halwa: write "gaajar kaa halwaa".
- Lambda: write "Lam-da".

## Features this covers
Sign-in with roles, consent and hands-only rules, the 7-day deletion, Hindi transcription, the AI estimate label, Dadi's check and corrections, the "look for" cues, cooking along with Dadi's own video, Hindi narration, Rasoi Live (status and questions), the pouring game, family roles, the cookbook, any recipe, and the AWS pipeline with its cost and safety controls.

## Reminders
- Show first names only. Keep the account number, execution ID, invite code and anyone's email off screen.
- If the audio runs past 2:25, shorten Block 6.
