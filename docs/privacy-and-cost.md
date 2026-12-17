# Privacy and cost

## Privacy
- **Hands-only, consented footage.** The Add clip screen requires four ticked consent statements (adult consent, hands only, AWS processing, 7-day expiry) and stores which were ticked, with the consent version and a timestamp. *Built for the sandbox, where nothing is uploaded. Public display consent is not a separate box yet: add one before any clip is shown outside the family.*
- Raw video lives in a private S3 bucket: Block Public Access, KMS encryption, TLS only, **deleted after 7 days** (lifecycle rule, tested in the CDK assertions). A separate consented copy of the demo assets must be kept so judging never breaks.
- Presigned URLs: PUT 10 minutes, GET 15 minutes.
- Logs hold no transcripts, signed URLs or personal data.
- No minors' data, no public leaderboard of minors. Leaderboards are family-only by default.
- Cross-Region inference: Nova 2 Lite may be called through a `global.` inference profile, which can process the request outside the home Region. **Disclose this on the consent screen and in the write-up.**
- Delete and withdraw consent: built in the sandbox (the clip is removed, a tombstone keeps the consent proof but not the file name). The server side, `DELETE /quests/{id}` and S3 object deletion, is in the contract only.
- Dadi Approval photos are held in the memory of one browser tab and never written to storage.

## Cost rules (zero real money)
- Budget is the new-customer credits only. Transcribe is $0.006 per minute: 100 minutes is about $0.60.
- Never join AWS Organizations or Control Tower, never activate advanced features (both forfeit credits). Never create Marketplace subscriptions, domains, support plans or commitments.
- Spend guards, in layers. None of them is a zero-spend guarantee:
  1. Paid plan spend limit at the $20 minimum with early controls on (check behaviour in Billing).
  2. Two Budgets in the CDK stack (created when `-c alertEmail=` is given): gross usage $5 excluding credits, and real money $0.01 including credits. **Any alert from the second one means a card is being charged: stop.** Budgets lag by hours.
  3. CostGuard in code (`services/pipeline/thodasa/cost_guard.py`): cache by file hash (repeat demo runs cost $0), reject over 180 s or 100 MB, daily and monthly caps, 2 attempts per asset, kill switch, idempotent job names.
  4. Bedrock is off by default: `AI_ENABLED=false` and no role can call a model unless the stack is deployed with `-c enableAi=true` (tested). Turning it on is a team decision.
  5. IAM deny on `transcribe:StartCallAnalyticsJob`, `StartMedicalTranscriptionJob`, `CreateLanguageModel`, `StartStreamTranscription`, `bedrock:CreateProvisionedModelThroughput` (tested).
  6. No EC2, NAT Gateway, SageMaker, OpenSearch, RDS (tested: the template contains none).
- After day 1, open Billing > Bills and confirm net charges and tax are 0. GST treatment of credit-covered usage on AWS India accounts is unverified.
- Tear the stack down after judging: `cdk destroy` (buckets are set to auto-delete).

## Cost per quest (estimate, not measured)
Transcribe: ~$0.005 for a 50 s clip. Nova: a few thousand tokens, well under a cent. Polly: fractions of a cent. **No quest has been forged on AWS yet, so the Under the Hood drawer shows "none" instead of a number.**
