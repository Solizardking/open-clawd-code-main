/**
 * zk-router — $CLAWD Gate HTTP Endpoints
 *
 * Routes:
 *   GET  /v1/gate/status    — Current gate config + whether a verified session exists
 *   POST /v1/gate/connect  — Submit a Solana wallet, verify $CLAWD via Solana Tracker JSON-RPC,
 *                             issue a one-shot session token if verified
 *   POST /v1/gate/disconnect — Drop the current session
 *
 * The session token is a HMAC-SHA256 over (wallet + nonce + iat) with the
 * server's `CLAWD_GATE_SECRET` (defaults to CLAWDROUTER_ADMIN_SECRET). It
 * is short-lived (5 min) and can only be used by the /v1/birth/* endpoints
 * — the admin endpoints still need the separate admin bearer.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { checkClawdHolder, defaultClawdGateConfig, type ClawdHolderCheck, type ClawdGateConfig } from "./clawd-gate.js";
import { logger } from "./logger.js";

const SESSION_TTL_MS = 5 * 60 * 1000;

export interface GateSession {
  wallet: string;
  balanceUi: number;
  decimals: number;
  threshold: number;
  tokenAccounts: number;
  issuedAt: number;
  expiresAt: number;
  /** HMAC of (wallet + issuedAt). */
  proof: string;
}

let activeSession: GateSession | null = null;

function getGateSecret(): string {
  return process.env.CLAWD_GATE_SECRET ?? process.env.CLAWDROUTER_ADMIN_SECRET ?? "";
}

function signProof(wallet: string, issuedAt: number): string {
  return createHmac("sha256", getGateSecret()).update(`${wallet}:${issuedAt}`).digest("hex");
}

function verifyProof(wallet: string, issuedAt: number, proof: string): boolean {
  if (!proof) return false;
  const expected = signProof(wallet, issuedAt);
  if (expected.length !== proof.length) return false;
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(proof, "hex"));
}

export function getActiveSession(): GateSession | null {
  if (!activeSession) return null;
  if (Date.now() > activeSession.expiresAt) {
    activeSession = null;
    return null;
  }
  return activeSession;
}

export function clearActiveSession(): void {
  activeSession = null;
}

function headerValue(req: IncomingMessage, name: string): string {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf-8");
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); } catch { reject(new Error("invalid_json")); }
    });
    req.on("error", reject);
  });
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

// ── Handlers ───────────────────────────────────────────────────────

export async function handleGateStatus(_req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if (!/^\/v1\/gate\/?(status)?$/.test(_req.url ?? "")) return false;
  const cfg = defaultClawdGateConfig();
  const session = getActiveSession();
  writeJson(res, 200, {
    enabled: getGateSecret().length > 0,
    mint: cfg.mint,
    threshold: cfg.minBalance,
    heliusConfigured: cfg.heliusRpcUrl.length > 0,
    session: session
      ? {
          wallet: session.wallet,
          balanceUi: session.balanceUi,
          decimals: session.decimals,
          tokenAccounts: session.tokenAccounts,
          issuedAt: session.issuedAt,
          expiresAt: session.expiresAt,
          msRemaining: Math.max(0, session.expiresAt - Date.now()),
        }
      : null,
  });
  return true;
}

export async function handleGateConnect(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if ((req.url ?? "") !== "/v1/gate/connect") return false;
  if (req.method !== "POST") {
    writeJson(res, 405, { error: { message: "method not allowed", type: "method_not_allowed" } });
    return true;
  }
  let body: { wallet?: string };
  try { body = (await readJsonBody(req)) as { wallet?: string }; }
  catch { writeJson(res, 400, { error: { message: "invalid JSON", type: "bad_request" } }); return true; }

  const wallet = (body.wallet ?? "").trim();
  if (!wallet) {
    writeJson(res, 400, { ok: false, error: "wallet pubkey required" });
    return true;
  }

  const cfg = defaultClawdGateConfig();
  logger.info(`gate: verifying $CLAWD holder for ${wallet.slice(0, 8)}…`);
  const check: ClawdHolderCheck = await checkClawdHolder(wallet, cfg);
  logger.info(`gate: result for ${wallet.slice(0, 8)}… → ok=${check.ok} reason=${check.reason} balanceUi=${check.balanceUi} latency=${check.latencyMs}ms`);

  if (!check.ok) {
    writeJson(res, 403, { ...check, ok: false });
    return true;
  }

  // Issue a one-shot session
  const issuedAt = Date.now();
  const session: GateSession = {
    wallet,
    balanceUi: check.balanceUi,
    decimals: check.decimals,
    threshold: check.threshold,
    tokenAccounts: check.tokenAccounts ?? 0,
    issuedAt,
    expiresAt: issuedAt + SESSION_TTL_MS,
    proof: signProof(wallet, issuedAt),
  };
  activeSession = session;

  writeJson(res, 200, {
    ok: true,
    session: {
      wallet: session.wallet,
      balanceUi: session.balanceUi,
      decimals: session.decimals,
      threshold: session.threshold,
      tokenAccounts: session.tokenAccounts,
      issuedAt: session.issuedAt,
      expiresAt: session.expiresAt,
      msRemaining: session.expiresAt - Date.now(),
      proof: session.proof,
    },
  });
  return true;
}

