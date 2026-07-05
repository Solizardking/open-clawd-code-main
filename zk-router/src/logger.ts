/**
 * zk-router — Logger
 *
 * Minimal level-based logger. JSON lines to stderr in production,
 * pretty output in dev. Same surface as FreeRouter's logger so the
 * downstream tooling doesn't need to change.
 */

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const LEVELS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

let currentLevel: LogLevel = (process.env.ZKROUTER_LOG_LEVEL as LogLevel) ?? "info";

export function setLogLevel(level: LogLevel): void {
  currentLevel = level;
}

export function getLogLevel(): LogLevel {
  return currentLevel;
}

function emit(level: LogLevel, msg: string, extra?: Record<string, unknown>): void {
  if (LEVELS[level] < LEVELS[currentLevel]) return;
  const ts = new Date().toISOString();
  const line = JSON.stringify({ ts, level, msg, ...extra });
  if (level === "error" || level === "warn") {
    process.stderr.write(line + "\n");
  } else {
    process.stdout.write(line + "\n");
  }
}

export const logger = {
  debug: (msg: string, extra?: Record<string, unknown>) => emit("debug", msg, extra),
  info:  (msg: string, extra?: Record<string, unknown>) => emit("info",  msg, extra),
  warn:  (msg: string, extra?: Record<string, unknown>) => emit("warn",  msg, extra),
  error: (msg: string, extra?: Record<string, unknown>) => emit("error", msg, extra),
};
