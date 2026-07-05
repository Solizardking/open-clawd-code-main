---
title: Birth
subtitle: Free OpenRouter API at install — wallet-bound, no signup, no env vars
headline: Birth | Free OpenRouter API at Install
slug: birth
canonical-url: 'https://x402.wtf/docs/router/features/birth'
'og:site_name': ClawdRouter Documentation
'og:title': Birth — Free OpenRouter API at Install
'og:description': >-
  Spawn a fresh ClawdRouter install with a sponsored OpenRouter key bound to
  the wallet, in three seconds, no signup, no env vars, no payment.
'og:image':
  type: url
  value: >-
    https://x402.wtf/dynamic-og?title=Birth&description=Free%20OpenRouter%20API%20at%20install
'og:image:width': 1200
'og:image:height': 630
'twitter:card': summary_large_image
'twitter:site': '@x402agent'
'og:type': article
'og:locale': en_US
noindex: false
nofollow: false
---

# Birth — Free OpenRouter API at Install

> **One-liner** — A user runs `npm install -g clawdrouter && clawdrouter`. Three
> seconds later they have a working `sk-or-…` key bound to their Solana wallet.
> No signup. No env vars. No payment.

The **Birth Bot** is the provisioning flow that runs the first time a fresh
ClawdRouter install boots without an `OPENROUTER_API_KEY` env var. It asks
the x402.wtf control plane to mint a sponsored OpenRouter key, signs the
challenge with the install's Ed25519 wallet, persists the receipt to
`~/.clawd/clawdrouter/birth/receipt.json` (mode 0600), and activates the
key as the session's `OPENROUTER_API_KEY`.

The receipt is **wallet-bound** — `vault.load(wallet)` refuses to return a
receipt minted for a different pubkey, so copying the receipt to another
machine does nothing.

<Note>
  Birth runs **once per wallet per cooldown**. The cooldown is set by the
  control plane (default 24h, returned in `cooldownMs`). Re-running the
  harness within the cooldown reuses the cached receipt with no network
  call.
</Note>

---

## Why Birth Exists

Before Birth, the first 5 minutes of trying ClawdRouter looked like this:

- **Bring your own key** → user has to leave the terminal, sign up on
  openrouter.ai, copy a `sk-or-…` token, paste it, restart.
- **x402 USDC micropayments** → user has to buy USDC, send it to a fresh
  wallet, and learn the payment flow before asking their first question.
- **FREE tier only** → user can ask anything but lands on the slowest free
  models and hits rate limits fast.

Birth replaces all three with a single, fast, no-friction path:

| Old path | New path (Birth) |
| --- | --- |
| Sign up at openrouter.ai | **No signup** — wallet signs the challenge |
| Set `OPENROUTER_API_KEY=sk-or-…` | **No env var** — key auto-activates from the receipt |
| Fund a wallet with USDC first | **No payment** — sponsored by x402.wtf |
| Hit FREE-tier rate limits | **Sponsored key** with normal OpenRouter rate limits |

---

## How It Works

