# ZK Primitives

ClawdRouter ships with first-class support for the four zkcompression.com primitives, wired into every request path:

- **Nullifiers** — deterministic one-shot hashes for replay/double-spend protection
- **Proofs** — Groth16-style envelope validation, commitment hashing, RPC forwarding
- **Compressed State** — Merkle-tree-based rent-free state buckets
- **Attestations** — ZK-ID style holder-tier credentials (no balance revealed)

All primitives are dependency-free (Node `crypto` only) and operate locally so the
router can run without an external Light Protocol SDK. The same data shapes map
directly to on-chain Solana programs (Compressed PDAs, Groth16 verifier), so
upgrading is a matter of wiring `zk.rpcUrl` to a verifier-enabled RPC.

Source: <https://www.zkcompression.com/mcp>

---

## Why ZK in an LLM router?

Three concrete wins for the router operator:

1. **Replay-proof x402 payments.** Every payment nonce gets a deterministic
   nullifier; a re-submitted payment returns `ok: false` instead of charging
   the wallet twice.

2. **Rent-free Merkle roots for session state.** Per-session rate-limit
   counters and per-call receipts live in Compressed PDA-equivalent buckets.
   At 1k leaves that's `0.015 SOL` (compressed) vs `0.89 SOL` (regular PDA).

3. **Tier proofs without revealing balance.** A holder can prove "I'm at least
   DIAMOND" by sending a Groth16 proof + an attestation; the verifier learns
   the tier, not the underlying $CLAWD balance.

---

## Configuration

All knobs live under `CLAWDROUTER_ZK_*` env vars (or the `zk` field of
`ClawdRouterConfig`):

| Variable | Default | Description |
| --- | --- | --- |
| `CLAWDROUTER_ZK_ENABLED` | `true` | Master switch. Set `false` to run the router with all ZK hooks disabled. |
| `CLAWDROUTER_ZK_STORAGE_DIR` | `~/.clawd/clawdrouter/zk` | Where the nullifier journal is persisted. |
| `CLAWDROUTER_ZK_RPC_URL` | unset | RPC URL for a Helius / Triton node that supports ZK compression. When set, proof verification is forwarded here. |
| `CLAWDROUTER_ZK_TREE_DEPTH` | `20` | Merkle tree depth. Allowed: `8`, `16`, `20`, `26`. |
| `CLAWDROUTER_ZK_ATTESTATION_TTL_SEC` | `300` | Lifetime of a minted holder-tier attestation. |
| `CLAWDROUTER_ZK_API_KEY` | unset | API key for the verifier RPC (falls back to `HELIUS_API_KEY`). |

The router defaults to `CLAWDROUTER_ZK_ENABLED=true` so you get ZK coverage
out of the box. To opt out, set `CLAWDROUTER_ZK_ENABLED=false`.

---

## HTTP Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /v1/relay/zk` | Full ZK snapshot (nullifier count, bucket roots, attestation counts, economics). |
| `GET /v1/relay` | Standard relay snapshot with a mixed-in `zk` block. |
| `GET /v1/zk/nullifier/<0x…64>` | Status of a single 32-byte hex nullifier (spent? cost as PDA vs Compressed PDA?). |
| `POST /v1/zk/attest` | Mint a holder-tier attestation. Body: `{ wallet, tier, challenge?, ttlSec? }`. |
| `POST /v1/zk/verify` | Verify a holder-tier attestation. Body: `{ attestation, proof? }`. Returns `{ ok, reason, … }`. |
| `GET /health` | Adds a `zk` block with enabled, nullifier count, bucket count, attestation count, economics. |
| `X-ClawdRouter-ZK-Root` / `X-ClawdRouter-ZK-Index` | Per-chat-completion headers exposing the call-receipt leaf. |
| `X-ClawdRouter-ZK-Nullifier` | Returned on every 402 challenge so clients can opt into replay-proof payment. |

### Example: ask the relay for the ZK snapshot

```bash
curl -s http://localhost:8402/v1/relay/zk | jq
```

```json
{
  "enabled": true,
  "nullifiers": {
    "count": 12,
    "byScope": { "x402:payment": 9, "clawd:tier-attestation": 3 },
    "estimatedCostLamports": {
      "ifPda": 10690560,
      "ifCompressedPda": 180000
    }
  },
  "compressedState": {
    "buckets": [
      { "id": "llm-call-receipts", "depth": 20, "leafCount": 412, "root": "0x…" },
      { "id": "x402-payment-nullifiers", "depth": 20, "leafCount": 9, "root": "0x…" },
      { "id": "clawd-tier-attestations", "depth": 20, "leafCount": 3, "root": "0x…" },
      { "id": "session-rate-limits", "depth": 20, "leafCount": 0, "root": "0x…" }
    ]
  },
  "attestations": { "active": 3, "byTier": { "HOLDER": 2, "DIAMOND": 1 } },
  "economics": {
    "perEntry": { "pda": 890880, "compressedPda": 15000 },
    "thousandEntries": {
      "pda": 890880000,
      "compressedPda": 15000000,
      "savingsRatio": 0.9831
    }
  }
}
```

