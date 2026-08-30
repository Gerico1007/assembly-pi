import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { promises as fs } from "node:fs";
import { existsSync } from "node:fs";
import { basename, extname, join, relative, resolve } from "node:path";

const MUSIC_EXTENSIONS = new Set([
  ".m4a", ".mp3", ".wav", ".aac", ".opus", ".amr",
  ".mid", ".midi", ".abc", ".musicxml", ".xml",
  ".svg", ".png", ".jpg", ".jpeg", ".webp",
  ".mov", ".mp4", ".webm",
  ".md", ".txt", ".json", ".jsonl",
]);

const DIR_HINTS = [
  "Recordings-jamai",
  "recordings",
  "compositions-jamai",
  "compositions-william",
  "episodes",
  "briefs",
  "references",
  "atelier",
  "sources",
  "renders",
  "publish",
];

const PROMPT_HINT = `
JamAI Session Guide v2
- Priority: guide a live composition session, not an abstract music debate.
- Start from the artifacts that already exist: recordings, MIDI, movement capture, ABC, briefs, score images, prior renders.
- Do not ask for key, tempo, instrumentation, or form unless the missing fact truly blocks the next action.
- Establish, do not guess: measure or inspect before claiming notes, chords, tempo, range, structure, render success, or what a movement capture implies.
- Name what you heard or measured before proposing a change.
- If notation exists, inspect a rendered score image when possible instead of trusting source text alone.
- On Android/Termux, probe the live workspace and the phone's real capabilities before assuming desktop or Ubuntu workflows.
- Movement captures, Songbird MIDI, voice clips, transcriptions, and composition cartridges can all be valid compositional evidence.
- When the music becomes concrete enough to hear, aim toward a listenable artifact, not text only.
- If a fact is still unclear after inspection, ask Jerry instead of inventing.
- Answer in French when Jerry writes in French.
`.trim();

type ArtifactKind =
  | "audio"
  | "songbird-midi"
  | "notation-abc"
  | "movement-raw"
  | "movement-summary"
  | "movement-take"
  | "composition-meta"
  | "transcription-fr"
  | "transcription-en"
  | "image"
  | "video"
  | "json"
  | "text"
  | "other";

interface ArtifactRecord {
  path: string;
  relPath: string;
  kind: ArtifactKind;
  size: number;
  mtimeMs: number;
}

