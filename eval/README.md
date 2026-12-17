# Evaluation labels

Nothing in this folder is a result yet. The accuracy numbers in the write-up must come from clips the team
filmed, labelled by a person who speaks Hindi, **before** looking at what the detector says.

How to label one clip (about 20 minutes per minute of footage):

1. Copy `labels/TEMPLATE.labels.json` to `labels/<videoId>.labels.json`.
2. Play the clip. For every vague phrase you hear ("thoda sa", "chutki bhar", "jab tak rang na badle"...), add a `cues`
   entry with the lexicon `cueId` (see `services/pipeline/thodasa/lexicon.py`) and start/end seconds.
   If a vague amount is NOT in the lexicon, label it anyway with `"cueId": "unlisted"`. That is how the report counts what the lexicon misses and how much the suggester flags.
3. For each, add an `alignments` entry: `matched` with the seconds your eyes saw the hands doing it, or `speech_only`
   if her hands did nothing you could point to.
4. Optionally type `referenceTranscript` to measure word error rate.
5. Run `python scripts/evaluate.py eval/labels/<videoId>.labels.json <transcript.json> [--events events.json]`.
6. Paste the Markdown table into `docs/verification-log.md`. Report the numbers as they come out. Do not edit the
   lexicon to fix a miss and then re-score the same clip: label a new clip instead.

`claimable` in the report is only true for `hand_labelled` sets with 20 or more cues. Anything smaller is an
anecdote and the write-up should call it one.