```
                   ┌──────────────────────────┐
                   │  Fresh install runs      │
                   │  `clawdrouter`           │
                   └────────────┬─────────────┘
                                │
                       ┌────────▼─────────┐
                       │ OPENROUTER_API_  │
                       │ KEY set?         │
                       └────┬─────────┬───┘
                       yes │         │ no
                           │         │
              ┌────────────▼┐        │
              │ Use env key │        │
              └─────────────┘        │
                                     │
                          ┌──────────▼──────────┐
                          │ Local-mode auth?    │
                          │ (not platform)      │
                          └────┬────────────┬───┘
                          yes │            │ no
                              │            │
                ┌─────────────▼┐           │
                │ Birth bot    │           │
                │ enabled?     │           │
                └────┬─────┬───┘           │
                yes │     │ no             │
                    │     │                │
   ┌────────────────▼┐    │                │
   │ Cached receipt? │    │                │
   └────┬────────┬───┘    │                │
   yes │        │ no      │                │
       │        │         │                │
   ┌───▼───┐  ┌─▼─────────▼───────────┐    │
   │ Reuse │  │ POST /api/birth/      │    │
   │ key   │  │   challenge           │    │
   └───────┘  │   (x402.wtf control   │    │
              │    plane)             │    │
              └────────┬──────────────┘    │
                       │                   │
              ┌────────▼────────┐          │
              │ Sign challenge  │          │
              │ with Ed25519    │          │
              │ (install's      │          │
              │ wallet secret)  │          │
              └────────┬────────┘          │
                       │                   │
              ┌────────▼───────────────────▼──┐
              │ POST /api/birth/provision     │
              │   { wallet, challenge, sig }  │
              │                               │
              │ Control plane:                │
              │  - verify Ed25519 sig        │
              │  - rate-limit per wallet     │
              │  - mint sponsored OR key     │
              │  - persist receipt server-   │
              │    side                      │
              └────────┬─────────────────────┘
                       │
              ┌────────▼────────┐
              │  { ok: true,    │
              │    openrouterApi│
              │    Key: sk-or-…│
              │    holderTier,  │
              │    expires,     │
              │    freeModels } │
              └────────┬────────┘
                       │
              ┌────────▼────────┐
              │ Persist receipt │
              │ to vault        │
              │ 0600            │
              └────────┬────────┘
                       │
              ┌────────▼────────┐
              │ Activate key as │
              │ session's       │
              │ OPENROUTER_     │
              │ API_KEY         │
              └────────┬────────┘
                       │
              ┌────────▼────────┐
              │ ✓ Router starts │
              │ with full model  │
              │ access          │
              └─────────────────┘
```

### Step 1: OpenRouter key check

Birth is a no-op if `OPENROUTER_API_KEY` (or `CLAWDROUTER_OPENROUTER_API_KEY`)
is already set in the environment. Set `CLAWDROUTER_BIRTH_HONOR_ENV_VAR=false`
to override this and force Birth even when an env key exists.

### Step 2: Local-mode auth check

In platform / hosted auth mode (`CLAWDROUTER_AUTH_MODE=platform`), the
control plane already manages keys. Birth is a no-op.

### Step 3: Vault check

If `~/.clawd/clawdrouter/birth/receipt.json` exists and is bound to the
current wallet, is unexpired, and passes the `signature_tail` integrity
check, Birth reuses it with no network call. This is the hot path —
second-and-onward boots of an already-born install.

### Step 4: Cold path — challenge → sign → provision

The cold path is a two-call flow:

1. `POST https://x402.wtf/api/birth/challenge` with `{ version: "1", wallet: "..." }`
   → returns `{ challenge: "0x…" }` (32-byte hex).
2. Sign the challenge with the install's Ed25519 secret key.
3. `POST https://x402.wtf/api/birth/provision` with
   `{ version, wallet, install, challenge, signature }` → returns
   `{ ok: true, openrouterApiKey, openrouterKeyPrefix, openrouterKeyId,
   holderTier, expiresAt, rateLimitPerMinute, cooldownMs, freeModels, message }`.

The control plane verifies the Ed25519 signature against the wallet
pubkey, mints a sponsored OpenRouter key bound to that pubkey, and
persists the receipt server-side.

### Step 5: Persist + activate

The receipt is saved to `~/.clawd/clawdrouter/birth/receipt.json` (mode
0600) with an atomic temp-rename write. The previous receipt (if any)
is moved to `receipt.json.bak`. The full key is set as the session's
`OPENROUTER_API_KEY` and the proxy starts.

<Tip title="The full key is never logged">
  The router logs only `sk-or-v1-ab…` (the first 12 chars). The full key
  is never written to logs, never sent to a third party, and only ever
  written to the receipt file at mode 0600.
</Tip>

---

## On-Disk Layout

```
~/.clawd/clawdrouter/
├── wallet.json                     # The Ed25519 keypair (already exists)
├── exclude-models.json             # User's model exclusions
├── zk/                             # ZK journal (already exists)
└── birth/                          # ← Created by Birth on first provision
    ├── receipt.json                # Active sponsored key (mode 0600)
    ├── receipt.json.bak            # Previous receipt, kept for one cycle
    └── pending.json                # In-flight challenge (mode 0600)
```

