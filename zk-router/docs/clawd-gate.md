# CLAWD Gate Agent Runbook

This file is the handoff for rebuilding or extending the $CLAWD holder gate. It documents the current implementation, the contracts between the web app and router, and the checks an agent should run before changing gate behavior.

## Outcome

The gate lets a Solana wallet that holds at least `CLAWD_MIN_BALANCE` of `$CLAWD` use holder-only routes without exposing upstream provider keys in the browser.

Current constants:

| Field | Value |
| --- | --- |
| Token | `$CLAWD` |
| Mint | `8cHzQHUS2s2h8TzCmfqPKYiM4dSt4roa3n7MyRLApump` |
| Chain | Solana mainnet |
| Minimum balance | `CLAWD_MIN_BALANCE`, default `1` |
| Web holder session TTL | 24 hours |
| Backend birth gate session TTL | 5 minutes |

## Source Files

| Area | File | Responsibility |
| --- | --- | --- |
| Web auth helpers | `web/src/lib/clawd-auth.ts` | Wallet message format, timestamp validation, Ed25519 verification, Helius balance check |
| Web challenge | `web/src/app/api/gate/challenge/route.ts` | Issues the exact message a wallet signs |
| Web signed verification | `web/src/app/api/gate/verify/route.ts` | Verifies wallet signature, checks balance, signs `clawd_gate_session` cookie |
| Web balance fallback | `web/src/app/api/gate/connect/route.ts` | Balance-only fallback for wallets without `signMessage` |
| Web session status | `web/src/app/api/gate/status/route.ts` | Reads the httpOnly cookie and returns safe session metadata |
| Web logout | `web/src/app/api/gate/disconnect/route.ts` | Clears the cookie and expires the Convex session record |
| Web hook | `web/src/hooks/use-clawd-gate.ts` | Deduplicates wallet handshakes and stores client state |
| Web access resolver | `web/src/lib/access-session.ts` | Accepts holder cookie first, then registered-user sessions |
| Web router proxy | `web/src/app/api/zk/[...path]/route.ts` | Requires access, rebuilds trusted holder headers for the router |
| Proxy header builder | `web/src/lib/zk-router-proxy.ts` | Strips unsafe inbound headers and sets `X-Clawd-*` headers |
| Router holder checker | `src/gate.ts` | Verifies HMAC holder headers and manages direct backend gate endpoints |
| Router route guard | `src/server.ts` | Calls `requireClawdHolder()` for holder-only upstream routes |
| Router balance verifier | `src/clawd-gate.ts` | Helius DAS primary, Solana Tracker fallback, standard RPC fallback |

## Required Environment

Set matching secrets on both the web deployment and the router deployment:

| Variable | Where | Purpose |
| --- | --- | --- |
| `CLAWD_GATE_SECRET` | Web and router | Preferred HMAC secret for holder proofs |
| `CLAWDROUTER_ADMIN_SECRET` | Web and router | Fallback HMAC secret and admin bearer |
| `CLAWD_MIN_BALANCE` | Web and router | Holder threshold, default `1` |
| `HELIUS_RPC_URL` or `HELIUS_API_KEY` | Web and router | Primary Solana balance verification |
| `SOLANA_TRACKER_RPC_URL` | Web and router | DAS fallback RPC |
| `SOLANA_TRACKER_API_KEY` | Web and router | Solana Tracker key appended server-side |
| `FALLBACK_RPC_URL` | Web and router | Last-resort standard Solana RPC |
| `NEXT_PUBLIC_PHANTOM_APP_ID` | Web | Phantom SDK app id |
| `NEXT_PUBLIC_ZKROUTER_URL` or `ZKROUTER_URL` | Web | Upstream router base URL |

The web app and router must agree on the HMAC secret. If they differ, the web cookie can still look valid locally, but the router will reject forwarded `X-Clawd-*` proofs with `invalid CLAWD holder proof`.

## Web Gate Flow

