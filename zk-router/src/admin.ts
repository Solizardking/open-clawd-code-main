/**
 * zk-router — Admin Module
 *
 * Bearer-token-protected operations for operators:
 *   GET  /v1/admin/status        — current state, uptime, key prefix
 *   POST /v1/admin/force-birth   — wipe receipt and re-provision now
 *   POST /v1/admin/force-renew   — force a key rotation (uses the renewal flow)
 *   POST /v1/admin/kill-switch   — toggle the kill switch (refuse all /v1/chat)
 *   GET  /v1/admin/audit         — recent routing decisions (last 100)
 *   POST /v1/admin/reload-config — re-read zkrouter.config.json
 *   POST /v1/admin/set-tier-override — pin a tier for the next N requests
 *
 * Auth: `Authorization: Bearer <CLAWDROUTER_ADMIN_SECRET>`.
 * The secret is sourced from `CLAWDROUTER_ADMIN_SECRET` env var or the
 * `adminSecret` field in `zkrouter.config.json`.
 *
 * If no secret is configured, ALL admin endpoints return 503 with a
 * `not_configured` error. This prevents the router from accidentally
 * exposing admin power to anyone who hits the port.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getConfig, reloadConfig } from "./config.js";
import { logger } from "./logger.js";
import type { RouterStats } from "./stats.js";
import { statsSummary } from "./stats.js";

// ── Public admin state ───────────────────────────────────────────────

export interface AdminState {
  killSwitchActive: boolean;
  killSwitchReason: string | null;
  killSwitchUntilMs: number | null;
  /** Ring buffer of last 100 audit entries. */
  audit: AuditEntry[];
  /** Tier override window — set by set-tier-override. */
  tierOverride: TierOverride | null;
}

export interface AuditEntry {
  ts: number;
  tier: string;
  model: string;
  cost: number;
  saved: number;
  reasoning: string;
  /** Set true if the request was blocked by the kill switch. */
  blocked: boolean;
}

export interface TierOverride {
  tier: "SIMPLE" | "MEDIUM" | "COMPLEX" | "REASONING";
  remaining: number;
  setAt: number;
  setBy: string;
}

export const MAX_AUDIT = 100;

export function createAdminState(): AdminState {
  return {
    killSwitchActive: false,
    killSwitchReason: null,
    killSwitchUntilMs: null,
    audit: [],
    tierOverride: null,
  };
}

export function appendAudit(state: AdminState, entry: AuditEntry): void {
  state.audit.unshift(entry);
  if (state.audit.length > MAX_AUDIT) state.audit.length = MAX_AUDIT;
}

export function consumeTierOverride(state: AdminState): TierOverride["tier"] | null {
  if (!state.tierOverride) return null;
  if (state.tierOverride.remaining <= 0) {
    state.tierOverride = null;
    return null;
  }
  const tier = state.tierOverride.tier;
  state.tierOverride.remaining -= 1;
  if (state.tierOverride.remaining === 0) {
    state.tierOverride = null;
  }
  return tier;
}

export function setKillSwitch(state: AdminState, opts: { active: boolean; reason?: string; ttlSec?: number }): void {
  state.killSwitchActive = opts.active;
  state.killSwitchReason = opts.reason ?? null;
  state.killSwitchUntilMs = opts.active && opts.ttlSec
    ? Date.now() + opts.ttlSec * 1000
    : null;
}

export function isKillSwitchActive(state: AdminState): boolean {
  if (!state.killSwitchActive) return false;
  if (state.killSwitchUntilMs && Date.now() > state.killSwitchUntilMs) {
    // Auto-expire
    state.killSwitchActive = false;
    state.killSwitchReason = null;
    state.killSwitchUntilMs = null;
    return false;
  }
  return true;
}

// ── Auth helpers ─────────────────────────────────────────────────────

function extractBearer(req: IncomingMessage): string | null {
  const header = req.headers["authorization"];
  if (typeof header !== "string") return null;
  const m = /^Bearer\s+(.+)$/i.exec(header);
  return m ? m[1]! : null;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const ah = createHash("sha256").update(a).digest();
  const bh = createHash("sha256").update(b).digest();
  return timingSafeEqual(ah, bh);
}

export function checkAdminAuth(req: IncomingMessage, configuredSecret: string): {
  ok: boolean;
  reason: "not_configured" | "missing" | "invalid" | "valid";
  presentedHash?: string;
} {
  if (!configuredSecret) {
    return { ok: false, reason: "not_configured" };
  }
  const token = extractBearer(req);
  if (!token) return { ok: false, reason: "missing" };
  const ok = constantTimeEqual(token, configuredSecret);
  if (!ok) {
    return { ok: false, reason: "invalid", presentedHash: createHash("sha256").update(token).digest("hex").slice(0, 12) };
  }
  return { ok: true, reason: "valid" };
}

// ── Body parsing ─────────────────────────────────────────────────────

export function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf-8");
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (e) {
        reject(new Error("invalid_json"));
      }
    });
    req.on("error", reject);
  });
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

// ── Endpoint dispatch ────────────────────────────────────────────────