The receipt is the only file that contains the full OpenRouter key. The
`receipt.openrouterKeyPrefix` field is the public `sk-or-…` prefix (safe
to log) — the full key is never printed to stdout or written to logs.

---

## Configuration

| Field | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | Master switch. When `false`, Birth is fully off and the router falls back to the FREE-tier model list. |
| `controlPlaneUrl` | `https://x402.wtf` | Control plane base URL. Override for testing or self-hosting. |
| `network` | `solana-mainnet` | Network used for the wallet signature (`solana-mainnet` or `solana-devnet`). |
| `vaultDir` | `~/.clawd/clawdrouter/birth` | Where the receipt + pending challenge are persisted. |
| `timeoutMs` | `8000` | Hard ceiling on the two control-plane HTTP calls. |
| `autoTrigger` | `true` | When `true`, Birth runs automatically on `clawdrouter` startup. Set `false` to require explicit `clawdrouter birth run`. |
| `honorEnvVar` | `true` | When `true`, skip Birth if `OPENROUTER_API_KEY` is set. |
| `allowReset` | `true` | When `true`, the `clawdrouter birth reset` subcommand is available. |

### Environment Variables

<Info title="Env-var overrides win over config">
  Any of the following env vars override the config-file or default
  values at startup. They're checked in the order shown; the last
  `true` wins.
</Info>

| Variable | Default | Description |
| --- | --- | --- |
| `CLAWDROUTER_BIRTH_ENABLED` | `true` | Master switch |
| `CLAWDROUTER_BIRTH_CONTROL_PLANE_URL` | `https://x402.wtf` | Override the control plane |
| `CLAWDROUTER_BIRTH_VAULT_DIR` | `~/.clawd/clawdrouter/birth` | Override the local receipt path |
| `CLAWDROUTER_BIRTH_AUTO_TRIGGER` | `true` | Run Birth on `clawdrouter` startup |
| `CLAWDROUTER_BIRTH_TIMEOUT_MS` | `8000` | HTTP timeout for the control plane |

The bot is skipped (returns `not_needed`) when:

1. `CLAWDROUTER_BIRTH_ENABLED=false`
2. `OPENROUTER_API_KEY` is already set in the environment (and `CLAWDROUTER_BIRTH_HONOR_ENV_VAR=true`)
3. `CLAWDROUTER_AUTH_MODE=platform` (hosted mode owns key management)

---

## CLI Surface

```bash
# Auto-triggered on `clawdrouter` startup if conditions match.
# Equivalent to `clawdrouter birth run`.
clawdrouter

# Manual: show current status, run if missing.
clawdrouter birth
clawdrouter birth status

# Force a fresh provision (ignores the cached receipt).
clawdrouter birth run

# Force-renew — replace the current key with a new one.
clawdrouter birth renew

# Wipe the local receipt (next startup will re-provision).
clawdrouter birth reset

# Help
clawdrouter birth help
```

Exit codes: `0` for success / cached, `2` for `denied` or `unavailable`,
`1` for unknown subcommand.

### npm script shortcuts

For convenience, the following `npm` scripts are wired up:

```bash
npm run birth          # clawdrouter birth
npm run birth:status   # clawdrouter birth status
npm run birth:renew    # clawdrouter birth renew
npm run birth:reset    # clawdrouter birth reset
```

---

## Control-Plane Wire Format

### `POST /api/birth/challenge`

Request:

```json
{ "version": "1", "wallet": "<Base58 pubkey>" }
```

Response:

```json
{ "challenge": "0x<64 hex chars>" }
```

Errors (stable `reason` codes):

```json
{ "ok": false, "error": "rate_limited", "reason": "rate_limited", "retryAfterSec": 60 }
```

### `POST /api/birth/provision`

Request:

```json
{
  "version": "1",
  "wallet": "<Base58 pubkey>",
  "label": "optional-human-tag",
  "install": { "os": "darwin", "arch": "arm64", "node": "v22.0.0", "clawdrouter": "0.2.0" },
  "challenge": "0x<64 hex chars>",
  "signature": "0x<128 hex chars>"
}
```