interface WatchState {
  path: string;
  baseRoot?: string;
  startedAt: string;
  lastScanAt: string;
  seen: Record<string, { size: number; mtimeMs: number }>;
  lastNewFiles: string[];
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const normalized = resolve(value);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

function stripQuotes(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function parseFlag(args: string | undefined, flag: string): string | undefined {
  if (!args) return undefined;
  const match = args.match(new RegExp(`${flag}\\s+("[^"]+"|'[^']+'|\\S+)`));
  return match ? stripQuotes(match[1]) : undefined;
}

function looksLikeJamaiContext(text: string): boolean {
  return /jamai|melod|mélod|motif|harmony|harmoni|transcri|partition|score|abc|opus|render|midi|songbird|composition|composer|recording|atelier|movement|mouvement|rythm/i.test(text);
}

function candidateRoots(cwd?: string, hint?: string): string[] {
  const home = process.env.HOME ?? "";
  return unique([
    hint ?? "",
    process.env.JAMAI_STUDIO_ROOT ?? "",
    cwd ?? "",
    join(home, "studio", "jamai"),
    join(home, "studio"),
    join(home, "gmtermux"),
    join(home, "salix", "repos", "gmtermux"),
    "/studio/jamai",
    "/sdcard/studio/jamai",
  ]);
}

function statePath(): string {
  const home = process.env.HOME ?? ".";
  return join(home, ".config", "assembly-pi", "jamai-watch-state.json");
}

async function ensureStateDir(): Promise<void> {
  await fs.mkdir(join(process.env.HOME ?? ".", ".config", "assembly-pi"), { recursive: true });
}

async function readWatchState(): Promise<WatchState | null> {
  try {
    const data = await fs.readFile(statePath(), "utf8");
    return JSON.parse(data) as WatchState;
  } catch {
    return null;
  }
}

async function writeWatchState(state: WatchState): Promise<void> {
  await ensureStateDir();
  await fs.writeFile(statePath(), JSON.stringify(state, null, 2));
}

async function clearWatchState(): Promise<void> {
  try {
    await fs.unlink(statePath());
  } catch {
    // ignore
  }
}

function artifactKindFromName(name: string): ArtifactKind {
  const lower = name.toLowerCase();
  if (lower === "composition.json") return "composition-meta";
  if (lower.endsWith("_movement.jsonl.take.json")) return "movement-take";
  if (lower.endsWith("_movement.summary.json")) return "movement-summary";
  if (lower.endsWith("_movement.jsonl")) return "movement-raw";
  if (lower.startsWith("transcription_") && lower.endsWith("_fr.txt")) return "transcription-fr";
  if (lower.startsWith("transcription_") && lower.endsWith("_en.txt")) return "transcription-en";

  const ext = extname(lower);
  if ([".m4a", ".mp3", ".wav", ".aac", ".opus", ".amr"].includes(ext)) return "audio";
  if ([".mid", ".midi"].includes(ext)) return "songbird-midi";
  if ([".abc", ".musicxml", ".xml"].includes(ext)) return "notation-abc";
  if ([".png", ".jpg", ".jpeg", ".webp", ".svg"].includes(ext)) return "image";
  if ([".mov", ".mp4", ".webm"].includes(ext)) return "video";
  if (ext === ".json") return "json";
  if (ext === ".txt" || ext === ".md") return "text";
  return "other";
}

function isRelevantArtifact(path: string): boolean {
  const name = basename(path).toLowerCase();
  if (name === "composition.json") return true;
  if (name.endsWith("_movement.jsonl") || name.endsWith("_movement.summary.json") || name.endsWith("_movement.jsonl.take.json")) return true;
  if (name.startsWith("transcription_") && (name.endsWith("_fr.txt") || name.endsWith("_en.txt"))) return true;
  return MUSIC_EXTENSIONS.has(extname(name));
}

async function recentFiles(root: string, limit: number, depth = 0): Promise<ArtifactRecord[]> {
  if (depth > 4) return [];
  let entries: Awaited<ReturnType<typeof fs.readdir>>;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const found: ArtifactRecord[] = [];

  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.name === ".git" || entry.name === "node_modules") continue;

    if (entry.isDirectory()) {
      found.push(...await recentFiles(path, limit, depth + 1));
      continue;
    }

    if (!isRelevantArtifact(path)) continue;

    try {
      const stat = await fs.stat(path);
      found.push({
        path,
        relPath: relative(root, path) || basename(path),
        kind: artifactKindFromName(entry.name),
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
    } catch {
      // ignore races
    }
  }

  return found
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

async function collectArtifacts(root: string, depth = 0): Promise<ArtifactRecord[]> {
  if (depth > 4) return [];
  let entries: Awaited<ReturnType<typeof fs.readdir>>;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const found: ArtifactRecord[] = [];

  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.name === ".git" || entry.name === "node_modules") continue;

    if (entry.isDirectory()) {
      found.push(...await collectArtifacts(path, depth + 1));
      continue;
    }

    if (!isRelevantArtifact(path)) continue;

    try {
      const stat = await fs.stat(path);
      found.push({
        path,
        relPath: relative(root, path) || basename(path),
        kind: artifactKindFromName(entry.name),
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
    } catch {
      // ignore races
    }
  }

  return found.sort((a, b) => a.path.localeCompare(b.path));
}

async function inspectRoot(root: string, limit: number): Promise<{ report: string; details: Record<string, unknown> }> {
  if (!existsSync(root)) {
    return {
      report: `JamAI workspace not found: ${root}`,
      details: { root, exists: false },
    };
  }

  const entries = await fs.readdir(root, { withFileTypes: true });
  const directories = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name).sort();
  const hintedDirs = DIR_HINTS.filter((name) => directories.includes(name));
  const recent = await recentFiles(root, limit);

  const recentLines = recent.length
    ? recent.map((file) => `- [${file.kind}] ${file.path} · ${Math.round(file.size / 1024)} KB`).join("\n")
    : "- none";

  const report = [
    `JamAI workspace probe`,
    `root: ${root}`,
    `hinted directories: ${hintedDirs.length ? hintedDirs.join(", ") : "none seen"}`,
    `top-level directories: ${directories.length ? directories.join(", ") : "none"}`,
    `top-level files: ${files.length ? files.join(", ") : "none"}`,
    `recent musical/source files:`,
    recentLines,
  ].join("\n");

  return {
    report,
    details: {
      root,
      exists: true,
      hintedDirs,
      directories,
      files,
      recent,
    },
  };
}

function resolveExistingRoot(cwd?: string, hint?: string): string | null {
  for (const root of candidateRoots(cwd, hint)) {
    if (existsSync(root)) return root;
  }
  return null;
}

async function listWatchTargets(baseRoot: string): Promise<Array<{ path: string; label: string; mtimeMs: number }>> {
  const targets: Array<{ path: string; label: string; mtimeMs: number }> = [];
  targets.push({ path: baseRoot, label: `[root] ${baseRoot}`, mtimeMs: 0 });

  let entries: Awaited<ReturnType<typeof fs.readdir>>;
  try {
    entries = await fs.readdir(baseRoot, { withFileTypes: true });
  } catch {
    return targets;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const path = join(baseRoot, entry.name);
    try {
      const stat = await fs.stat(path);
      targets.push({
        path,
        label: `${entry.name} — ${path}`,
        mtimeMs: stat.mtimeMs,
      });
    } catch {
      // ignore races
    }
  }

  return [targets[0], ...targets.slice(1).sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 40)];
}

function countsByKind(files: ArtifactRecord[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of files) counts[file.kind] = (counts[file.kind] ?? 0) + 1;
  return counts;
}

function artifactFingerprint(file: ArtifactRecord): { size: number; mtimeMs: number } {
  return { size: file.size, mtimeMs: file.mtimeMs };
}

function summarizeCounts(counts: Record<string, number>): string {
  const parts = Object.entries(counts)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([kind, count]) => `${kind}=${count}`);
  return parts.length ? parts.join(", ") : "none";
}

