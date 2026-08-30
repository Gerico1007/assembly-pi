# JamAI v3 requirements from Abies `id-0003`

Grounding rule: this note is based on the observed artifact set and in-cartridge notes from:

- `abies:~/studio/jamai/id-0003/`
- especially `composition.json`
- `id-0003_session-annotation_260828.md`
- pitch-analysis artifacts
- Songbird MIDI analysis artifacts
- generated musical-draft artifacts

It is **not** a speculative product brief. It records what the v2 engagement actually taught.

## What happened in `id-0003`

The session did not stop at "watch a folder".

It used an active composition cartridge as a live workspace and wrote new artifacts back into it:

- source audio clips: `.m4a`
- transcriptions: `transcription_*_{FR,EN}.txt`
- Songbird evidence: `.mid`, `.notes.json`, MIDI analysis markdown
- direct waveform pitch analysis: `.csv`, `.json`, `.md`, extracted `.abc`, `.mid`, `.svg`, guide `.wav`
- JamAI-composed musical draft: `.md`, `.abc`, guide `.wav`
- support scripts used locally during the session
- session annotation / design memory
- updated `composition.json`

This means the real v2 behavior was already moving toward:

> **inspect evidence → generate meaningful analysis/creative artifacts → attach them back to the active cartridge**

not merely:

> watch path → list files

## The key shift for v3

`jamai-watch` cannot remain only a file watcher.

In `id-0003`, the meaningful unit was the **composition cartridge**.
The cartridge became:

- inbox
- evidence ledger
- artifact store
- composition state
- design memory

So v3 should treat the cartridge as the primary object.

## Observed artifact classes that v3 must understand

### 1. Source voice/audio
Examples:
- `260828152222.m4a`
- `260828155810.m4a`
- `260828162145.m4a`

v3 must treat these as raw source evidence, not as already-understood prompts.

### 2. Transcription artifacts
Examples:
- `transcription_260828152222_EN.txt`
- `transcription_260828152222_FR.txt`

v3 must recognize when a newly dropped audio prompt becomes actionable only after transcription arrives.

### 3. Songbird MIDI evidence
Examples:
- `260828165439.mid`
- `260828165439.notes.json`
- `260828165439_midi-note-analysis.md`

v3 must distinguish Songbird-derived note evidence from direct acoustic pitch extraction.

### 4. Direct waveform pitch analysis
Examples:
- `260828152222_vocal-pitch_rough.csv`
- `260828152222_vocal-pitch_rough-summary.json`
- `260828152222_vocal-pitch_rough-analysis.md`
- `260828152222_vocal-pitch_rough-extracted.abc`
- `260828152222_vocal-pitch_rough-extracted.mid`
- `260828152222_vocal-pitch_rough-extracted.svg`
- `260828152222_vocal-pitch_rough-extracted_guide.wav`
- `260828152222_vocal-pitch_UI_SUMMARY.txt`

v3 must expose this as a separate layer with method/confidence warnings.

### 5. JamAI-composed musical artifacts
Examples:
- `id-0003_first-recording_musical-draft.md`
- `id-0003_first-recording_musical-draft.abc`
- `id-0003_first-recording_musical-draft_guide.wav`

v3 must clearly label when a melody is composed from emotional/transcription evidence rather than extracted from sung pitch.

### 6. Session/design memory
Example:
- `id-0003_session-annotation_260828.md`

v3 should not lose this category. The session itself generated requirements for the next version.

## Source-labeling requirement

`id-0003` teaches that v3 must keep **three melody origins** distinct:

1. **JamAI-composed melody**
   - generated from text, structure, affect, or compositional reasoning
2. **Songbird MIDI extraction**
   - note events from a Songbird artifact
3. **Direct waveform pitch analysis**
   - note evidence measured from the audio waveform

These must not be collapsed into one generic “melody” label.

## Cartridge-attachment requirement

A major lesson written directly into `composition.json` and `id-0003_session-annotation_260828.md`:

> if JamAI creates meaningful analysis, draft notation, guide audio, summary, or references, it should attach that material back to the active composition cartridge automatically.

So v3 should default toward:

- updating `composition.json`
- adding references to generated artifacts
- making playable/listenable outputs visible in the cartridge
- preserving analysis outputs beside the source they interpret

## Visibility requirement

`id-0003` records a concrete UI failure:

- Jerry could not see the pitch analysis in the app

Therefore v3 must not only generate analysis; it must make sure the result is **visible in the cartridge/UI surface**.

At minimum, generated outputs should be representable in cartridge metadata as:

- playable/listenable assets
- readable analysis notes
- provenance-labeled references

## Watch semantics requirement

The session annotation records a semantic mismatch:

- the user expected the watch to help the agent “see what happened”
- the actual flow only reflected new files when a scan was triggered

Therefore v3 should define watch semantics explicitly around the cartridge:

- what counts as “new evidence”
- when scans happen
- whether the watch is passive, turn-triggered, or persistent
- what gets summarized automatically when evidence changes

## Prompt-ingestion requirement

`id-0003` also showed that a prompt may be embedded in a newly dropped audio clip and only become readable after transcription lands.

So v3 should support this pattern:

1. new audio appears
2. transcription appears later
3. watch recognizes the transcription as unlocking the prompt
4. agent can ingest and act on it as part of the cartridge history

## Android/Termux requirement

This work happened on Abies, so v3 must continue to assume:

- Android / Termux, not Ubuntu
- local workspace paths may differ from desktop history
- some heavyweight render/analysis steps may need capability checks first
- the live cartridge path is more authoritative than inherited desktop conventions

## Minimal v3 capability set implied by `id-0003`

v3 should be able to:

1. watch or inspect a chosen cartridge/subfolder
2. classify new evidence by artifact family
3. understand whether an artifact is:
   - source
   - transcription
   - extracted evidence
   - composed output
   - session/design memory
4. attach generated outputs back into the active cartridge
5. preserve provenance labels for melody origin
6. keep listenable artifacts visible/playable
7. summarize evidence changes in a musically meaningful way, not only as filenames

## Things `id-0003` argues against

v3 should avoid these defaults:

- treating watch as only a file inventory
- inventing melody before checking whether Jerry’s sung pitch can be analyzed
- collapsing Songbird MIDI and waveform pitch into one truth source
- leaving meaningful generated artifacts outside the cartridge
- hiding generated WAV/analysis outputs as side artifacts the user cannot find

## Desired v3 shape in one sentence

JamAI v3 should treat the active composition cartridge as a living evidence container that can ingest source drops, distinguish analysis from composition, attach new artifacts back into the piece, and keep provenance clear enough that Jerry can hear what came from him, what came from Songbird, and what JamAI truly composed.