export type AdminDeps = {
  state: AdminState;
  stats: RouterStats;
  /** Run a fresh birth (wipe + re-provision). */
  forceBirth: () => Promise<{ ok: boolean; message: string }>;
  /** Force a renewal (keep wallet, get new key). */
  forceRenew: () => Promise<{ ok: boolean; message: string }>;
  /** Last reload timestamp. */
  lastConfigReloadAt: () => number;
};

export async function handleAdminRequest(
  req: IncomingMessage,
  res: ServerResponse,
  url: string,
  deps: AdminDeps,
): Promise<boolean> {
  // Only handle /v1/admin/* (and /admin/* alias)
  const path = url.split("?")[0] ?? url;
  if (!/^\/v1\/admin(\/|$)/.test(path) && !/^\/admin(\/|$)/.test(path)) {
    return false;
  }
  const method = req.method ?? "GET";
  const configured = getConfig().adminSecret;

  // Auth gate (exempt nothing — every admin op needs the secret)
  const auth = checkAdminAuth(req, configured);
  if (!auth.ok) {
    if (auth.reason === "not_configured") {
      writeJson(res, 503, {
        error: {
          message: "admin endpoints disabled — set CLAWDROUTER_ADMIN_SECRET",
          type: "admin_not_configured",
          code: 503,
        },
      });
      return true;
    }
    logger.warn(`admin auth failed: ${auth.reason} ${auth.presentedHash ? `presented=${auth.presentedHash}` : ""}`);
    writeJson(res, 401, {
      error: {
        message: `admin auth failed: ${auth.reason}`,
        type: "admin_auth",
        code: 401,
      },
    });
    return true;
  }

  // Routes
  const route = path.replace(/^\/(v1\/)?admin\/?/, "");

  if (method === "GET" && (route === "status" || route === "")) {
    writeJson(res, 200, {
      status: "ok",
      uptime: process.uptime(),
      killSwitch: {
        active: isKillSwitchActive(deps.state),
        reason: deps.state.killSwitchReason,
        until: deps.state.killSwitchUntilMs
          ? new Date(deps.state.killSwitchUntilMs).toISOString()
          : null,
      },
      tierOverride: deps.state.tierOverride,
      lastConfigReloadAt: deps.lastConfigReloadAt()
        ? new Date(deps.lastConfigReloadAt()).toISOString()
        : null,
      auditQueueSize: deps.state.audit.length,
      stats: statsSummary(deps.stats),
    });
    return true;
  }

  if (method === "POST" && route === "force-birth") {
    try {
      const result = await deps.forceBirth();
      writeJson(res, result.ok ? 200 : 502, { ok: result.ok, message: result.message });
    } catch (err) {
      writeJson(res, 500, { ok: false, message: (err as Error).message });
    }
    return true;
  }

  if (method === "POST" && route === "force-renew") {
    try {
      const result = await deps.forceRenew();
      writeJson(res, result.ok ? 200 : 502, { ok: result.ok, message: result.message });
    } catch (err) {
      writeJson(res, 500, { ok: false, message: (err as Error).message });
    }
    return true;
  }

  if (method === "POST" && route === "kill-switch") {
    const body = (await readJsonBody(req).catch(() => ({}))) as {
      active?: boolean;
      reason?: string;
      ttlSec?: number;
    };
    setKillSwitch(deps.state, {
      active: body.active !== false,
      reason: body.reason,
      ttlSec: body.ttlSec,
    });
    writeJson(res, 200, {
      active: isKillSwitchActive(deps.state),
      reason: deps.state.killSwitchReason,
      until: deps.state.killSwitchUntilMs
        ? new Date(deps.state.killSwitchUntilMs).toISOString()
        : null,
    });
    return true;
  }

  if (method === "GET" && route === "audit") {
    const limit = Math.max(1, Math.min(MAX_AUDIT, 100));
    writeJson(res, 200, { entries: deps.state.audit.slice(0, limit) });
    return true;
  }

  if (method === "POST" && route === "reload-config") {
    const next = reloadConfig();
    writeJson(res, 200, { ok: true, reloaded: true, port: next.port, adminSecretSet: !!next.adminSecret });
    return true;
  }

  if (method === "POST" && route === "set-tier-override") {
    const body = (await readJsonBody(req).catch(() => ({}))) as {
      tier?: string;
      requests?: number;
    };
    if (!body.tier || !["SIMPLE", "MEDIUM", "COMPLEX", "REASONING"].includes(body.tier)) {
      writeJson(res, 400, { ok: false, message: "tier must be SIMPLE|MEDIUM|COMPLEX|REASONING" });
      return true;
    }
    const n = Math.max(1, Math.min(10_000, body.requests ?? 1));
    deps.state.tierOverride = {
      tier: body.tier as TierOverride["tier"],
      remaining: n,
      setAt: Date.now(),
      setBy: "admin",
    };
    writeJson(res, 200, { ok: true, override: deps.state.tierOverride });
    return true;
  }

  writeJson(res, 404, { error: { message: `admin route not found: ${method} /admin/${route}`, type: "not_found" } });
  return true;
}