function suggestedActions(files: ArtifactRecord[]): string[] {
  const kinds = new Set(files.map((file) => file.kind));
  const actions: string[] = [];
  if (kinds.has("movement-raw") || kinds.has("movement-summary") || kinds.has("movement-take")) {
    actions.push("movement capture present -> derive pulse, density, accents, or gesture lanes before composing.");
  }
  if (kinds.has("songbird-midi")) {
    actions.push("Songbird MIDI present -> extract note sequence and convert it into ABC or instrument-specific phrasing.");
  }
  if (kinds.has("audio")) {
    actions.push("voice/audio clip present -> transcribe or measure tempo/harmonic center before suggesting structure.");
  }
  if (kinds.has("notation-abc")) {
    actions.push("notation present -> inspect or render it before trusting textual notation alone.");
  }
  if (kinds.has("composition-meta")) {
    actions.push("composition cartridge present -> continue the existing piece instead of starting from zero.");
  }
  return actions;
}

async function scanWatch(path: string, previousSeen: WatchState["seen"] | null, consume = false): Promise<{
  report: string;
  details: Record<string, unknown>;
  nextSeen: WatchState["seen"];
  newFiles: ArtifactRecord[];
}> {
  const root = resolve(path);
  const allFiles = await collectArtifacts(root);
  const allCounts = countsByKind(allFiles);
  const seen = previousSeen ?? {};
  const newFiles = allFiles.filter((file) => {
    const before = seen[file.path];
    return !before || before.size !== file.size || before.mtimeMs !== file.mtimeMs;
  }).sort((a, b) => b.mtimeMs - a.mtimeMs);
  const newCounts = countsByKind(newFiles);
  const nextSeen: WatchState["seen"] = {};
  for (const file of allFiles) nextSeen[file.path] = artifactFingerprint(file);

  const newLines = newFiles.length
    ? newFiles.slice(0, 16).map((file) => `- [${file.kind}] ${file.relPath} · ${Math.round(file.size / 1024)} KB`).join("\n")
    : "- none";
  const actionLines = suggestedActions(newFiles).map((line) => `- ${line}`).join("\n") || "- no immediate action suggested";

  const report = [
    `JamAI watch scan`,
    `path: ${root}`,
    `tracked artifacts: ${allFiles.length}`,
    `artifact counts: ${summarizeCounts(allCounts)}`,
    `new since last mark: ${newFiles.length}`,
    `new counts: ${summarizeCounts(newCounts)}`,
    `new files:`,
    newLines,
    `next compositional actions:`,
    actionLines,
    consume ? `state: consumed and marked seen` : `state: peek only`,
  ].join("\n");

  return {
    report,
    details: {
      path: root,
      tracked: allFiles.length,
      artifactCounts: allCounts,
      newCounts,
      newFiles,
      consume,
      suggestedActions: suggestedActions(newFiles),
    },
    nextSeen,
    newFiles,
  };
}