1. The client calls `useClawdGate().connect(walletAddress, signMessage)`.
2. `POST /api/gate/challenge` returns `generateMessage(wallet, timestamp)`.
3. The wallet signs that exact message with Ed25519.
4. `POST /api/gate/verify` validates:
   - `walletAddress`, `signature`, `message`, and `timestamp` are present.
   - Wallet format is base58-like and 32 to 44 characters.
   - Timestamp is no more than 5 minutes old and not more than 5 seconds in the future.
   - Message equals `generateMessage(walletAddress, timestamp)`.
   - Signature verifies against the wallet public key.
   - Wallet holds enough `$CLAWD`.
5. The route writes an httpOnly `clawd_gate_session` cookie:
   - `wallet`
   - `balanceUi`
   - `decimals`
   - `threshold`
   - `issuedAt`
   - `expiresAt`
   - `proof = HMAC_SHA256(secret, wallet + ":" + issuedAt)`
6. `GET /api/gate/status` reads the cookie and returns session metadata without the proof.
7. `POST /api/gate/disconnect` deletes the cookie.

The balance-only fallback route, `POST /api/gate/connect`, should only be used when `signMessage` is unavailable. It gives the same 24 hour cookie but proves balance, not wallet control.

## Balance Verification

There are two balance check implementations today:

1. `web/src/lib/clawd-auth.ts` uses `getTokenAccountsByOwner` with `jsonParsed` for the signed challenge flow.
2. `web/src/app/api/gate/connect/route.ts` and `src/clawd-gate.ts` try Helius DAS `getAssetsByOwner`, then Solana Tracker DAS, then standard `getTokenAccountsByOwner`.

Keep these behaviors aligned when changing mint, threshold, timeout, or fallback order. The safe failure mode is fail closed: RPC outage or parser failure returns a 403 or 401, never a bypass.

## Web-to-Router Contract

Browser requests do not get to mint holder headers directly.

`web/src/app/api/zk/[...path]/route.ts` does this instead:

1. Calls `getAccessSession()`.
2. For holder sessions, re-validates the `clawd_gate_session` cookie HMAC.
3. Reads request body and chooses an upstream router.
4. Calls `fetchRouterUpstream(..., gateSession)`.
5. `buildProxyHeaders()` strips unsafe inbound headers, including `cookie`, `authorization`, `payment`, and `x-payment`.
6. It sets:
   - `X-Clawd-Wallet`
   - `X-Clawd-Gate-Issued-At`
   - `X-Clawd-Gate-Expires-At`
   - `X-Clawd-Gate-Proof`

The router verifies those headers in `checkHolderGateRequest()`. A protected route must call `requireClawdHolder(req, res)` before touching holder-only provider code.

## Protected Router Routes

These backend routes currently require a valid forwarded holder proof:

| Route family | Handler |
| --- | --- |
| `/v1/trading/agent`, `/trading/agent` | `handleNemotronTradingAgent` |
| `/v1/trading/chat`, `/trading/chat` | `handleNemotronTradingChat` |
| `/v1/openrouter/agent`, `/openrouter/agent` | `handleOpenRouterAgent` |
| `/v1/openrouter/review`, `/openrouter/review` | `handleOpenRouterReview` |
| `/v1/openrouter/delegate`, `/openrouter/delegate` | `handleOpenRouterDelegate` |
| `/v1/openrouter/video/*`, `/openrouter/video/*` | `handleOpenRouterVideo` |
| `/v1/xai/*`, `/responses`, `/images/*`, `/videos/*` | `handleXaiProxy`, which gates internally |

If an agent adds a new holder-only provider route, add `requireClawdHolder()` in `src/server.ts` before the route handler and make sure the web BFF path reaches it through `/api/zk/...`.

## Direct Backend Gate

`src/gate.ts` also exposes direct router endpoints:

| Endpoint | Purpose |
| --- | --- |
| `GET /v1/gate/status` | Backend gate config and in-memory session status |
| `POST /v1/gate/connect` | Balance-check wallet and create 5 minute in-memory session |
| `POST /v1/gate/disconnect` | Clear backend in-memory session |
| `POST /v1/birth/provision` | Provision Birth only when `checkBirthGate()` passes |