Response (success):

```json
{
  "ok": true,
  "openrouterApiKey": "sk-or-v1-…",
  "openrouterKeyPrefix": "sk-or-v1-ab",
  "openrouterKeyId": "orkey_…",
  "holderTier": "FREE",
  "expiresAt": 1735603200000,
  "rateLimitPerMinute": 60,
  "cooldownMs": 86400000,
  "freeModels": ["nvidia/gpt-oss-120b:free", …],
  "message": "Welcome to ClawdRouter."
}
```

Response (error):

```json
{
  "ok": false,
  "error": "rate_limited",
  "reason": "rate_limited",
  "message": "Too many birth attempts; retry in 86400s.",
  "retryAfterSec": 86400
}
```

### Error reasons (stable machine codes)

<Warning>
  Always branch on `reason`, not `error`. The `error` string is human-
  readable and may change; `reason` is part of the public wire contract.
</Warning>

| Reason | HTTP | Meaning | User action |
| --- | --- | --- | --- |
| `wallet_required` | 400 | No `wallet` field in request | Local bug — file an issue |
| `challenge_required` | 400 | No `challenge` field in request | Local bug — file an issue |
| `signature_required` | 400 | No `signature` field in request | Local bug — file an issue |
| `signature_invalid` | 403 | Ed25519 sig failed verification against `wallet` | Check wallet secret |
| `wallet_already_born` | 409 | This wallet already has a live key | Wait for cooldown |
| `wallet_banned` | 403 | Wallet is on the deny-list | Contact support |
| `rate_limited` | 429 | Per-IP / per-wallet rate limit | Wait `retryAfterSec` |
| `control_plane_disabled` | 503 | Birth is temporarily off (maintenance) | Try later |
| `upstream_openrouter_error` | 502 | OpenRouter returned a malformed key | Retry later |
| `unsupported_version` | 400 | Wire version mismatch | Update ClawdRouter |
| `internal_error` | 500 | Anything else | Retry later |

---

## Receipt Schema

The persisted `~/.clawd/clawdrouter/birth/receipt.json` looks like:

```json
{
  "schema": 1,
  "wallet": "<Base58 pubkey>",
  "openrouterApiKey": "sk-or-v1-…",
  "openrouterKeyPrefix": "sk-or-v1-ab",
  "openrouterKeyId": "orkey_…",
  "holderTier": "FREE",
  "bornAt": 1735603200000,
  "expiresAt": 1735603200000,
  "rateLimitPerMinute": 60,
  "nextEligibleAt": 1735689600000,
  "freeModels": ["nvidia/gpt-oss-120b:free", …],
  "issuedBy": "https://x402.wtf",
  "signatureTail": "abcd"
}
```

| Field | Type | Description |
| --- | --- | --- |
| `schema` | `1` | Wire schema version. Bump on breaking changes. |
| `wallet` | `string` | The wallet pubkey the receipt is bound to. The vault refuses to load a receipt for a different wallet. |
| `openrouterApiKey` | `string` | Full `sk-or-…` key. Never logged. Only ever read by the proxy. |
| `openrouterKeyPrefix` | `string` | Public 12-char prefix. Safe to log. |
| `openrouterKeyId` | `string` | Server-side key id — useful for support / revocation. |
| `holderTier` | `WHALE \| DIAMOND \| HOLDER \| FREE` | The CLAWD tier the key grants. |
| `bornAt` | `number` | ms-since-epoch when the receipt was minted. |
| `expiresAt` | `number` | ms-since-epoch when the receipt expires. `0` = no expiry. |
| `rateLimitPerMinute` | `number` | Per-minute cap. `0` = no cap. |
| `nextEligibleAt` | `number` | ms-since-epoch when the wallet can ask for a new birth key. |
| `freeModels` | `string[]` | Free-model fallback list. |
| `issuedBy` | `string` | Control plane URL that issued the receipt. |
| `signatureTail` | `string` | Last 4 hex chars of `sha256(openrouterApiKey)`. Cheap integrity check. |

---

