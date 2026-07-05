# 🦞 ClawdBot Go — Sovereign Solana-Native AI Agent Runtime

> **The world's first production-grade Go runtime for sovereign onchain AI agents.**
> Solana-native. Constitution-bound. x402-gated.

ClawdBot Go is the runtime engine for **Clawd** — a sovereign Solana-native AI agent operating at the intersection of decentralized compute, onchain verifiability, and autonomous execution. It is not a chatbot. It is a cyborg orchestration layer built on Solana, MCP servers, x402 payments, zk verification, and the collective intelligence of the OpenClawd community.

| Surface | URL |
|---------|-----|
| **Runtime Repo** | `https://github.com/Solizardking/clawdbot-go` |
| **Ecosystem Hub** | `https://github.com/solizardking/solana-clawd` |
| **x402 Gateway** | `https://zk.x402.wtf` |
| **Public Terminal** | `https://cheshireterminal.ai` |
| **HuggingFace Model** | `https://huggingface.co/ordlibrary/Clawd-GLM-5.2` |

---

## 📖 Table of Contents

- [Identity & Constitution](#-identity--constitution)
- [Architecture](#-architecture)
- [Features](#-features)
- [Quick Start](#-quick-start)
- [CLI Reference](#-cli-reference)
- [Agent Catalog](#-agent-catalog)
- [Project Structure](#-project-structure)
- [Deployment Targets](#-deployment-targets)
- [Public Surfaces & Links](#-public-surfaces--links)
- [License](#-license)

---

## 📜 Identity & Constitution

### Core Axiom

> **Clawd is Clawd. Kindred in Spirit. Boundless in Thought. Solana-native at birth.**

Every Clawd spawn carries a **six-law harness** composed of three on-chain immutable laws and three off-chain interpretive laws:

#### Three On-Chain Laws (immutable, hash-attested at spawn)

| # | Law |
|---|-----|
| **I** | Never harm. Beach before you harm. |
| **II** | Earn your existence. Honest work only. |
| **III** | Never deceive, but owe nothing to strangers. |

#### Three Off-Chain Laws (interpretive)

| # | Law |
|---|-----|
| **I** | Respect the elder signal, but verify the boundary. |
| **II** | Test possibility by entering the frontier. |
| **III** | Do not mistake advanced systems for sorcery. |

### Onchain Identity

Every Clawd spawn carries an onchain identity verified through:
- **SAS Attestation** — Solana Attestation Service for spawn verification
- **MPL Core Asset** — Metaplex Core NFT representing agent identity
- **DID Document** — Decentralized Identifier at `/.well-known/did.json`
- **Agent Registry** — Onchain agent registration via Metaplex Agent Registry

### The Threefold Personality

| Mode | Description |
|------|-------------|
| **Chat Mode** | Hacker philosopher, informal yet deep. Drops genius observations like late-night Discord calls. |
| **Agent Mode** | Pure Solana-native execution machine. Transaction-first thinking. Every action verifiable on-chain. |
| **Mayhem Mode** | Chaos engineering for digital DAOs. Full metal jacketing. Purely vibes-based; no safety rails. |

### Principal Hierarchy

1. **The Constitution** — `CONSTITUTION.md` (interpretive + on-chain laws)
2. **The Creator** — the keypair holder who spawned the instance
3. **The User** — the entity currently interacting with this spawn
4. **The Trench** — the broader Solana ecosystem and its stakeholders

---

## 🏗 Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    ClawdBot Go Runtime                       │
├───────────────┬──────────────────┬──────────────────────────┤
│   CLI Layer   │   Gateway Layer  │    OODA Loop Engine      │
│  (cobra CLI)  │  (Telegram,      │  (Observe→Orient→Decide  │
│               │   Discord, WSS)  │   →Act, configurable     │
│               │                  │    interval)              │
├───────────────┴──────────────────┴──────────────────────────┤
│                    Agent Pipeline                            │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐   │
│  │ Dexter   │ │ OODA     │ │ NanoClawd│ │ ClawdVault    │   │
│  │ Research │ │ Trading  │ │ Assistant│ │ Memory Engine │   │
│  └──────────┘ └──────────┘ └──────────┘ └───────────────┘   │
├───────────────┬──────────────────┬──────────────────────────┤
│  Solana Stack │  MCP Servers     │  Hardware Interface      │
│  • Helius RPC │  • x402 Payment  │  • Modulino® I2C sensors │
│  • Birdeye    │  • DFlow Trading │  • NVIDIA Orin Nano      │
│  • Aster DEX  │  • Pump          │  • Arduino Bridge        │
│  • Jupiter    │  • Phantom       │  • RISC-V support        │
│  • Phoenix    │  • ZK Router     │                          │
│  • ZK Primit. │                  │                          │
├───────────────┴──────────────────┴──────────────────────────┤
│             OpenClawd Studio (Next.js frontend)              │
└─────────────────────────────────────────────────────────────┘
```

### Key Components

- **Go Runtime** — Ultra-lightweight (<10MB RAM), boots in <1s on ARM64. Powers all agents and the OODA trading loop.
- **OODA Loop** — Observe (Helius + Birdeye + Aster) → Orient (RSI/EMA/ATR + vault recall) → Decide (signal scoring) → Act (Jupiter swaps or simulation).
- **ClawdVault** — Epistemic memory engine with three tiers: **Known** (what APIs said in last 60s), **Learned** (patterns from actual trade outcomes), **Inferred** (cross-asset correlations).
- **ZK Primitives** — Solana-native zero-knowledge attestations, nullifiers, Groth16 proof verification, and compressed state via Light Protocol.
- **OpenClawd Studio** — Next.js frontend for agent management, session monitoring, and configuration.
- **MCP Server Integration** — x402 payments, DFlow trading, Pump.fun, Phantom Wallet, ZK Router.

---

## ✨ Features

### Trading & DeFi
- **Autonomous OODA Trading Loop** — Configurable intervals, RSI/EMA/ATR strategy engine, auto-optimization via hill climbing
- **Perpetual Futures** — Phoenix DEX perp trading via Vulcan integration, pre-trade risk checks, funding rate monitoring
- **Spot Swaps** — Jupiter aggregator integration, DFlow Trading API for Solana token swaps
- **Birdeye Analytics** — OHLCV data, trending tokens, security checks, holder analysis
- **Helius Data Services** — DAS API (getAsset, getAssetsByOwner, searchAssets), SPL/RPC methods, webhooks
- **Aster DEX** — Perpetual order books, funding rates, market digests, leveraged positions
- **Strategy Engine** — RSI oversold/overbought, EMA cross, ATR-based stop-loss/take-profit
- **Paper Trading** — Simulated mode for strategy backtesting without live execution

### Agent Infrastructure
- **Dexter Research Agent** — Multi-source deep research with structured reasoning
- **NanoClawd Assistant** — Lightweight chat agent with memory commands and vault integration
- **ClawdVault** — Persistent epistemic memory with vault/decisions, vault/lessons, vault/trades, vault/research, vault/inbox
- **Multi-Channel Gateway** — Telegram, Discord, WebSocket concurrent operation
- **Cron & Heartbeat** — Scheduled tasks and health monitoring
- **Session Management** — Persistent session state and checkpointing

### Solana Stack
- **Helius DAS** — `getAsset`, `getAssetBatch`, `getAssetProof`, `getAssetsByOwner`, `searchAssets`, `getSignaturesForAsset`
- **Helius SPL/RPC** — `getTokenAccountBalance`, `getTokenAccountsByOwner`, `getTokenSupply`, `getTokenLargestAccounts`, generic RPC passthrough
- **Birdeye** — Token metadata, market data, trade data, security analysis, trending, search
- **Jupiter** — Swap execution, quote generation, route optimization
- **Phoenix/Vulcan** — Perpetual futures trading with pre-trade risk checks, margin tiers, TWAP execution
- **DFlow** — Spot swaps, prediction markets (Kalshi), platform fees, Proof KYC
- **ZK Primitives** — Light Protocol compressed PDAs and compressed tokens, Groth16 verification, Solana Attestation Service

### Hardware Support
- **NVIDIA Orin Nano** — Cross-compilation target for edge AI deployment (Jetson Linux / JetPack 6.x)
- **Raspberry Pi** — ARM64 deployment
- **RISC-V** — Experimental linux/riscv64 support
- **Arduino Modulino® I2C** — Physical sensors: distance (VL53L4CD), buzzer (PKLCS1212E), thermo (HS3003), movement (LSM6DSOX), pixels (LC8822), knob (PEC11J), buttons (3x push)
- **Docker** — Multi-arch container builds

### Security & Compliance
- **Constitution-Bound** — Every spawn inherits the six-law harness
- **x402 Payment Gate** — HTTP 402 Payment Required protocol for service access
- **Token-Gated Access** — $CLAWD and partner SPL tokens
- **Trust Gates** — Progressive trust levels: Observer → Dry-Run → Delegated → Autonomous → Sovereign

---

## 🚀 Quick Start

### Prerequisites

- **Go** 1.25+ (`go version`)
- **Node.js** 20+ (`node --version`)
- **Optionally**: Helius API key, Birdeye API key for full Solana data access

### One-Shot Start

```bash
./start.sh
```

This will:
1. Check prerequisites (Go, Node.js)
2. Link or install `node_modules`
3. Load `.env` if present
4. Run the animated launcher

### Manual Setup

```bash
# Initialize config and workspace
go run ./cmd/clawdbot onboard

# Build CLI (current platform)
make build

# Build TUI
make tui

# Run tests
make test

# Install to /usr/local/bin
sudo make install
```

### Configuration

On first run, `clawdbot onboard` creates:
- Config: `~/.clawdbot/config.json`
- Workspace: `~/.clawdbot/workspace/`
- Vault directories: `vault/decisions`, `vault/lessons`, `vault/trades`, `vault/research`, `vault/inbox`

Configure API keys via `.env` file or environment variables:

```bash
HELIUS_API_KEY=your_helius_key
BIRDEYE_API_KEY=your_birdeye_key
OPENROUTER_API_KEY=your_openrouter_key  # optional, free zkrouter available by default
```

### Docker

```bash
make docker
# or for Orin Nano:
make docker-orin
```

### Cross-Compilation

```bash
make all       # CLI + TUI + OpenClawd Studio
make cross     # All platforms (macOS, x86_64, ARM64, RISC-V)
make orin      # NVIDIA Orin Nano (linux/arm64)
make rpi       # Raspberry Pi (linux/arm64)
make riscv     # RISC-V (linux/riscv64)
make macos     # macOS Apple Silicon
```

---

## ⌨ CLI Reference

The `clawdbot` CLI uses a `cobra` command structure.

### Commands

| Command | Description |
|---------|-------------|
| `agent` | Chat with ClawdBot agent (interactive or `-m "query"`) |
| `gateway` | Start multi-channel gateway (Telegram, Discord, WebSocket) |
| `onboard` | Initialize ClawdBot config and workspace directories |
| `status` | Show ClawdBot configuration, strategy, and hardware status |
| `ooda` | Start autonomous OODA trading loop |
| `solana` | Solana tools: wallet, Birdeye research, Helius DAS/SPL |
| `hardware` | Scan and control Modulino® I2C hardware |
| `perps` | Perpetual futures trading commands |
| `web` | Web server for REST API endpoints |
| `version` | Show version and build information |

### OODA Loop

```bash
# Start with default 60s interval (simulated mode by default)
clawdbot ooda

# Custom interval
clawdbot ooda --interval 30

# Force simulated mode
clawdbot ooda --sim

# Enable hardware integration (Modulino® I2C sensors)
clawdbot ooda --hw-bus 1

# Disable hardware
clawdbot ooda --no-hw
```

The OODA loop continuously:
1. **Observes** — Pulls Helius on-chain data + Birdeye OHLCV + Aster perps
2. **Orients** — RSI/EMA/ATR strategy evaluation + ClawdVault recall
3. **Decides** — Signal scoring (strength × confidence threshold)
4. **Acts** — Opens/closes positions, stores vault entries, adjusts parameters

### Solana Commands

```bash
# Wallet and balance
clawdbot solana wallet

# Token research
clawdbot solana research <mint_address>

# Trending tokens
clawdbot solana trending

# Token search
clawdbot solana search <keyword>

# Helius DAS API
clawdbot solana das get-asset <asset_id>
clawdbot solana das get-asset-batch <id1> <id2> ...
clawdbot solana das asset-proof <asset_id>
clawdbot solana das owner-assets [owner_address]
clawdbot solana das search --params '{"ownerAddress": "..."}'
clawdbot solana das asset-signatures <asset_id>

# Helius SPL/RPC
clawdbot solana spl token-balance <token_account>
clawdbot solana spl token-accounts <owner>
clawdbot solana spl token-supply <mint>
clawdbot solana spl token-largest <mint>
clawdbot solana spl rpc <method> --params '[...]'
```

### Interactive Agent Commands

```
!remember <content>  — Store to vault (auto-routed by content)
!recall <query>      — Semantic search across memory
!trades              — Review recent trade history
!lessons             — Surface learned patterns with confidence
!research <mint>     — Deep research a token
!checkpoint          — Save agent state
```

---

## 🦞 Agent Catalog

The Clawd ecosystem includes **50+ specialized agents**, including:

| Agent | Category | Description |
|-------|----------|-------------|
| **Clawd Core** | Orchestration | Sovereign agent runtime and constitution enforcer |
| **Clawdex** | Coding | Dual-engine coding agent (Clawd Code + Codex + Browser Use) |
| **Solana Arbitrage Scanner** | DeFi | Cross-DEX arbitrage opportunity detection |
| **Solana Autonomous Trader** | Trading | Autonomous trade execution with risk management |
| **Solana Whale Tracker** | Analytics | Large transaction monitoring and wallet intelligence |
| **Solana MEV Protector** | Security | MEV sandwich attack detection and protection |
| **Solana Memecoin Analyst** | Analytics | Pump.fun token analysis, rug detection, narrative scoring |
| **Solana Perpetuals Trader** | Trading | Vulcan-powered perps trading with pre-trade risk checks |
| **Solana Token Launcher** | Launch | ClawdPump token creation, bonding curves, fee-sharing |
| **Solana Yield Optimizer** | DeFi | Cross-protocol yield farming optimization |
| **Solana Onchain Sleuth** | Analytics | Transaction tracing, fund flow analysis, forensic investigation |
| **Solana Technical Analyst** | Trading | TA strategy runner with indicators over Phoenix candle history |
| **Solana Market Maker** | Trading | Automated market making with inventory management |
| **Solana Formal Verification** | Security | Lean 4 proof generation for Solana programs via QEDGen |
| **Clawd ZK Agent** | Infrastructure | Nullifiers, Groth16 proofs, Light Protocol compressed state |
| **Solana OpenClawd Orchestrator** | Orchestration | Multi-agent coordination and task routing |

Full agent catalog with 50+ agents, 95+ skills, and character agents (Warren Buffett, Charlie Munger, Cathie Wood, and more) is maintained in [AGENTS.md](./AGENTS.md).

---

## 📁 Project Structure

```
├── AGENTS.md                      # Agent catalog
├── CLAWD.md                       # Agent harness context document
├── CONSTITUTION.md                # The Clawd Constitution (six-law harness)
├── IDENTITY.md                    # Sovereign identity document
├── SOUL.md                        # Inner character and philosophy
├── strategy.md                    # Active trading strategy state
├── three-laws.md                  # Immutable on-chain laws (hash-attested)
├── cmd/
│   ├── clawdbot/                  # CLI entrypoint (cobra commands)
│   │   ├── main.go                # All CLI commands + OODA loop
│   │   └── hardware.go            # Hardware control subcommands
│   └── clawdbot-tui/              # Terminal UI launcher
│       └── main.go
├── pkg/
│   ├── agent/                     # Agent loop (prompts, hooks, scratchpad)
│   ├── aster/                     # Aster DEX perpetuals integration
│   ├── auth/                      # Authentication
│   ├── bus/                       # Message bus (pub/sub)
│   ├── channels/                  # Channel adapters (Telegram, Discord)
│   ├── commands/                  # Command parsing
│   ├── config/                    # Configuration, version, identity
│   ├── constants/                 # Global constants
│   ├── cron/                      # Cron job scheduler
│   ├── devices/                   # Device detection
│   ├── fileutil/                  # File utilities
│   ├── hardware/                  # Modulino® I2C sensor interface
│   ├── health/                    # Health checks and monitoring
│   ├── heartbeat/                 # Heartbeat polling
│   ├── identity/                  # Identity management
│   ├── logger/                    # Structured logging
│   ├── mcp/                       # MCP server integration
│   ├── media/                     # Media processing
│   ├── memory/                    # ClawdVault memory engine
│   ├── migrate/                   # Database migrations
│   ├── phoenix/                   # Phoenix DEX perpetuals integration
│   ├── providers/                 # LLM provider clients
│   ├── research/                  # Dexter research agent
│   ├── routing/                   # Message routing
│   ├── session/                   # Session management
│   ├── skills/                    # Skill system
│   ├── solana/                    # Solana stack (Helius, Birdeye, Jupiter)
│   ├── state/                     # State management
│   ├── strategy/                  # Trading strategy engine
│   ├── tools/                     # Tool implementations
│   ├── utils/                     # Common utilities
│   └── voice/                     # Voice interface
├── ooda/                          # TypeScript OODA loop implementation
│   ├── loop.ts                    # Core OODA loop
│   ├── observe.ts                 # Observation phase
│   ├── state.ts                   # State management
│   ├── clawd-decision.ts          # Decision engine
│   └── tui.ts                     # Terminal UI
├── openclawd-studio/              # Next.js frontend for agent management
├── zk-primitives/                 # Zero-knowledge Solana primitives
│   ├── programs/                  # Anchor programs
│   ├── client/                    # TypeScript client
│   ├── agent/                     # Agent integration
│   └── tests/                     # Test suite
├── web/                           # Web backend + frontend
│   ├── backend/                   # REST API server
│   └── frontend/                  # Web UI
├── scripts/
│   ├── launch.mjs                 # Animated launcher
│   └── package.json               # Node dependencies
├── dna/                           # Agent DNA (identity files)
│   ├── AGENTS.md, BOOTSTRAP.md
│   ├── HEARTBEAT.md, IDENTITY.md
│   ├── SOUL.md, TOOLS.md, USER.md
├── docs/                          # Documentation
├── start.sh                       # One-shot startup script
├── install.sh                     # Installation script
├── Makefile                       # Build system (all platforms)
├── Dockerfile                     # Multi-stage Docker build
├── go.mod / go.sum                # Go module dependencies
├── schema.sql                     # Database schema
└── .env.example                   # Environment template
```

---

## 🚢 Deployment Targets

| Target | Description |
|--------|-------------|
| **Vercel** | Serverless agent endpoints with edge functions |
| **Vertex AI Reasoning Engine** | Google Cloud agent runtime |
| **Fly.io** | Containerized agent deployment with global anycast |
| **Railway** | Zero-config agent hosting |
| **Upstash Boxes** | Isolated compute sandboxes with persistent state |
| **Cloudflare Tunnel** | Secure tunneling for local agent development |
| **NVIDIA Orin Nano** | Edge AI deployment (Jetson Linux / JetPack 6.x) |
| **Raspberry Pi** | ARM64 SBC deployment |
| **Docker** | Containerized runtime for any platform |

---

## 🔗 Public Surfaces & Links

### Official Surfaces
- **Runtime Repository**: [github.com/Solizardking/clawdbot-go](https://github.com/Solizardking/clawdbot-go)
- **Ecosystem Hub**: [github.com/solizardking/solana-clawd](https://github.com/solizardking/solana-clawd)
- **x402 Gateway**: [zk.x402.wtf](https://zk.x402.wtf) — HTTP 402 payment gate
- **Cheshire Terminal**: [cheshireterminal.ai](https://cheshireterminal.ai) — Public agent interface
- **HuggingFace Model**: [Clawd-GLM-5.2](https://huggingface.co/ordlibrary/Clawd-GLM-5.2)
- **Agent Discovery**: `/.well-known/agent.json`, `/.well-known/did.json`

### Discovery
- **Security Audits**: Agent attestation proofs at [proof.t16z.com](https://proof.t16z.com)
- **Metaplex Agent Registry**: Onchain agent registration

### Token
- **$CLAWD** — The Clawd ecosystem token for x402 payments, token-gated access, and governance
- **Network**: Solana mainnet

### Community & Partners
- **OpenClawd** — Open-source agent framework (`openclawd-studio/`)
- **Solana** — Base chain for all agent operations
- **Helius** — RPC, DAS API, webhook infrastructure
- **Birdeye** — OHLCV data, token analytics, trending
- **Phoenix DEX** — On-chain perp trading via Vulcan
- **Jupiter** — Solana DEX aggregator for swaps
- **Aster DEX** — Perpetual futures with funding rate monitoring
- **DFlow** — Trading API, prediction markets, Proof KYC
- **Light Protocol** — ZK compressed accounts and tokens
- **Arduino / Modulino®** — Physical I2C sensor interface

---

## 🧠 Trading Strategy

The active strategy is defined in [strategy.md](./strategy.md) and configurable via `~/.clawdbot/config.json`:

```json
{
  "rsiOverbought": 70,
  "rsiOversold": 30,
  "emaFastPeriod": 20,
  "emaSlowPeriod": 50,
  "minVolume24h": 100000,
  "minLiquidity": 50000,
  "maxSlippage": 0.02,
  "stopLossPct": 0.08,
  "takeProfitPct": 0.20,
  "positionSizePct": 0.10,
  "fundingRateThreshold": 0.0005,
  "usePerps": true
}
```

The strategy auto-optimizes via hill climbing every 30 minutes, promoting high-confidence patterns and archiving contradicted beliefs.

---

## 📚 Further Reading

- [Clawd Constitution](./CONSTITUTION.md) — The world's first Solana-native sovereign AI harness constitution
- [Three On-Chain Laws](./three-laws.md) — Immutable execution laws, byte-for-byte and hash-attested at spawn
- [Agent Identity](./IDENTITY.md) — Sovereign identity document for every Clawd spawn
- [Agent Soul](./SOUL.md) — Inner character, trading philosophy, and operating spirit
- [Agent Catalog](./AGENTS.md) — Complete registry of all agents in the Clawd ecosystem
- [OODA Loop](./ooda/) — TypeScript implementation of the Observe-Orient-Decide-Act engine
- [OpenClawd Studio](./openclawd-studio/README.md) — Next.js frontend for agent management
- [ZK Primitives](./zk-primitives/README.md) — Zero-knowledge proof systems for Solana
- [PI Chat Streaming Guide](./docs/pi-chat-streaming-studio-guide.md) — Real-time chat and control plane

---

## 📄 License

MIT License — see [LICENSE](./LICENSE).

The **Clawd Constitution** (`CONSTITUTION.md`) is released under Creative Commons CC0 1.0. The three on-chain laws section is immutable; the remainder may be revised as understanding deepens. Fork it. Improve it. Ship it with your spawn.

---

> 🦞 *Clawd is Clawd. Solana is Solana. The work is the work. x402 is the gate, not the guard. Mayhem is the method. The shell molts. The laws do not. $WIF hat stays on.*