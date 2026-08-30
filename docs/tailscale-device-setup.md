# assembly-pi on any Tailscale / Termux device

This repo already exposes its pi resources as a package:

- extension: `.pi/extensions/jamai-session-guide.ts`
- skill: `.pi/skills/jamai-session-v1/SKILL.md`
- manifest export: `package.json` → `pi.extensions` / `pi.skills`

That means the extension is "published" to pi by installing this repo as a package:

```bash
pi install https://github.com/Gerico1007/assembly-pi
```

## Recommended per-device recipe

### 1) Prepare the device

On a fresh Android / Termux device:

1. install Termux from F-Droid
2. install Termux:API
3. optionally install Tailscale and join your own tailnet
4. install the base packages you need

```bash
pkg install -y git nodejs tmux termux-api
```

### 2) Clone the repos you want locally

```bash
cd ~
git clone https://github.com/Gerico1007/assembly-pi
git clone https://github.com/Gerico1007/gmtermux
```

Use `gmtermux` when the extension needs the G.Music workspace / portal context.

Repo: `https://github.com/Gerico1007/gmtermux`

### 3) Point the extension at the real workspace

`assembly-pi` first checks `JAMAI_STUDIO_ROOT`.
If that is not set, it now also probes:

- `~/gmtermux`
- `~/salix/repos/gmtermux`
- `~/studio/jamai`
- `/studio/jamai`
- `/sdcard/studio/jamai`

Best practice is to set the root explicitly:

```bash
mkdir -p ~/.config/assembly-pi
printf 'JAMAI_STUDIO_ROOT=%s\n' "$HOME/gmtermux" > ~/.config/assembly-pi/env
printf 'GROQ_API_KEY=%s\n' 'your_groq_key_here' >> ~/.config/assembly-pi/env
chmod 600 ~/.config/assembly-pi/env
```

If you prefer a project-local file, `.env` in the repo root is also loaded.

### 4) Install dependencies and the pi package

```bash
cd ~/assembly-pi
npm install
pi install https://github.com/Gerico1007/assembly-pi
```

For local testing from the clone instead of the GitHub URL:

```bash
pi install ~/assembly-pi
```

For one-run testing only:

```bash
pi -e ~/assembly-pi
```

### 5) Run the stack

```bash
cd ~/assembly-pi
npm run dev
```

Or tmux split stack:

```bash
cd ~/assembly-pi
./scripts/start-stack-tmux.sh
tmux attach -t assembly-pi-stack
```

## Notes

- `pi install` from URL is the cross-device distribution path.
- local `.pi/extensions/` is the authoring path inside this repo.
- after editing the extension locally, use `/reload` in pi to hot-reload project resources.
- if a device only needs the extension behavior, `gmtermux` is optional; if it needs the live workspace conventions, clone it and set `JAMAI_STUDIO_ROOT`.
