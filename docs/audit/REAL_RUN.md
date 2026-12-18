# Real-clip run: from your existing Transcribe job to frames in the app

Goal: the quest for the 59.2 s clip, built on this machine from its real transcript, shown in the app with the real video frame and her voice at each step. **No new AWS job, no Bedrock, no spend.** The only AWS step is downloading a file you already paid for.

What this proves, and what it does not:
- Proves: the real transcript's timings put each step on the right moment of the real video (you can see it).
- Does not prove: that any amount is right (every amount is an AI estimate from her words and a typical reading), or that anything understood the video (no model read it; the captions say "where she said it (the video was not read)").

> Shortcut: once step 1 is done and the labels exist, `python scripts/real_run.py` does step 2 and the scoring in one go. `python scripts/real_run.py --check` lists what is missing.

## Steps
1. **Get the transcript** (you run this; it reads your account, it changes nothing). The Transcribe job for `uploads/team1/dadi-clip1.mp4` ran on 17 Dec. In the Transcribe console, open that job and use *Download transcript*, or:
   ```powershell
   aws transcribe list-transcription-jobs --max-results 5
   aws transcribe get-transcription-job --transcription-job-name <JOB NAME>   # TranscriptFileUri is the file
   ```
   Save the JSON as `uploads\real\transcribe.json`. `uploads\` is git-ignored: it holds the family's words and must never be committed.
2. **Build the quest locally:**
   ```powershell
   python scripts/forge_real.py --transcribe-json uploads/real/transcribe.json --video uploads/MicrosoftTeams-video.mp4 --title "Dadi's gajar halwa" --quest-id real-clip
   ```
   Read the printout. It lists each step with the second the app will show, warns if the transcript and the video do not match, and lists every amount as an AI estimate with its confidence.
3. **See it:** run the sandbox (`cd apps/web; npm run dev`), open Review, open *Have a quest file from the pipeline? Load it here*, choose `uploads\real\real-clip.quest.json`, then press *Show my video here* and choose the same clip. Both stay in the tab; a reload brings the sample back.
4. **Find the carrots cue.** The step where she says to keep stirring until the colour changes should show the carrots at about 17 to 22 s of the video (my frame grab). If the frame is wrong, the transcript's segment timing is off: note the step and the true second. That is exactly the measurement `eval/harness` wants (`alignment_error`).
5. **Label it** for the evaluation: copy `eval/harness/groundtruth.TEMPLATE.json`, use `python eval/harness/contact_sheet.py uploads/MicrosoftTeams-video.mp4 sheet.jpg 3 10 17 24 31 38 45 52` to read off times, and fill in what you saw and heard. Then step 4's errors become numbers.

## Known limits of this run
- Levels follow Transcribe's segment breaks, so a sentence can split across two steps (`docs/verification-log.md`, observed on this clip). Edit the wording in Review before filming.
- Whisper as a local alternative to Transcribe exists in the working tree (`services/pipeline/thodasa/whisper_backend.py`, uncommitted, never run on real audio) but needs `pip install faster-whisper` and a model download. I did not install it.
- The wiring was checked with a **synthetic** Transcribe-shaped file built from the scripted sample, not with her speech. Her real transcript has not been read by this tooling.
