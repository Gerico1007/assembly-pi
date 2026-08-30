# assembly-pi

Terminal-first voice UI around Pi for Termux.

## Pi package: JamAI session guidance v1

This repository now also works as a **pi package installable by URL**.

Install from git/url:

```bash
pi install https://github.com/Gerico1007/assembly-pi
```

Or for one-run testing:

```bash
pi -e https://github.com/Gerico1007/assembly-pi
```

Bundled pi resources:
- `.pi/extensions/jamai-session-guide.ts`
- `.pi/skills/jamai-session-v1/SKILL.md`

What the first extension does:
- detects likely JamAI composition context from the live cwd or prompt
- injects JamAI session guidance for composition-first behavior
- adds `jamai_workspace_probe` so the agent can inspect a live music workspace before planning
- adds `/jamai-paths` to inspect probable JamAI roots manually

Android deployment note:
- the extension prefers `JAMAI_STUDIO_ROOT`
- otherwise it probes `~/gmtermux`, `~/salix/repos/gmtermux`, then `/studio/jamai`
- this is intended to adapt to Abies/Termux layouts instead of assuming desktop paths
- see `docs/tailscale-device-setup.md` for a repeatable per-device setup

## Any Tailscale device setup

If this should work on any Termux node in the tailnet, use this order:

