---
name: ore-master
version: 1.0.0
description: ORE v3 crypto mining protocol agent — Solana program automation, mining rewards (ORE + SOL), board deployment, automation configuration, admin operations, and pool management. Bundles the ORE on-chain program, API, CLI, and deployment tooling.
homepage: https://x402.wtf/skills/ore-master
author: Clawd
license: MIT
tags: [ore, mining, solana, onchain, automation, rewards]
---

# ORE Master Skill

> Operate the ORE v3 mining protocol — board deploy, automation, claim ORE + SOL, admin ops.

## When to Use

- "deploy SOL to the ORE board"
- "claim my ORE rewards"
- "set up mining automation"
- "checkpoint the current ORE round"
- "reload SOL into automation"
- "show ORE board state"
- "reset the ORE board" (admin)

## ORE Instructions

| Instruction | Purpose |
| --- | --- |
| `Deploy` | Deploys SOL to claim space on the board |
| `ClaimORE` | Claims ORE mining rewards |
| `ClaimSOL` | Claims SOL mining rewards |
| `Automate` | Configures a new automation |
| `Checkpoint` | Checkpoints rewards from a prior round |
| `ReloadSOL` | Reloads SOL mining rewards into automation |
| `Reset` | Resets the board for a new round (admin) |
| `Initialize` | Initializes program variables |
| `Log` | Logs non-truncatable event data |

## Bundled Tooling

| Component | Path | Purpose |
| --- | --- | --- |
| Program | `program/` | Anchor-style on-chain program (Rust) |
| API | `api/` | TypeScript SDK + Rust API client |
| CLI | `cli/` | Standalone binary for manual ops |
| Localnet | `localnet.sh` | Spin up a local validator + program for testing |
| Changelog | `changelog/` | Version-by-version protocol changes |
| DEPLOY.md | `DEPLOY.md` | Step-by-step mainnet / devnet deploy guide |
| SECURITY.md | `SECURITY.md` | Audit notes, admin key handling, pause behavior |

## Configuration

Set in `~/.clawd-code/.env`:

```bash
ORE_PROGRAM_ID=oreXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
ORE_RPC_URL=https://api.mainnet-beta.solana.com
ORE_ADMIN_KEYPAIR=/secure/path/to/admin.json
ORE_AUTOMATION_ENABLED=true
ORE_AUTOMATION_MAX_LAMPORTS=1000000000  # 1 SOL
```

## Safety

- Admin operations (`Reset`, `Initialize`) require the admin keypair to be loaded
- Automation runs are bounded by `max_lamports` to prevent over-spend
- All on-chain actions are pre-flighted against the local board state estimate
- Localnet-first workflow — `localnet.sh` spins up validator + program for dry-runs