## Threat Model

| Adversary | Capability | Defense |
| --- | --- | --- |
| **Stolen `~/.clawd/clawdrouter` directory** | Copy the receipt + wallet to a new machine. | `vault.load(wallet)` refuses to return a receipt bound to a different wallet pubkey. The receipt is wallet-bound at rest. |
| **Replay of a previously-captured challenge** | Re-POST a valid `(wallet, challenge, sig)` triple. | Challenges are 32-byte hex with a server-side TTL (default 60s). After consumption they're deleted; replaying returns `signature_invalid` or `challenge_expired`. |
| **OpenRouter key leak** | Someone gets the `sk-or-…` token out of the receipt file. | Receipt is `0600`, wallet-bound, revocable server-side (the control plane can rotate the key with `clawdrouter birth renew`). A leaked key can also be wiped with `clawdrouter birth reset`. |
| **Free-key abuse (many wallets per user)** | Generate 1000 wallets, get 1000 free keys. | Control plane enforces a per-wallet cooldown (default 24h, returned in `cooldownMs`) and a per-IP rate limit on `/api/birth/provision`. The wallet is a real Ed25519 keypair, not a throwaway — funding a $1 USDC rent would cost more than the key is worth. |
| **Control plane down at install time** | User can't get a birth key. | The router falls back to the FREE-tier model list (curated `:free` slugs) and surfaces a clear "set `OPENROUTER_API_KEY` to upgrade" message. |
| **Receipt file tampering** | Edit `receipt.json` to swap the API key. | The `signatureTail` field is a sha256 prefix of the actual key. `vault.verify()` rejects receipts where the tail doesn't match. |
| **MITM on the control plane** | A network attacker swaps the control plane response. | The local router uses `https://x402.wtf` only; a compromised CA would compromise the entire internet. |

---

## Free-Model Fallback

When the control plane is unreachable, the router falls back to this
curated `:free` list (also embedded in the receipt for the same purpose):

```
nvidia/gpt-oss-120b:free
nvidia/gpt-oss-20b:free
nvidia/llama-3.1-nemotron-ultra-253b-v1:free
nvidia/llama-3.3-nemotron-super-49b-v1:free
nvidia/deepseek-v3-2:free
nvidia/mistral-large-3-675b:free
nvidia/qwen3-coder-480b:free
nvidia/llama-4-maverick:free
moonshotai/kimi-k2.5-instruct
google/gemini-2.5-flash
```

These are the same `:free` slugs the router's openrouter mapping already
targets, so the user can still get answers while the control plane is
down — they just hit OpenRouter's free tier with its own rate limits.

---

## Code Examples

### TypeScript — programmatic use

```ts
import { BirthService, defaultBirthConfig } from '@solana-clawd/clawdrouter/birth';
import { loadOrCreateWallet } from '@solana-clawd/clawdrouter/wallet';

const wallet = await loadOrCreateWallet();
const svc = new BirthService(defaultBirthConfig());
const status = await svc.runBirth({
  wallet,
  envOpenRouterApiKey: process.env.OPENROUTER_API_KEY ?? '',
  authMode: 'local',
});

if (status.state === 'fresh' || status.state === 'reused') {
  process.env.OPENROUTER_API_KEY = status.receipt.openrouterApiKey;
  console.log(`Using birth key ${status.receipt.openrouterKeyPrefix}…`);
}
```

### Python — calling the router after Birth

```python
import os
from openai import OpenAI

# Birth already ran. The router's `OPENROUTER_API_KEY` env is set.
client = OpenAI(
    base_url="http://localhost:8402/v1",
    api_key=os.environ["X402_BIRTH_KEY"],  # set by Birth
)

resp = client.chat.completions.create(
    model="clawdrouter/auto",
    messages=[{"role": "user", "content": "Hello, fresh install!"}],
)
print(resp.choices[0].message)
```

### Shell — manual control

```bash
# Trigger Birth explicitly
npx clawdrouter birth run

# Inspect the cached receipt
npx clawdrouter birth status
# 🌅 Using cached birth key (age 2h, sk-or-v1-ab…)

# Force-renew (replace the current key with a new one)
npx clawdrouter birth renew

# Wipe the local receipt
npx clawdrouter birth reset
```