1. install Termux prerequisites (`git`, `nodejs`, `tmux`, `termux-api`)
2. clone `assembly-pi`
3. if the extension needs G.Music portal/workspace context, also clone [`gmtermux`](https://github.com/Gerico1007/gmtermux)
4. set `JAMAI_STUDIO_ROOT` to the live workspace root
5. install the pi package from URL or local path

Quick path:

```bash
pkg install -y git nodejs
cd ~
git clone https://github.com/Gerico1007/assembly-pi
git clone https://github.com/Gerico1007/gmtermux
mkdir -p ~/.config/assembly-pi
printf 'JAMAI_STUDIO_ROOT=%s\n' "$HOME/gmtermux" >> ~/.config/assembly-pi/env
cd ~/assembly-pi
npm install
pi install https://github.com/Gerico1007/assembly-pi
```

For the full device recipe, see `docs/tailscale-device-setup.md`.

## Groq voice transcription setup

Voice transcription now uses Groq Whisper instead of Android `termux-speech-to-text`.

Create a local env file:

```bash
mkdir -p ~/.config/assembly-pi
printf 'GROQ_API_KEY=your_groq_key_here\n' > ~/.config/assembly-pi/env
chmod 600 ~/.config/assembly-pi/env
```

Optional model/voice overrides:

```bash
printf 'GROQ_STT_MODEL=whisper-large-v3-turbo\n' >> ~/.config/assembly-pi/env
printf 'EDGE_TTS_VOICE=en-US-AriaNeural\n' >> ~/.config/assembly-pi/env
```

## Run

Foreground backend:

```bash
npm install
npm run dev
```

Recommended picker flow: choose which saved Pi session to continue, then open backend + GUI panes:

```bash
cd ~/assembly-pi
./scripts/start-stack-session-picker.sh
tmux attach -t assembly-pi-stack
```

Press `Enter` at the picker for the latest session, choose a number, paste a session ID prefix, or paste a `.jsonl` session path.

Direct split tmux stack without picking a session is also available:

```bash
cd ~/assembly-pi
./scripts/start-stack-tmux.sh
tmux attach -t assembly-pi-stack
```

Install Android shortcut for the split stack:

```bash
cd ~/assembly-pi
./scripts/install-stack-shortcut.sh
```

Then launch `assembly-pi-stack` from Termux:Widget/shortcut.

To launch the backend against an exact session file from another script:

```bash
cd ~/assembly-pi
ASSEMBLY_PI_SESSION="$HOME/.pi/agent/sessions/.../session.jsonl" npm run dev
```

Backend-only tmux mode is also available:

```bash
cd ~/assembly-pi
./scripts/start-backend-tmux.sh
tmux attach -t assembly-pi
```

Detach from tmux without killing it: `Ctrl+b`, then `d`.

## Clickable Android GUI

This uses the same `termuxgui` approach as `~/gui-game.py`.

Start the terminal backend first, preferably with the split stack:

```bash
cd ~/assembly-pi
./scripts/start-stack-tmux.sh
```

Then launch the clickable GUI:

```bash
cd ~/assembly-pi
./scripts/assembly-pi-gui.py
```

The GUI now has two main actions plus utilities:

### Type → Pi

1. type in the prompt box
2. press `SEND TYPED PROMPT TO PI`
3. answer appears in the terminal/tmux backend

### Voice → Pi

1. press `🎙 VOICE ASK PI`
2. speak at your own pace; pauses are fine because audio is recorded locally
3. press it again
4. recorded audio is sent to Groq Whisper for transcription
5. transcript is sent automatically to Pi
6. answer appears in terminal/tmux backend

Utilities:

- `READ ANSWER`: speaks the latest Pi answer using Edge TTS when available, then espeak fallback
- `SUMMARY`: asks Pi to summarize the latest answer
- `SPEAK SUMMARY`: asks Pi for a short spoken summary and reads it aloud
- `SESSION HTML`: generates a mobile-friendly HTML visualization of the current Pi session at `/storage/emulated/0/Download/assembly-pi-session-visualization.html` on Android, with Termux/home fallbacks elsewhere
- `OPEN VISUALIZATION`: starts a local phone-only HTTP server when needed and opens `http://127.0.0.1:8765/assembly-pi-session-visualization.html` in Chrome/browser
- `SLASH CMDS`: lists local prompt-template and skill slash commands in the backend terminal
- `NEW SESSION`: starts a fresh Pi SDK session
- `CONTINUE`: reattaches to the latest saved Pi session for this project
- `CLEAR`: clears current transcript/answer view
- `QUIT BACKEND`: exits the running backend

### Slash commands

You can type slash commands directly in the GUI prompt box and press `SEND TYPED PROMPT TO PI`.

Examples:

```text
/skill:name do the thing
/my-template extra instructions
```

The `SLASH CMDS` button lists locally discoverable skills/templates. TUI-only Pi commands like `/settings` are not available in this custom GUI.

Optional GUI launcher shortcut:

```bash
cd ~/assembly-pi
./scripts/install-gui-shortcut.sh
```

## Android widget buttons

Install/update Termux:Widget shortcut buttons:

```bash
cd ~/assembly-pi
./scripts/install-widget-shortcuts.sh
```

Then add Termux:Widget shortcuts from the Android home screen.

Available buttons:

- `assembly-pi-record-toggle`: start/stop speech capture
- `assembly-pi-send`: send confirmed transcript to Pi
- `assembly-pi-clear`: clear/cancel
- `assembly-pi-speak`: speak answer
- `assembly-pi-quit`: quit app

The terminal app must be running (`npm run dev`) for the buttons to control it.

## Keys

- `R` / `Space`: start/stop one local recording, then transcribe with Groq
- `Enter`: send confirmed transcript
- `E`: edit transcript
- `S`: speak answer (TTS)
- `T`: toggle TTS OFF / MANUAL
- `X`: clear
- `Esc`: abort/cancel
- `↑` / `↓`: scroll
- `Ctrl+C`: quit

## What it does

1. captures speech with `termux-microphone-record`
2. transcribes the local recording with Groq Whisper using `GROQ_API_KEY`
3. shows the transcript before sending for keyboard/TUI flows, or sends automatically from `VOICE ASK PI`
4. sends it to Pi through the SDK transport
5. streams Pi’s response back into the terminal
6. optionally speaks the answer with Android/Edge TTS fallback paths
7. generates a Chrome-openable session visualization through a local `127.0.0.1:8765` HTTP URL

## Notes

- Pi transport uses `@earendil-works/pi-coding-agent` SDK.
- Recording primitives were verified separately with `termux-microphone-record`.
- Voice STT uses local Termux microphone recording plus Groq Whisper transcription.
