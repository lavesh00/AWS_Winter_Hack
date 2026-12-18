# Evaluation harness

Measures a Thoda Sa system against hand-made ground truth. **There are no results in this repo yet**: the harness exists, its metrics are unit-tested
against hand-computed values, and the ground truth has to come from a person who watched and listened to a real clip.

```powershell
cd eval/harness
python -m pytest -q                                   # 14 tests on the metrics and the report
python run_eval.py --truth gt/clip1.groundtruth.json `
   --arm transcript_only=clip1:preds/a.json --arm transcript_vision=clip1:preds/b.json --arm with_verifier=clip1:preds/c.json `
   --md report.md --json report.json
python contact_sheet.py clip.mp4 sheet.jpg 3 10 17 24      # frames at those seconds, to help you read off times
```

## What to label (about 20 minutes per minute of footage)
Copy `groundtruth.TEMPLATE.json` and fill it in for 3 to 5 clips (the report refuses "claimable" below 3, or if `provenance` is not `hand_labelled`).
For **at least one clip**, measure a "thoda sa" on camera: pour it into a measuring jug or weigh it, and write `measuredMl`. That single number is the only
real ground truth for the hard part of the problem. Label before you look at what the system says.

`provenance` values: `hand_labelled` (a person watched and listened; the only value that can ever be claimable), `assistant_draft` (a head start made from frames, needs review), `synthetic` (tests). Anything else is never claimable.

## Metric definitions (what `metrics.py` computes)
| Metric | Definition |
|---|---|
| Ingredient precision / recall | Set match on normalised names (`carrots`=`gajar`, `milk`=`doodh`...). Missed and extra names are listed. |
| Quantity, exact | Same unit and same value as the label. Only over amounts the system **answered**. |
| Quantity, within 25% | `abs(pred_ml - true_ml) <= 0.25 * true_ml`. True ml is `measuredMl` if given, else the labelled quantity converted (tbsp 15 ml, tsp 5 ml, katori = `katoriMl`, default 150). Reported **separately** for `explicit` ("ek katori") and `gesture` ("thoda sa") amounts, and also over all truth with an abstention counted as a miss. |
| Step order | Predicted steps are paired one-to-one with truth steps by time overlap (or word overlap if there are no times); Kendall tau-a over the matched pairs, with the matched count. |
| Cue recall | Of the cues that matter (`steps[].cues`), the fraction **captured** (shares at least 30% of its words, or shares a word and lies within 5 s; time alone never counts) and the fraction captured **on the correct step**. |
| Alignment error | Seconds between the moment the system claims (`claimedAtS`) and the moment a person saw it (`atS`), matched by ingredient. Median, nearest-rank p90, max, n. With n under 10 the p90 is just the maximum. |
| Hallucination rate | Of claims a person audited (`claims[].supported` true/false), the fraction unsupported by the transcript or a frame. Unaudited claims are counted separately, never treated as clean. |
| Abstention calibration | Coverage = answered / all. Accuracy when answered vs accuracy **if forced** on the amounts the system flagged unsure. "Unsure" is informative only if the second is clearly lower. For the app, `low` confidence is treated as unsure (`adapt_quest.py`). |
| WER | Word error rate against `referenceTranscript` after lower-casing and stripping punctuation and the danda. Latency and cost come from the run, not from here. |

Every rate is printed as `rate (k/n, 95% Wilson interval)`. Three clips give intervals wider than 0.5: say so.

## The three arms (the ablation)
`transcript_only` (the estimator with no video hints), `transcript_vision` (plus the Nova `amountHint`s), `with_verifier` (plus a second pass that challenges every quantity).
Produce each arm's quest or prediction, then pass all three to `run_eval.py`. If `transcript_vision` does not beat `transcript_only` on the **gesture** rows, vision is not helping on the hard part.
Today only `transcript_only` can run: Bedrock is blocked on the account (`docs/stillleft.md`).