This direct backend gate is not the 24 hour web cookie gate. It exists for backend Birth provisioning and should remain short-lived unless the Birth flow is deliberately redesigned.

## Adding a New Gated Web Route

For a route implemented in the web app:

1. Import `getAccessSession()` from `web/src/lib/access-session.ts`.
2. Return 401 if it returns `null`.
3. Use `access.kind === "holder"` if the feature must be holder-only.
4. Do not trust client-submitted `X-Clawd-*` headers.
5. Do not expose Solana Tracker, Helius, OpenRouter, xAI, Fireworks, E2B, or Kernel keys to the browser.

For a route implemented in the router:

1. Add the route under `/api/zk/...` or another trusted BFF proxy path.
2. Ensure the BFF passes a validated `gateSession` into `fetchRouterUpstream()`.
3. Call `requireClawdHolder()` in `src/server.ts`.
4. Return before provider execution if the holder check fails.
5. Propagate `X-Clawd-Access: holder` only after the router validates the proof.

## Local Validation

Backend:

```bash
npm run typecheck
npm test
npm run dev
```

Web:

```bash
cd web
npm run lint
npm run build
npm run dev
```

Manual checks:

```bash
curl -i http://localhost:3000/api/gate/status
curl -i -X POST http://localhost:3000/api/gate/challenge \
  -H 'Content-Type: application/json' \
  -d '{"walletAddress":"<wallet_pubkey>"}'
curl -i -X POST http://localhost:3000/api/gate/connect \
  -H 'Content-Type: application/json' \
  -d '{"wallet":"<wallet_pubkey>"}'
curl -i http://localhost:3000/api/zk/v1/xai/capabilities
```

Expected results:

| Check | Expected |
| --- | --- |
| No cookie hitting `/api/gate/status` | `{"session":null}` |
| Invalid wallet challenge | 400 `invalid_wallet` |
| Non-holder balance check | 403 with balance or insufficient-balance reason |
| Valid holder via Phantom | 24 hour httpOnly `clawd_gate_session` cookie |
| No holder cookie hitting holder-only `/api/zk/...` route | 401 access required or gate required |
| Mismatched web/router secret | Router rejects with `invalid CLAWD holder proof` |

## Security Rules

- Keep the HMAC secret server-side only.
- Prefer the signed challenge flow over balance-only fallback.
- Treat RPC errors as access denial.
- Keep cookies httpOnly and `sameSite: "lax"`.
- Keep `secure: true` in production.
- Strip browser `authorization`, `cookie`, payment, and proxy headers before upstream router fetches.
- Rebuild holder headers only after validating the server-side cookie.
- Never let a browser choose `X-Clawd-Gate-Proof`.
- When changing the message format, update both challenge generation and verify comparison together.
- When changing TTL or threshold, update README and this file.

## Common Failure Points

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| Web shows connected but router rejects | `CLAWD_GATE_SECRET` mismatch | Set the same secret on web and router |
| Holder gets 403 during balance check | Helius/Tracker unavailable or wrong mint | Check `HELIUS_RPC_URL`, `SOLANA_TRACKER_RPC_URL`, `CLAWD_MINT` constants |
| Challenge always expires | Client/server clock skew or stale timestamp | Keep 5 minute challenge window, verify host clock |
| Phantom reconnect loops | `use-clawd-gate.ts` init dedupe changed | Preserve `gateCheckStarted`, `inFlight`, and `completed` behavior |
| Provider key appears in browser | Route bypassed BFF | Move provider call behind server route or `/api/zk` proxy |

## Agent Checklist

Before closing a gate change:

- Confirm the mint and threshold are correct in every balance-check path.
- Confirm web and router HMAC code still sign `wallet:issuedAt`.
- Confirm no route trusts client-provided holder headers.
- Confirm holder-only router routes call `requireClawdHolder()` before provider work.
- Confirm no provider key is referenced from client components or public env vars.
- Run backend typecheck/tests and web build or record why they were not run.
- Update README and this runbook when the flow, TTL, env vars, or protected routes change.
