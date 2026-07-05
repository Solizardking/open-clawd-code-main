/**
 * zk-router — External Config Loader
 *
 * Loads `zkrouter.config.json` from one of:
 *   1. $ZKROUTER_CONFIG env var
 *   2. ./zkrouter.config.json (cwd)
 *   3. ~/.config/zk-router/config.json
 *
 * Falls back to built-in defaults if no config file is found.
 * Hot-reloadable via `POST /reload-config`.
 */

import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, isAbsolute } from "node:path";
import type { RoutingConfig } from "./router/types.js";

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

function envInt(defaultValue: number, ...keys: string[]): number {
  const value = envFirst(...keys);
  if (!value) return defaultValue;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export interface ZkRouterConfig {
  port: number;
  host: string;
  /** Log level: "debug" | "info" | "warn" | "error" | "silent". */
  logLevel: "debug" | "info" | "warn" | "error" | "silent";
  /** Free-form tier overrides. */
  tiers?: RoutingConfig["tiers"];
  agenticTiers?: RoutingConfig["agenticTiers"];
  /** OpenRouter base URL (default: https://openrouter.ai/api/v1). */
  openRouterBaseUrl: string;
  /**
   * Operator intent: this deployment is expected to have OpenRouter's
   * Input & Output Logging enabled in the workspace Observability panel.
   * This code cannot toggle the workspace setting, but it can surface
   * whether the configured base URL is eligible.
   */
  openRouterInputOutputLoggingExpected: boolean;
  /** HTTP request timeout in ms. */
  timeoutMs: number;
  /**
   * Admin bearer-token secret. Required for /v1/admin/* endpoints.
   * Set via the `CLAWDROUTER_ADMIN_SECRET` env var or the
   * `adminSecret` field in `zkrouter.config.json`.
   * The env var always wins so operators can rotate without a restart
   * (call `POST /reload-config` after updating the file).
   */
  adminSecret: string;
}

export const DEFAULT_CONFIG: ZkRouterConfig = {
  port: envInt(18800, "CLAWDROUTER_PORT", "ZKROUTER_PORT"),
  host: envFirst("CLAWDROUTER_HOST", "ZKROUTER_HOST") ?? "127.0.0.1",
  logLevel: ((envFirst("CLAWDROUTER_LOG_LEVEL", "ZKROUTER_LOG_LEVEL") as ZkRouterConfig["logLevel"]) ?? "info"),
  openRouterBaseUrl:
    envFirst("CLAWDROUTER_OPENROUTER_BASE_URL", "ZKROUTER_OPENROUTER_BASE_URL") ?? "https://openrouter.ai/api/v1",
  openRouterInputOutputLoggingExpected:
    /^(1|true|yes|on)$/i.test(envFirst(
      "CLAWDROUTER_OPENROUTER_INPUT_OUTPUT_LOGGING",
      "ZKROUTER_OPENROUTER_INPUT_OUTPUT_LOGGING",
      "OPENROUTER_INPUT_OUTPUT_LOGGING",
    ) ?? ""),
  timeoutMs: envInt(120_000, "CLAWDROUTER_TIMEOUT_MS", "ZKROUTER_TIMEOUT_MS"),
  adminSecret: process.env.CLAWDROUTER_ADMIN_SECRET ?? "",
};

let loaded: ZkRouterConfig = loadConfig();

export function loadConfig(): ZkRouterConfig {
  const candidates = [
    envFirst("CLAWDROUTER_CONFIG", "ZKROUTER_CONFIG"),
    resolve(process.cwd(), "zkrouter.config.json"),
    join(homedir(), ".config", "zk-router", "config.json"),
  ].filter(Boolean) as string[];

  for (const path of candidates) {
    if (!path) continue;
    const expanded = path.startsWith("~") ? join(homedir(), path.slice(1)) : path;
    const absolute = isAbsolute(expanded) ? expanded : resolve(process.cwd(), expanded);
    if (existsSync(absolute)) {
      try {
        const raw = readFileSync(absolute, "utf-8");
        const parsed = JSON.parse(raw) as Partial<ZkRouterConfig>;
        return { ...DEFAULT_CONFIG, ...parsed };
      } catch (err) {
        process.stderr.write(`[config] Failed to parse ${absolute}: ${(err as Error).message}\n`);
      }
    }
  }
  return { ...DEFAULT_CONFIG };
}

export function getConfig(): ZkRouterConfig {
  return loaded;
}

export function reloadConfig(): ZkRouterConfig {
  loaded = loadConfig();
  return loaded;
}

/** Strip secrets before logging/exposing the config. */
export function getSanitizedConfig(): ZkRouterConfig {
  return {
    ...loaded,
    adminSecret: loaded.adminSecret ? "[redacted]" : "",
  };
}

export function getConfigPath(): string | null {
  const candidates = [
    envFirst("CLAWDROUTER_CONFIG", "ZKROUTER_CONFIG"),
    resolve(process.cwd(), "zkrouter.config.json"),
    join(homedir(), ".config", "zk-router", "config.json"),
  ].filter(Boolean) as string[];
  for (const path of candidates) {
    if (!path) continue;
    const expanded = path.startsWith("~") ? join(homedir(), path.slice(1)) : path;
    const absolute = isAbsolute(expanded) ? expanded : resolve(process.cwd(), expanded);
    if (existsSync(absolute)) return absolute;
  }
  return null;
}