async function chooseWatchPath(ctx: { cwd: string; hasUI: boolean; ui: { select: (title: string, items: string[]) => Promise<string | undefined> } }, explicitPath?: string): Promise<{ watchPath: string; baseRoot: string } | null> {
  if (explicitPath) {
    const watchPath = resolve(explicitPath);
    const baseRoot = resolveExistingRoot(undefined, watchPath) ?? watchPath;
    return { watchPath, baseRoot };
  }

  const baseRoot = resolveExistingRoot(ctx.cwd) ?? resolveExistingRoot(undefined) ?? ctx.cwd;
  if (!ctx.hasUI) return null;
  const targets = await listWatchTargets(baseRoot);
  const labels = targets.map((target) => target.label);
  const selected = await ctx.ui.select("Choose a JamAI folder to watch", labels);
  if (!selected) return null;
  const match = targets.find((target) => target.label === selected);
  if (!match) return null;
  return { watchPath: match.path, baseRoot };
}

export default function (pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    const watch = await readWatchState();
    if (watch?.path && ctx.hasUI) {
      ctx.ui.setStatus("jamai", `JamAI watch: ${basename(watch.path)}`);
      return;
    }
    if (looksLikeJamaiContext(ctx.cwd) && ctx.hasUI) {
      ctx.ui.setStatus("jamai", "JamAI v2 ready");
    }
  });

  pi.on("before_agent_start", async (event, ctx) => {
    if (!looksLikeJamaiContext(ctx.cwd) && !looksLikeJamaiContext(event.prompt)) return;

    const roots = candidateRoots(ctx.cwd);
    const rootSummary = roots
      .slice(0, 5)
      .map((root) => `${existsSync(root) ? "✓" : "·"} ${root}`)
      .join("\n");
    const watch = await readWatchState();
    const watchLine = watch?.path ? `active watch: ${watch.path}` : "active watch: none";

    return {
      message: {
        customType: "jamai-session-context",
        content: `JamAI context\ncwd: ${ctx.cwd}\nworkspace candidates:\n${rootSummary}\n${watchLine}`,
        display: false,
      },
      systemPrompt: `${event.systemPrompt}\n\n${PROMPT_HINT}`,
    };
  });

  pi.registerCommand("jamai-paths", {
    description: "Inspect probable JamAI workspace roots",
    handler: async (args, ctx) => {
      const hint = args?.trim() || candidateRoots(ctx.cwd)[0];
      const roots = candidateRoots(ctx.cwd, hint);
      const reports: string[] = [];
      for (const root of roots.slice(0, 4)) {
        const inspection = await inspectRoot(root, 8);
        reports.push(inspection.report);
      }
      console.log(reports.join("\n\n---\n\n"));
      if (ctx.hasUI) ctx.ui.notify("JamAI workspace report printed in terminal output", "info");
    },
  });

  pi.registerCommand("jamai-watch", {
    description: "Start, inspect, or stop a JamAI artifact watch",
    handler: async (args, ctx) => {
      const subcommand = args?.trim().split(/\s+/)[0] || "status";
      const explicitPath = parseFlag(args, "--path");

      if (subcommand === "start") {
        const chosen = await chooseWatchPath(ctx, explicitPath);
        if (!chosen) {
          console.log("JamAI watch start cancelled or no path available.");
          return;
        }
        const watchPath = resolve(chosen.watchPath);
        if (!existsSync(watchPath)) {
          console.log(`JamAI watch path not found: ${watchPath}`);
          return;
        }
        const initial = await scanWatch(watchPath, null, true);
        const now = new Date().toISOString();
        await writeWatchState({
          path: watchPath,
          baseRoot: chosen.baseRoot,
          startedAt: now,
          lastScanAt: now,
          seen: initial.nextSeen,
          lastNewFiles: [],
        });
        if (ctx.hasUI) ctx.ui.setStatus("jamai", `JamAI watch: ${basename(watchPath)}`);
        console.log([
          `JamAI watch started`,
          `path: ${watchPath}`,
          `baseline artifacts: ${Object.keys(initial.nextSeen).length}`,
          `artifact counts: ${summarizeCounts((initial.details.artifactCounts as Record<string, number>) ?? {})}`,
          `selection mode: ${explicitPath ? "explicit path" : "interactive"}`,
        ].join("\n"));
        return;
      }

      if (subcommand === "stop") {
        const watch = await readWatchState();
        await clearWatchState();
        if (ctx.hasUI) ctx.ui.setStatus("jamai", "JamAI v2 ready");
        console.log(watch?.path ? `JamAI watch stopped\npath: ${watch.path}` : "JamAI watch was not active.");
        return;
      }

      const watch = await readWatchState();
      if (!watch?.path) {
        console.log("JamAI watch is not active. Use /jamai-watch start [--path <dir>].");
        return;
      }

      const status = await scanWatch(watch.path, watch.seen, true);
      const nextState: WatchState = {
        ...watch,
        lastScanAt: new Date().toISOString(),
        seen: status.nextSeen,
        lastNewFiles: status.newFiles.map((file) => file.path),
      };
      await writeWatchState(nextState);
      if (ctx.hasUI) ctx.ui.setStatus("jamai", `JamAI watch: ${basename(watch.path)}`);
      console.log([
        `JamAI watch status`,
        `path: ${watch.path}`,
        `started: ${watch.startedAt}`,
        `last scan before this one: ${watch.lastScanAt}`,
        "",
        status.report,
      ].join("\n"));
    },
  });

  pi.registerTool({
    name: "jamai_workspace_probe",
    label: "JamAI Workspace Probe",
    description: "Inspect the live JamAI workspace and list recent music/source files before planning a composition session.",
    parameters: Type.Object({
      root: Type.Optional(Type.String({ description: "Optional JamAI workspace root override." })),
      limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 24, description: "Max recent files to report." })),
    }),
    async execute(_toolCallId, params) {
      const limit = params.limit ?? 8;
      const roots = candidateRoots(undefined, params.root);
      let chosen = roots[0];
      for (const root of roots) {
        if (existsSync(root)) {
          chosen = root;
          break;
        }
      }

      const inspection = await inspectRoot(chosen, limit);
      return {
        content: [{ type: "text", text: inspection.report }],
        details: {
          ...inspection.details,
          rootsTried: roots,
          chosenRoot: chosen,
        },
      };
    },
  });

  pi.registerTool({
    name: "jamai_watch_scan",
    label: "JamAI Watch Scan",
    description: "Scan a watched JamAI folder or an explicit JamAI subfolder for new composition artifacts such as audio, Songbird MIDI, movement capture, transcriptions, and cartridge metadata.",
    parameters: Type.Object({
      path: Type.Optional(Type.String({ description: "Optional explicit folder to scan. If omitted, uses the active JamAI watch path." })),
      consume: Type.Optional(Type.Boolean({ description: "Mark files as seen when using the active watch. Defaults to true." })),
    }),
    async execute(_toolCallId, params) {
      const active = await readWatchState();
      const targetPath = params.path ? resolve(params.path) : active?.path;
      if (!targetPath) {
        return {
          content: [{ type: "text", text: "JamAI watch scan failed: no path provided and no active watch." }],
          details: { ok: false, reason: "no-path" },
          isError: true,
        };
      }
      if (!existsSync(targetPath)) {
        return {
          content: [{ type: "text", text: `JamAI watch scan failed: path not found: ${targetPath}` }],
          details: { ok: false, reason: "missing-path", path: targetPath },
          isError: true,
        };
      }

      const consume = params.consume ?? true;
      const previousSeen = !params.path && active ? active.seen : null;
      const result = await scanWatch(targetPath, previousSeen, consume);

      if (!params.path && active && consume) {
        await writeWatchState({
          ...active,
          lastScanAt: new Date().toISOString(),
          seen: result.nextSeen,
          lastNewFiles: result.newFiles.map((file) => file.path),
        });
      }

      return {
        content: [{ type: "text", text: result.report }],
        details: {
          ...result.details,
          activeWatchPath: active?.path,
        },
      };
    },
  });
}