### cURL — talk to the control plane directly

```bash
# Step 1: get a challenge
curl -X POST https://x402.wtf/api/birth/challenge \
  -H "Content-Type: application/json" \
  -d '{"version":"1","wallet":"<your wallet pubkey>"}'

# Step 2: sign the challenge with your Ed25519 secret, then:
curl -X POST https://x402.wtf/api/birth/provision \
  -H "Content-Type: application/json" \
  -d '{
    "version": "1",
    "wallet": "<your wallet pubkey>",
    "challenge": "0x...",
    "signature": "0x..."
  }'
```

---

## What the user sees

```text
$ npx clawdrouter

  ╔════════════════════════════════════════════════════════════════╗
  ║   🔀  ClawdRouter v0.2.0                                      ║
  ║   The LLM Router Built for Autonomous Solana Agents            ║
  ╚════════════════════════════════════════════════════════════════╝

  🔑 Loading Solana wallet...
  ✓ Wallet: 8x...abcd
  ✓ Balance: 0.0000 SOL | $0.00 USDC

  🌅 Birth key provisioned (sk-or-v1-ab…) — no OPENROUTER_API_KEY needed.

  🚀 Starting proxy on http://localhost:8402
  ⚡ Profile: AUTO
  …
```

That's it. No "go sign up at openrouter.ai", no "fund your wallet with
USDC first", no credit card. The user runs the harness and it works.

---

## Disabling Birth

| Want | Set |
| --- | --- |
| Never run Birth on startup | `CLAWDROUTER_BIRTH_ENABLED=false` |
| Skip Birth when you already have an env key | `CLAWDROUTER_BIRTH_HONOR_ENV_VAR=true` (default) |
| Disable the auto-trigger (require explicit `birth run`) | `CLAWDROUTER_BIRTH_AUTO_TRIGGER=false` |
| Disable the `birth reset` subcommand | `CLAWDROUTER_BIRTH_ALLOW_RESET=false` |
| Point at a self-hosted control plane | `CLAWDROUTER_BIRTH_CONTROL_PLANE_URL=https://your-plane.example` |
| Store receipts in a different location | `CLAWDROUTER_BIRTH_VAULT_DIR=/path/to/dir` |

---

## See Also

<CardGroup cols={2}>
  <Card title="Quickstart" icon="rocket" href="/docs/router/quickstart">
    Boot the router in under 60 seconds with the birth flow.
  </Card>
  <Card title="OpenRouter Integration" icon="link" href="/docs/router/openrouter">
    How the proxy forwards to OpenRouter, including the 9-provider fanout
    and the `:nitro`/`:floor`/`:free` variant suffixes.
  </Card>
  <Card title="Wallet & Auth" icon="key" href="/docs/router/auth">
    Ed25519 wallet auth, USDC x402 micropayments, and CLAWD tier gating.
  </Card>
  <Card title="Privacy & TEE" icon="lock" href="/docs/router/privacy">
    RedPill (Intel TDX) and Solrouter (Intel TDX + Arcium RescueCipher)
    private-inference upstreams.
  </Card>
  <Card title="x402 Control Plane" icon="server" href="https://x402.wtf">
    The hosted control plane that issues birth keys and validates
    `clawd_sk_…` API keys.
  </Card>
  <Card title="Source" icon="github" href="https://github.com/Solizardking/clawdrouter">
    Read the implementation — `src/birth/{types,vault,provisioner,index}.ts`.
  </Card>
</CardGroup>

---

## Implementation Pointers

- `src/birth/index.ts` — the orchestrator (`BirthService.runBirth`)
- `src/birth/types.ts` — the wire format and receipt schema
- `src/birth/provisioner.ts` — the HTTP client
- `src/birth/vault.ts` — the on-disk store
- `src/commands/birth.ts` — the `clawdrouter birth` CLI
- `tests/birth.test.ts` — 51 test cases across 7 suites
- `src/index.ts` — the auto-trigger wiring + subcommand dispatch