export async function handleBirthProvision(
  req: IncomingMessage,
  res: ServerResponse,
  provision: () => Promise<{ ok: boolean; message: string; keyPrefix?: string; state?: string }>,
): Promise<boolean> {
  if ((req.url ?? "") !== "/v1/birth/provision") return false;
  if (req.method !== "POST") {
    writeJson(res, 405, { error: { message: "method not allowed", type: "method_not_allowed" } });
    return true;
  }
  const gate = checkBirthGate();
  if (!gate.ok) {
    writeJson(res, gate.status, { ok: false, error: gate.reason, hint: "POST /v1/gate/connect with your Solana wallet first" });
    return true;
  }
  logger.info(`birth/provision: triggering for $CLAWD holder ${gate.session.wallet.slice(0, 8)}…`);
  try {
    const r = await provision();
    writeJson(res, r.ok ? 200 : 502, r);
  } catch (err) {
    writeJson(res, 500, { ok: false, message: (err as Error).message });
  }
  return true;
}

export async function handleGateDisconnect(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if ((req.url ?? "") !== "/v1/gate/disconnect") return false;
  if (req.method !== "POST") {
    writeJson(res, 405, { error: { message: "method not allowed", type: "method_not_allowed" } });
    return true;
  }
  clearActiveSession();
  writeJson(res, 200, { ok: true });
  return true;
}

/**
 * Gate the /v1/birth/* flow. Returns null if the gate is satisfied
 * (i.e. a recent, unexpired, valid session exists for a wallet
 * holding ≥ N $CLAWD). Returns an error response payload otherwise.
 */
export function checkBirthGate(): { ok: true; session: GateSession } | { ok: false; reason: string; status: number } {
  if (!getGateSecret()) {
    return { ok: false, reason: "gate not configured (set CLAWDROUTER_ADMIN_SECRET)", status: 503 };
  }
  const session = getActiveSession();
  if (!session) {
    return { ok: false, reason: "no verified session — POST /v1/gate/connect with your Solana wallet first", status: 401 };
  }
  if (Date.now() > session.expiresAt) {
    return { ok: false, reason: "session expired — re-verify", status: 401 };
  }
  return { ok: true, session };
}

/**
 * Verify a request-bound holder proof forwarded by the web BFF.
 *
 * Required headers:
 *   X-Clawd-Wallet
 *   X-Clawd-Gate-Issued-At
 *   X-Clawd-Gate-Expires-At
 *   X-Clawd-Gate-Proof
 */
export function checkHolderGateRequest(
  req: IncomingMessage,
): { ok: true; wallet: string; expiresAt: number } | { ok: false; reason: string; status: number } {
  if (!getGateSecret()) {
    return { ok: false, reason: "holder gate not configured (set CLAWD_GATE_SECRET or CLAWDROUTER_ADMIN_SECRET)", status: 503 };
  }

  const wallet = headerValue(req, "x-clawd-wallet").trim();
  const proof = headerValue(req, "x-clawd-gate-proof").trim();
  const issuedAt = Number(headerValue(req, "x-clawd-gate-issued-at"));
  const expiresAt = Number(headerValue(req, "x-clawd-gate-expires-at"));

  if (!wallet || !proof || !Number.isFinite(issuedAt) || !Number.isFinite(expiresAt)) {
    return { ok: false, reason: "CLAWD holder session required", status: 401 };
  }
  if (Date.now() > expiresAt) {
    return { ok: false, reason: "CLAWD holder session expired", status: 401 };
  }
  if (!verifyProof(wallet, issuedAt, proof)) {
    return { ok: false, reason: "invalid CLAWD holder proof", status: 403 };
  }

  return { ok: true, wallet, expiresAt };
}