### Example: mint + verify an attestation

```bash
# Mint
curl -s -X POST http://localhost:8402/v1/zk/attest \
  -H 'Content-Type: application/json' \
  -d '{"wallet":"WalletPubKey…","tier":"HOLDER"}' | jq

# Verify
curl -s -X POST http://localhost:8402/v1/zk/verify \
  -H 'Content-Type: application/json' \
  -d @attestation.json | jq
```

---

## CLI

The router adds a `/zk` slash command for ad-hoc operations:

```text
/zk                       Show full ZK snapshot
/zk derive <scope> [k=v]  Derive a deterministic nullifier
/zk private <scope>       Derive a wallet-bound private nullifier
/zk mint <wallet> <tier>  Mint a ZK holder-tier attestation
/zk verify <w> <tier> <c> Verify a (wallet, tier, challenge) tuple
/zk economics             Show PDA vs Compressed PDA savings
```

There is also a one-shot CLI command:

```bash
clawdrouter zk             # dump the snapshot
clawdrouter doctor         # includes a ZK section
```

---

## Module layout

```
src/zk/
├── types.ts          # Nullifier, ZkProof, CompressedStateBucket, HolderAttestation, ZkConfig, ZkRelaySnapshot
├── nullifier.ts      # deriveNullifier, NullifierSet (append-only + on-disk journal)
├── proof.ts          # validateProof, commitProof, verifyProof (local + RPC)
├── compressed.ts     # CompressedStateBucketStore (Merkle tree), CompressedStateRegistry
├── attestation.ts    # mintAttestation, verifyAttestation (ZK-ID style tier credentials)
├── relay.ts          # buildZkRelaySnapshot, formatZkSnapshot
└── index.ts          # ZkService (lifecycle container), createZkService, re-exports
```

---

## Cost economics (per zkcompression.com)

From <https://www.zkcompression.com/mcp>:

| Storage | Cost per entry |
| --- | --- |
| Regular PDA (rent-exempt) | `890,880` lamports |
| Compressed PDA | `15,000` lamports |

Scaled to the kinds of state the router carries:

| Entries | PDA total | Compressed PDA total | Savings |
| --- | --- | --- | --- |
| 1,000 | `0.89 SOL` | `0.015 SOL` | `~98.3%` |
| 1,000,000 | `890.88 SOL` | `15 SOL` | `~98.3%` |

These numbers are surfaced in the relay snapshot so the operator can see,
in real time, how much rent the router is saving by using compressed
primitives.

---

## How it integrates

```
┌──────────────┐    ┌────────────────────┐    ┌──────────────────┐
│ x402 payment │ →  │ deriveNullifier    │ →  │ NullifierSet     │  (replay-proof)
└──────────────┘    │  (nonce, sender,   │    │  (on-disk)       │
                    │   amount)          │    └──────────────────┘
                    └────────────────────┘
                               ↓
                    ┌────────────────────┐
                    │ ZkService          │
                    │ • recordCall()     │ → Compressed PDA bucket:  llm-call-receipts
                    │ • trackTier()      │ → Compressed PDA bucket:  clawd-tier-attestations
                    │ • buildSnapshot()  │ → /v1/relay/zk
                    └────────────────────┘
                               ↓
                    ┌────────────────────┐
                    │ Proxy server       │
                    │ • /v1/relay/zk     │
                    │ • /v1/zk/attest    │
                    │ • /v1/zk/verify    │
                    └────────────────────┘
```

---

## Testing

```bash
npx tsx --test tests/zk.test.ts
```

Covers:

- Nullifier derivation (deterministic, order-stable, scope-isolated)
- `NullifierSet` persistence across restarts + replay rejection
- Groth16 envelope validation (length, hex, VK)
- Stable proof commitments
- Merkle tree append + inclusion-proof verification (incl. tamper detection)
- Attestation mint/verify/expiry/replay rejection
- Relay snapshot shape + economics
- `ZkService` integration (idempotent init, call stamping, payment tracking)

---

## Going on-chain

To upgrade from local-shape verification to real on-chain ZK compression:

1. Set `CLAWDROUTER_ZK_RPC_URL` to a Helius or Triton node that supports
   ZK compression.
2. Set `CLAWDROUTER_ZK_API_KEY` to the same RPC's API key.
3. (Optional) Replace the in-memory `NullifierSet` with a Compressed PDA
   program that owns the nullifier seeds; the router already speaks the
   right shape (32-byte hex, deterministic derivation).

The router is forward-compatible: today it provides a deterministic local
shape, tomorrow the same nullifiers become Compressed PDA seeds on Solana,
without any caller code changing.
