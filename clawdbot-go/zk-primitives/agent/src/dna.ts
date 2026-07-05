import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

export const CLAWD_DNA_FILE_NAMES = [
  "AGENTS.md",
  "BOOTSTRAP.md",
  "HEARTBEAT.md",
  "IDENTITY.md",
  "SOUL.md",
  "TOOLS.md",
  "USER.md",
] as const;

export type ClawdDnaFileName = (typeof CLAWD_DNA_FILE_NAMES)[number];

export interface ClawdDnaFile {
  name: ClawdDnaFileName;
  path: string;
  exists: boolean;
  bytes: number;
  sha256?: string;
  content?: string;
}

export interface ClawdDnaSnapshot {
  root: string;
  complete: boolean;
  missing: ClawdDnaFileName[];
  totalBytes: number;
  files: ClawdDnaFile[];
}

export interface ResolveClawdDnaRootOptions {
  env?: Record<string, string | undefined>;
  cwd?: string;
}

function sha256Hex(input: string | Uint8Array): string {
  return createHash("sha256").update(input).digest("hex");
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolve the Clawd DNA directory for the current repo/package layout.
 *
 * The ZK package is often run from `zk-primitives/agent`, while the
 * canonical DNA directory lives at the repo root (`../../dna` from there).
 * `CLAWD_DNA_DIR` takes precedence for deployments and tests.
 */
export function resolveClawdDnaRoot(options: ResolveClawdDnaRootOptions = {}): string {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const candidates = [
    env.CLAWD_DNA_DIR,
    resolve(cwd, "dna"),
    resolve(cwd, "..", "dna"),
    resolve(cwd, "..", "..", "dna"),
    resolve(cwd, "..", "..", "..", "dna"),
  ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const absolute = resolve(candidate);
    if (seen.has(absolute)) continue;
    seen.add(absolute);
    if (isDirectory(absolute)) return absolute;
  }

  return resolve(env.CLAWD_DNA_DIR ?? resolve(cwd, "..", "..", "dna"));
}

export function loadClawdDnaSnapshot(root = resolveClawdDnaRoot()): ClawdDnaSnapshot {
  const absoluteRoot = resolve(root);
  const files = CLAWD_DNA_FILE_NAMES.map((name): ClawdDnaFile => {
    const path = join(absoluteRoot, name);
    if (!existsSync(path) || !isFile(path)) {
      return { name, path, exists: false, bytes: 0 };
    }

    const content = readFileSync(path, "utf-8");
    return {
      name,
      path,
      exists: true,
      bytes: Buffer.byteLength(content, "utf-8"),
      sha256: sha256Hex(content),
      content,
    };
  });
  const missing = files.filter((file) => !file.exists).map((file) => file.name);

  return {
    root: absoluteRoot,
    complete: missing.length === 0,
    missing,
    totalBytes: files.reduce((sum, file) => sum + file.bytes, 0),
    files,
  };
}

export function computeClawdDnaHash(snapshot: ClawdDnaSnapshot): string {
  const seed = snapshot.files
    .map((file) => `${file.name}:${file.exists ? file.sha256 : "missing"}:${file.bytes}`)
    .join("\n");
  return sha256Hex(seed);
}
