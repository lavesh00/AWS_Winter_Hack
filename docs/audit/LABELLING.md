# Labelling the real clip

A first draft of the labels for the 59.2 s clip exists at `uploads/real/dadi-clip1.groundtruth.draft.json` (git-ignored: it describes the family's private video). It was made **from the video frames only, by an assistant, with no audio**. It is a head start, not ground truth, and the harness will not call anything claimable until a person changes `provenance` to `hand_labelled`.

## What the draft already has (read off frames 0.5 to 2 s apart, so times can be off by about 0.5 s)
- Three ingredients with the second each goes in: ghee (about 3.2 s), grated carrots (8.5 s), milk (22.8 s).
- Three things seen but not identified, kept out of the scored list under `unconfirmed`: white crystals from a steel bowl at 31 s (very likely sugar), a small pinch from a glass bowl at 39 s, white crumbly flakes by hand at 52 s (possibly khoya).
- Eight steps with start and end seconds, and one cue taken from the frames, not from speech: the carrots change from raw pink-red to a softer orange-red at about 21 s, just before the milk arrives at 22.7 s.

## What only a person can add (about 20 minutes)
1. Listen and type `referenceTranscript` as said (word error rate needs it).
2. For each ingredient set `quantityKind` (`explicit` if she says a number or unit, `gesture` if she says thoda sa, chutki bhar and the like) and `spokenPhrase`.
3. Explicit amounts: `quantity` `{value, unit}`. **Gesture amounts: pour or weigh that same amount and set `measuredMl`.** One real measurement is worth more than any estimate.
4. Move each `unconfirmed` item into `ingredients` once you know what it is, or delete it.
5. Check each time against the video. Add the cues she actually says.
6. Set `provenance` to `hand_labelled` and put your initials in `labeller`. Two more clips are needed before the report calls a result claimable.

Then, with a quest built by `scripts/forge_real.py` (see `REAL_RUN.md`):
```powershell
python eval/harness/run_eval.py --truth uploads/real/dadi-clip1.groundtruth.draft.json --arm transcript_only=dadi-clip1:uploads/real/real-clip.quest.json --md uploads/real/report.md
```
