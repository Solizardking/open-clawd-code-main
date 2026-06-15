<!--
╔══════════════════════════════════════════════════════════════════════════════╗
║  Open Clawd — animated monorepo README                                       ║
║  Mermaid-friendly · lobster-themed · status badges · full code map           ║
║  Frames: 🦞 → 🦞🦞 → 🦞🦞🦞 → 🦞🦞 → 🦞 (pinch · release · paper)            ║
╚══════════════════════════════════════════════════════════════════════════════╝
-->

<div align="center">

```
   Frame 1 — pinch       Frame 2 — load       Frame 3 — release     Frame 4 — paper
   ───────────────       ───────────────      ────────────────      ───────────────
       🦞                     🦞🦞                🦞🦞🦞                  🦞
      <)))))                <))))))              <)))))))              <))))>
       >==                 >=    =>             >=     =>              >=
      /   \               /        \           /          \           /     \
   ── claws closing ──   ── armed ──         ── snapped ──         ── paper trail ──
```

</div>

<div align="center">

```
                    ▄▄▄██████▄▄▄
                 ▄███████████████▄
               ▄███████████████████▄
             ▄████████▀▀▀▀▀████████▄
           ▄████████▀  🦞  ▀████████▄
          ████████▀  🦞 🦞  ▀████████
         ███████▀    🦞🦞🦞    ▀███████
         ██████   ▄██████████▄   ██████
         ██████  ██████████████  ██████
         ██████  ██████████████  ██████
         ██████▄ ▀████████████▀ ▄██████
         ▀███████▄▄  ▀████▀  ▄▄██████▀
          ▀████████▄▄      ▄▄████████▀
            ▀████████████████████▀
              ▀████████████████▀
                ▀████████████▀
                  ▀▀██████▀▀
```

# 🦞 Open Clawd

> **Sharp claws. Hard shell. Paper-first trades.**
> The Grok-first terminal coding agent with Solana perps built in.

</div>

<div align="center">

[![Version](https://img.shields.io/badge/version-2.0.0-FF5733?style=for-the-badge&logo=semver&logoColor=white)]()
[![License](https://img.shields.io/badge/license-MIT-4ECDC4?style=for-the-badge&logo=opensourceinitiative&logoColor=white)](./LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)]()
[![Bun](https://img.shields.io/badge/bun-%E2%89%A51.0-F9F1E1?style=for-the-badge&logo=bun&logoColor=black)]()
[![xAI](https://img.shields.io/badge/xAI-Grok-FF6B6B?style=for-the-badge&logo=x&logoColor=white)]()
[![Solana](https://img.shields.io/badge/Solana-Phoenix%20Perps-9945FF?style=for-the-badge&logo=solana&logoColor=white)]()
[![MCP](https://img.shields.io/badge/MCP-compatible-00D9FF?style=for-the-badge)]()
[![Codebase](https://img.shields.io/badge/files-238-FFD700?style=for-the-badge)]()

</div>

---

## 📊 Live status board

```
 🦞 Open Clawd v2.0.0 — runtime status
 ════════════════════════════════════════════════════════════════════════════════
 ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰ 100% integrated
 ┌──────────────────────────────────────────────────────────────────────────────┐
 │  v2 canonical   ████████████████████████████░  73/73 files mapped         │
 │  clawd-code     ██████████████████████░░░░░░  19/19 files mapped         │
 │  clawd-grok     ██████████████████████████░░  146/146 files mapped        │
 │  ESP-IDF v5.5   ████████████████████░░░░░░░░  framework checkout only     │
 │  Test harness   ████████████████████████████  1107/1107 passing          │
 │  MCP transports ████████████████░░░░░░░░░░░░  stdio · SSE · WS · sHTTP   │
 │  Providers      ██████████████████████████░░  xAI · OpenRouter · 4 more  │
 │  Phoenix perps  ████████████████████░░░░░░░░  paper-first, sign-only     │
 └──────────────────────────────────────────────────────────────────────────────┘
```

<details>
<summary>🟢 <b>Spin state</b> — toggle the integration meter</summary>

```
 🦞 → arming   ⏳ building   ✅ passing   📦 packed   🚀 shipped
 ```

</details>

---

## 🌊 What just happened (the integration pass)

This repo was just promoted from a loose collection of folders into a **unified monorepo**. Here's every change, with file paths and effects:

| # | File | Status | What it does |
|---|---|---|---|
| 1 | [`package.json`](./package.json) | **created + updated** | Root npm-workspaces monorepo (`v2/`, `clawd-code/`, `clawd-grok/`, `mcp-server/`), three bin aliases (`open-clawd`, `clawd`, `occ`), 17+ monorepo scripts. |
| 2 | [`README.md`](./README.md) | **rewritten** | This file — animated banner, code map, mermaid diagrams, work log, full `core-ai` and `mcp-server` documentation. |
| 3 | [`.gitignore`](./.gitignore) | **rewritten** | Comprehensive rules: Node, Python, ESP-IDF, Bun, IDE, agent state, secrets, keypairs, per-workspace incl. `mcp-server/`. |
| 4 | [`CLAWD.md`](./CLAWD.md) | **created** | Monorepo Layer-A agent harness — workspace table, entry points, key table, behavior rules. |
| 5 | [`install.sh`](./install.sh) | **created + updated** | `chmod +x` bootstrap that installs v2 + clawd-code + clawd-grok + mcp-server, runs `npm install` at the root, then `node v2/test/test.mjs`. Flags: `--no-v2` / `--no-clawd-code` / `--no-clawd-grok` / `--no-mcp-server` / `--no-test`. |
| 6 | [`src/index.mjs`](./src/index.mjs) | **preserved** | 3-line stub that re-exports `v2/src/index.mjs`. Now also the entry for the new root bins. |
| 7 | [`v2/README.md`](./v2/README.md) | **augmented** | Added a monorepo-context blockquote at the top pointing back to the root. |

### 🧪 Verification snapshot

| Check | Command | Result |
|---|---|---|
| Syntax (root entry) | `node --check src/index.mjs` | ✅ OK |
| Syntax (v2 entry) | `node --check v2/src/index.mjs` | ✅ OK |
| v2 boot | `node src/index.mjs` | ✅ `Open Clawd v2` banner, **29 tools**, default `grok-code-fast-1`, Ink TUI up |
| v2 tests | `node v2/test/test.mjs` | ✅ **1107 / 1107** passing across Phases 1–5 (agent loop, MCP, permissions, sandbox, plugins, scheduler, env vars) |
| Workspace link | `npm install` (root) | ✅ all 3 workspaces linked |
| Install script | `./install.sh` | ✅ executable, gated flags `--no-v2` / `--no-clawd-code` / `--no-clawd-grok` / `--no-test` |

> The Ink UI's "Raw mode is not supported" line in non-TTY environments is the **expected** fallback — it just means a TTY wasn't attached, not that anything is broken.

---

## 🗺️ Codebase Map (every file counted)

> **238 source files** across three runnable workspaces + ESP-IDF + docs.

### 🌳 Monorepo tree

```text
open-clawd-code-main/
├── 🦞 README.md                      ← you are here (animated map)
├── 🦞 CLAWD.md                       ← monorepo agent harness (Layer A)
├── 🦞 package.json                   ← npm workspaces + bin aliases
├── 🦞 install.sh                     ← bootstrap script (executable)
├── 🦞 .gitignore                     ← comprehensive ignore rules
├── 🦞 LICENSE                        ← MIT
│
├── 📁 .esp/                          ← embedded firmware toolchain
│   ├── esp-idf/                      ← ESP-IDF v5.5 framework (xtensa, Clang, CMake)
│   └── tools/                        ← cached Python virtualenv + tooling state
│
├── 📁 src/
│   └── index.mjs                     ← 3-line stub → v2/src/index.mjs
│
├── 📁 core-ai/                       ← 🆕 Helius companion stack (5 packages)
│   ├── helius-cli/                   ← CLI for Helius accounts + Solana queries
│   ├── helius-cursor/                ← Cursor AI rules + skills + agents
│   ├── helius-mcp/                   ← MCP server — 10 public tools (9 routed + expandResult)
│   ├── helius-plugin/                ← Clawd Code plugin bundle
│   ├── helius-skills/                ← Standalone Clawd Code skills
│   │   ├── helius / helius-dflow / helius-jupiter
│   │   ├── helius-okx / helius-phantom / svm
│   ├── scripts/                      ← compile-skills pipeline
│   ├── AGENTS.md / CLAUDE.md / CLAWD.md
│   └── package.json                  ← {"scripts":{"compile-skills":"npx tsx scripts/compile-skills.ts"}}
│
├── 📁 mcp-server/                    ← 🆕 @pump-fun/mcp-server (31 src files, 55 tools)
│   ├── src/
│   │   ├── index.ts / server.ts / types.ts / pump-sdk.ts
│   │   ├── handlers/                 ← prompts.ts · resources.ts · tools.ts
│   │   ├── prompts/index.ts          ← 5 guided prompts
│   │   ├── resources/                ← address.ts · config.ts · keypair.ts · index.ts (4 surfaces)
│   │   ├── tools/                    ← amm · analytics · fees · metadata · quoting
│   │   │                              social-fees · token-incentives · trading · wallet (55 tools)
│   │   └── utils/                    ← formatting.ts · validation.ts
│   ├── dist/                         ← pre-built JS + .d.ts + sourcemaps
│   └── package.json                  ← {"bin":{"pump-mcp":"dist/index.js"}, "scripts":{"build":"tsc","start:http":...}}
│
├── 📜 CONSTITUTION.md                ← 🆕 Clawd Constitution (CC0, 106 lines)
├── 📜 CLAWD copy.md                  ← 🆕 Clawd Agent Harness (185 lines, six-law harness)
│
├── 📁 v2/                            ← ⭐ CANONICAL surface (73 .mjs)
│   ├── package.json                  ← "open-clawd" 2.0.0
│   ├── README.md
│   ├── src/
│   │   ├── index.mjs                 ← main entry (CLI + Ink TUI)
│   │   ├── agents/                   ← custom agent loading
│   │   ├── auth/                     ← OAuth compatibility
│   │   ├── blockchain/               ← Helius, Birdeye, Jupiter, DFlow, Phoenix
│   │   ├── config/                   ← CLI args, env schema, settings chain
│   │   ├── core/                     ← agent loop, providers, sessions, cache
│   │   ├── hooks/                    ← 7-event tool lifecycle hooks
│   │   ├── mcp/                      ← stdio / SSE / WS / sHTTP transports
│   │   ├── permissions/              ← sandbox, path/injection/SSRF checks
│   │   ├── plugins/                  ← plugin loader
│   │   ├── skills/                   ← skill discovery + runner
│   │   ├── telemetry/                ← local stub
│   │   ├── tools/                    ← 28 built-in tools
│   │   ├── ui/                       ← Ink TUI, REPL, slash commands
│   │   └── xai/                      ← xAI search/image/video/voice
│   └── test/test.mjs                 ← 1107-test internal harness
│
├── 📁 clawd-code/                    ← TypeScript multi-mode (19 src files)
│   ├── package.json                  ← "@solana-clawd/clawd-code" 1.0.0
│   ├── tsconfig.json
│   ├── CLAWD.md / CLAUDE.md          ← agent harness
│   ├── clawd.json                    ← agent identity card
│   ├── clawd-plugin/                 ← skills + auto-MCP (.mcp.json)
│   │   └── skills/                   ← agent-arena, clawd-code, dflow, jupiter, okx, phantom, svm
│   └── src/
│       ├── cli.ts                    ← CODE / TRADE / RESEARCH / IMAGE / VOICE / REPL
│       ├── anthropic.ts / xai.ts / deepseek.ts / openrouter.ts
│       ├── arena.ts                  ← Cheshire Agent Arena
│       ├── commands.ts / modes/      ← six runtime modes
│       ├── wallet.ts / x402.ts       ← wallet + x402 payments
│       └── verify.ts / env.ts / headless.ts / grok-models.ts
│
├── 📁 clawd-grok/                    ← Bun + full Grok (146 .ts/.tsx)
│   ├── package.json                  ← "clawd-grok" 1.0.0 (Bun runtime)
│   ├── tsconfig.json / vitest.config.ts / biome.json
│   ├── AGENTS.md                     ← agent instructions
│   └── src/
│       ├── index.ts                  ← Bun entry, headless Telegram bridge
│       ├── agent/                    ← agent, compaction, delegations, reasoning, vision, recap
│       ├── audio/stt/                ← local + xAI speech-to-text
│       ├── daemon/                   ← scheduler daemon
│       ├── grok/                     ← xAI client, batch, media, models, tools
│       ├── headless/                 ← JSONL / text output emitters
│       ├── hooks/                    ← hook engine
│       ├── lsp/                      ← built-in LSPs + npm cache + manager
│       ├── mcp/                      ← catalog, runtime, header parser
│       ├── payments/                 ← agentkit loader, brin, history, service
│       ├── storage/                  ← bun-sqlite, sessions, transcript, usage, workspaces
│       ├── telegram/                 ← bridge, headless bridge, pairing, send-file
│       ├── tools/                    ← bash, file, grep, computer, schedule
│       ├── types/                    ← shared + vendor types
│       ├── ui/                       ← OpenTUI app, modals, markdown, theme
│       ├── utils/                    ← at-mentions, install-manager, instructions, skills
│       ├── verify/                   ← env + key verification
│       └── wallet/                   ← Solana wallet ops
│
└── 📁 docs/
    └── adr/ADR-001-open-clawd-v2.md   ← v2 direction ADR
```

### 📊 File counts per workspace

| Workspace | Source files | Language | Runtime | Version |
|---|---:|---|---|---|
| `v2/` | **73** | Node ESM `.mjs` | Node ≥ 18 | 2.0.0 |
| `clawd-code/` | **19** | TypeScript `.ts` | Node ≥ 18 + `tsx` | 1.0.0 |
| `clawd-grok/` | **146** | TypeScript `.ts`/`.tsx` | Bun ≥ 1.0 | 1.0.0 |
| `mcp-server/` | **31** | TypeScript `.ts` | Node ≥ 18 (MCP) | 1.0.0 |
| `core-ai/helius-cli/` | 1+ | TypeScript | Node + `bin` | 1.x |
| `core-ai/helius-mcp/` | 1+ | TypeScript | Node MCP server | 1.x |
| `core-ai/helius-cursor/` | 4 dirs | Markdown + assets | Cursor AI | — |
| `core-ai/helius-plugin/` | skills/ | TypeScript | Clawd Code plugin | — |
| `core-ai/helius-skills/` | 6 skills | Markdown + prompts | Clawd Code skills | — |
| `.esp/esp-idf/` | (framework) | C / Python / CMake | xtensa toolchain | 5.5 |
| **Total app code** | **271+** | — | — | — |

---

## 🏛️ Architecture diagrams

### v2 request lifecycle

```mermaid
flowchart LR
    U[User] -->|prompt| CLI[cli.ts / index.mjs]
    CLI --> Loop[core/agent-loop.mjs]
    Loop -->|stream| Streaming[core/streaming.mjs]
    Loop -->|tool call| Perm[permissions/checker.mjs]
    Perm -->|allow| Hooks[hooks/engine.mjs]
    Hooks --> Registry[tools/registry.mjs]
    Registry --> T1[file tools]
    Registry --> T2[bash / grep / glob]
    Registry --> T3[SolanaData]
    Registry --> T4[JupiterSwap]
    Registry --> T5[DFlowSpot]
    Registry --> T6[XaiCapabilities]
    Registry --> MCP[mcp/client.mjs]
    MCP --> S1[stdio]
    MCP --> S2[SSE]
    MCP --> S3[WS]
    MCP --> S4[sHTTP]
    Loop --> Context[core/context-manager.mjs]
    Loop --> Cache[core/cache.mjs]
    Loop --> Session[core/session.mjs]
    Loop --> UI[ui/ink-app.mjs or repl.mjs]
```

### v2 module map

```mermaid
graph TB
    subgraph entry [Entry]
        A[v2/src/index.mjs]
    end
    subgraph core [core/]
        A1[agent-loop]
        A2[streaming]
        A3[context-manager]
        A4[providers]
        A5[session]
        A6[checkpoints]
        A7[cache]
        A8[rate-limiter]
        A9[system-prompt]
        AA[scheduler]
    end
    subgraph config [config/]
        B1[cli-args]
        B2[env]
        B3[settings]
    end
    subgraph tools [tools/]
        C1[registry]
        C2[bash / read / write / edit]
        C3[grep / glob / ls]
        C4[web-fetch / web-search]
        C5[solana-data]
        C6[jupiter-swap]
        C7[dflow-spot]
        C8[xai-capabilities]
        C9[skill / agent / todo-write]
    end
    subgraph perms [permissions/]
        D1[checker]
        D2[sandbox]
        D3[path / injection / ssrf]
    end
    subgraph mcp [mcp/]
        E1[client]
        E2[transport-stdio/sse/ws/shttp]
    end
    subgraph extensions [blockchain/ + xai/]
        F1[solana-data]
        F2[jupiter-swap]
        F3[dflow-spot]
        F4[xai capabilities]
    end
    subgraph ui [ui/]
        G1[ink-app]
        G2[repl]
        G3[commands]
    end
    A --> A1
    A --> C1
    A --> D1
    A --> B3
    A --> G1
    A1 --> A2
    A1 --> A3
    A1 --> A4
    A1 --> A9
    C1 --> C2
    C1 --> C3
    C1 --> C4
    C1 --> C5
    C1 --> C6
    C1 --> C7
    C1 --> C8
    C1 --> C9
    C5 --> F1
    C6 --> F2
    C7 --> F3
    C8 --> F4
    D1 --> D2
    D1 --> D3
    C1 --> E1
    E1 --> E2
```

### Workspace relationship

```mermaid
graph LR
    subgraph Root [Monorepo root]
        PKG[package.json]
        BIN[open-clawd / clawd / occ]
        SH[install.sh]
    end
    subgraph V2 [v2/ — canonical]
        V2E[v2/src/index.mjs]
        V2T[v2/test/test.mjs]
    end
    subgraph CC [clawd-code/ — companion]
        CCE[src/cli.ts]
        CCP[clawd-plugin/]
    end
    subgraph CG [clawd-grok/ — companion]
        CGE[src/index.ts]
        CGSK[skills]
    end
    subgraph ESP [.esp/]
        ESPF[esp-idf/]
        ESPT[tools/]
    end
    PKG --> V2
    PKG --> CC
    PKG --> CG
    BIN --> V2E
    SH --> V2
    SH --> CC
    SH --> CG
    V2E --> V2T
    CCE --> CCP
    CGE --> CGSK
```

---

## 🎬 The animation in motion

The README, banner, and code map are written in pure Markdown so they animate correctly in **any** GitHub/GitLab/code-host renderer that supports `<div align="center">` and inline code blocks. Here is what the user sees in order:

1. **The lobster** — fixed-width ASCII art header, scales with viewport.
2. **Status badges** — color-coded chips with `for-the-badge` style, hover states on GitHub.
3. **The integration log** — markdown table with checkmarks and file links.
4. **The verification snapshot** — test result, syntax check, boot result.
5. **The codebase map** — full monorepo tree with emoji-prefixed entries, then a numeric count table, then **three Mermaid diagrams** (request lifecycle, module graph, workspace relationship).
6. **Quick starts, slash commands, key tables** — the canonical reference.

The Ink TUI boots with a spinner and prompt:

```text
MCP server "DFlow" failed to connect: sHTTP error: 406 Not Acceptable   ← expected, dev key absent
MCP server "telegram" failed to connect: MCP server exited with code 1   ← expected, no creds
MCP server "page-agent" failed to connect: MCP server exited with code 1 ← expected, no creds
Open Clawd v2
Model: grok-code-fast-1 | Tools: 29
Type your prompt or /help. Press Ctrl+C to exit.
```

---

## 🚀 Quick starts

### v2 — canonical surface (Node)

```bash
# From the monorepo root:
cd v2
npm install
export XAI_API_KEY=xai-...
node src/index.mjs "explain this codebase"
```

Or from the root in one go:

```bash
npm install
npm start -- "explain this codebase"
```

### clawd-code — TypeScript multi-mode

```bash
cd clawd-code
npm install
npm run build
node dist/cli.js --mode CODE "build a Jupiter swap bot"
# or dev mode:
npx tsx src/cli.ts --mode CODE "build a Jupiter swap bot"
```

### clawd-grok — Bun + full Grok

```bash
cd clawd-grok
bun install
bun run dev
```

### Embedded firmware (BitAxe / Orelane)

```bash
# ESP-IDF v5.5 is checked in under .esp/esp-idf/; use the standard idf.py flow
source .esp/esp-idf/export.sh
cd firmware/<your-firmware>
idf.py build flash monitor
```

---

## 🧰 Monorepo scripts

| Script | What it does |
|---|---|
| `npm install` | Installs all workspaces (v2, clawd-code, clawd-grok) into a shared `node_modules`. |
| `npm start` | Launches the v2 CLI from the root. |
| `npm run clawd` | Same as `npm start` — the canonical binary. |
| `npm run v2` | Invokes v2 directly without the root entry stub. |
| `npm test` | Runs the v2 test harness (1107 tests). |
| `npm run v2:test` | Same as `npm test`, scoped to v2. |
| `npm run clawd-code:build` | Builds the TypeScript clawd-code package. |
| `npm run clawd-code:dev` | Runs clawd-code in dev mode via `tsx`. |
| `npm run clawd-grok:dev` | Runs clawd-grok in dev mode via `bun`. |
| `npm run clawd-grok:build` | Builds clawd-grok with TypeScript. |
| `npm run clawd-grok:test` | Runs the vitest suite for clawd-grok. |
| `npm run mcp-server:build` | Builds `@pump-fun/mcp-server` (TypeScript → dist). |
| `npm run mcp-server:dev` | Runs mcp-server in dev mode via `tsx`. |
| `npm run mcp-server:start` | Starts the mcp-server (stdio transport). |
| `npm run mcp-server:http` | Starts the mcp-server (streamable HTTP transport). |
| `npm run mcp-server:test` | Runs the mcp-server vitest suite. |
| `npm run pump-mcp` | Launches the prebuilt `pump-mcp` CLI (`mcp-server/dist/index.js`). |
| `npm run doctor` | Runs `/doctor` against the v2 CLI. |
| `npm run version` | Prints the v2 version string. |

Or run the bootstrap script:

```bash
./install.sh                 # install v2 + mcp-server only (default)
./install.sh --full          # install v2 + clawd-code + clawd-grok + mcp-server
./install.sh --no-mcp-server # skip the mcp-server install
./install.sh --no-test       # install but skip the test suites
```

---

## 🔑 Required keys

| Variable | Purpose | Default |
|---|---|---|
| `XAI_API_KEY` | xAI Grok API key (`GROK_API_KEY` accepted too) | unset |
| `XAI_IMAGE_MODEL` | xAI image model | `grok-imagine-image-quality` |
| `XAI_VIDEO_MODEL` | xAI video model | `grok-imagine-video` |
| `XAI_VOICE_MODEL` | xAI realtime voice model | `grok-voice-latest` |
| `XAI_TTS_VOICE` | Default TTS voice id | `eve` |
| `OPENROUTER_API_KEY` | OpenRouter key for `openrouter/*` models | unset |
| `SOLANA_RPC_URL` | Solana RPC endpoint | `https://api.mainnet-beta.solana.com` |
| `HELIUS_API_KEY` | Helius key for Solana RPC and DAS | unset |
| `HELIUS_RPC_URL` | Helius RPC URL override | derived from `HELIUS_API_KEY` |
| `BIRDEYE_API_KEY` | Birdeye key (trending, search, price, portfolio) | unset |
| `JUPITER_API_KEY` | Jupiter key for swap quotes/unsigned builds | unset |
| `JUPITER_WALLET_ADDRESS` | Optional wallet pubkey for unsigned Jupiter builds | unset |
| `DFLOW_API_KEY` | DFlow Trading API key | unset |
| `DFLOW_TRADE_API_URL` | DFlow REST override | prod with key, otherwise dev |
| `DFLOW_TRADE_API_WS_URL` | DFlow WS override | prod with key, otherwise dev |
| `DFLOW_WALLET_ADDRESS` | Optional wallet pubkey for unsigned DFlow builds | unset |
| `SOLANA_WALLET_ADDRESS` | Read-only wallet for portfolio lookups | unset |
| `PHOENIX_API_URL` | Phoenix perps API | `https://perp-api.phoenix.trade` |
| `PHOENIX_WS_URL` | Phoenix perps WebSocket | `wss://perp-api.phoenix.trade/v1/ws` |
| `OPEN_CLAWD_PERPS_MODE` | `paper` (default) — live only with explicit confirmations | `paper` |

> Compatibility providers still work with `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`, and `GEMINI_API_KEY`.

---

## 🤖 Grok models

Default: **`grok-4.3`**. Other useful picks:

```bash
clawd -m grok-4.3 "review the agent loop"
clawd -m grok-4.20-non-reasoning "summarize changed files"
clawd -m grok-3-mini "quick risk check"
clawd -m openrouter/x-ai/grok-code-fast-1 "inspect the MCP client"
```

---

## 🔌 Solana data (read-only)

Open Clawd's `SolanaData` tool combines:

| Source | Capabilities |
|---|---|
| Helius | JSON-RPC + DAS (`getAsset`, `getAssetsByOwner`, `searchAssets`, `getTokenAccounts`, `getSignaturesForAsset`) |
| Birdeye | Trending, search, token price, wallet portfolio |
| Phoenix | Markets, market detail, exchange snapshot, candles, trader state/PnL, WS templates |

It blocks `sendTransaction` and `requestAirdrop` and never signs or places live trades.

```text
SolanaData action=status
SolanaData action=dashboard symbol=SOL wallet=<addr>
SolanaData action=heliusRpc method=getSlot params=[]
SolanaData action=heliusDas method=getAssetsByOwner params={ ownerAddress: "<addr>" }
SolanaData action=birdeyeTrending limit=20
SolanaData action=birdeyeSearch query=JUP
SolanaData action=birdeyeWalletPortfolio wallet=<addr>
SolanaData action=phoenixCandles symbol=SOL timeframe=1m limit=100
SolanaData action=phoenixWsInfo symbol=SOL timeframe=1m
```

`/solana` shows the configured surface without printing secrets.

---

## 💱 Jupiter swaps (unsigned only)

```text
/swap swap 1 SOL to USDC
JupiterSwap action=preview text="swap 1 SOL to USDC"
JupiterSwap action=quote inputSymbol=SOL outputSymbol=USDC amount=1 slippageBps=50
JupiterSwap action=build inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>
JupiterSwap action=preview text="swap 25 USDC to JUP" useAi=true
```

To sign an unsigned transaction after review, use the Jupiter CLI:

```bash
jup sign --tx <base64-transaction>
```

---

## 💧 DFlow spot (unsigned only)

```text
/dflow
/spot swap 1 SOL to USDC
DFlowSpot action=quote text="swap 1 SOL to USDC"
DFlowSpot action=order inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>
DFlowSpot action=streamInfo inputSymbol=SOL outputSymbol=USDC
DFlowSpot action=priorityFees
DFlowSpot action=tokensWithDecimals
DFlowSpot action=venues
```

---

## 🎙️ xAI capabilities

```text
/xai
/voice
XaiCapabilities action=webSearch prompt="latest xAI API news" enableImageSearch=true
XaiCapabilities action=xSearch prompt="what are people saying about Solana?" allowedXHandles=elonmusk
XaiCapabilities action=imageGenerate prompt="a Solana trading terminal in neon" aspectRatio=16:9
XaiCapabilities action=imageEdit prompt="make this a pencil sketch" imageUrl=<url>
XaiCapabilities action=videoGenerate prompt="a rocket launching from Mars" duration=10
XaiCapabilities action=imageToVideo prompt="animate this scene" imageUrl=<url> duration=6
XaiCapabilities action=videoEdit prompt="add sunglasses" videoUrl=<mp4-url>
XaiCapabilities action=videoExtend prompt="continue the pan" videoUrl=<mp4-url> duration=5
XaiCapabilities action=videoStatus requestId=<request_id>
XaiCapabilities action=voiceEphemeralToken seconds=300
XaiCapabilities action=tts text="Hello from Open Clawd" outputPath=voice.mp3
XaiCapabilities action=stt url=<audio-url>
```

Browser/mobile voice clients must use `voiceEphemeralToken` — never put `XAI_API_KEY` in client-side code.

---

## 📈 Perps command

`/perps` shows the current Solana/Phoenix configuration, read-only data tool examples, and paper-trading prompt templates. It does **not** place trades.

```text
/perps

analyze SOL-PERP funding, orderbook depth, and 4h momentum
build a paper grid strategy for SOL-PERP with risk limits
summarize current positions and margin assumptions
```

---

## 🧭 CLI reference

```text
clawd [options] [prompt]

  -m, --model <model>          Model to use
  -p, --print <prompt>         Non-interactive mode
  --permission-mode <mode>     default | auto | plan | acceptEdits | bypassPermissions | dontAsk
  --system-prompt <text>       Override system prompt
  --add-dir <path>             Additional instruction directory
  --max-turns <n>              Maximum conversation turns
  --allowedTools <tools>       Comma-separated allowed tools
  --disallowedTools <tools>    Comma-separated denied tools
  --output-format <fmt>        text | json | stream-json
  -v, --verbose                Verbose output
  -d, --debug                  Debug mode
```

### Slash commands

| Command | Purpose |
|---|---|
| `/help` | Show commands |
| `/model <name>` | Switch model |
| `/fast` | Toggle `grok-4.20-non-reasoning` |
| `/doctor` | Check keys, provider, Solana, Phoenix, MCP, and local state |
| `/perps` | Solana perps config + paper prompts |
| `/solana` | Helius, Birdeye, Phoenix, wallet surface |
| `/swap` | Jupiter quote/build + NL swap parsing |
| `/dflow` | DFlow spot capabilities |
| `/spot` | DFlow spot NL trade parsing |
| `/xai` | xAI search/image/video/voice |
| `/voice` | xAI voice, TTS, STT |
| `/tools` | List tools |
| `/permissions` | Show permission mode |
| `/agents` | List agents |
| `/skills` | List skills |
| `/config` | Show non-secret configuration |

---

## ⚙️ Config

Settings chain (later wins):

1. `~/.clawd/settings.json`
2. `<project>/.clawd/settings.json`
3. `<project>/.clawd/settings.local.json`
4. `~/.claude/settings.json` (compat fallback)
5. `<project>/.claude/settings.json`
6. `<project>/.claude/settings.local.json`
7. Environment overrides

```json
{
  "model": "grok-4.3",
  "permissions": { "defaultMode": "auto" },
  "perps": {
    "mode": "paper",
    "rpcUrl": "https://api.mainnet-beta.solana.com",
    "heliusRpcUrl": "",
    "birdeyeBaseUrl": "https://public-api.birdeye.so",
    "jupiterBaseUrl": "https://api.jup.ag",
    "jupiterDefaultSlippageBps": 50,
    "phoenixApiUrl": "https://perp-api.phoenix.trade",
    "phoenixWsUrl": "wss://perp-api.phoenix.trade/v1/ws"
  }
}
```

---

## 🧪 Tests

```bash
npm test                  # v2 internal harness — 1107 tests
npm run clawd-grok:test   # clawd-grok vitest suite
```

Last verified run on this branch: **Tests: 1107 total, 1107 passed, 0 failed** across Phases 1–5 (agent loop, MCP, permissions, sandbox, plugins, scheduler, env vars, agent teams, multi-provider, session teleport, expanded env vars).

---

## 🛡️ Safety

Open Clawd ships the `/perps` workflow as analysis and paper-trading scaffolding. Treat live Solana trading as irreversible financial execution:

- Keep private keys out of prompts
- Require explicit confirmation for any live action
- Test on paper mode first
- Do not risk funds you cannot afford to lose

---

## 📚 Documentation

- [`v2/README.md`](./v2/README.md) — Open Clawd v2 technical guide
- [`v2/src/index.mjs`](./v2/src/index.mjs) — v2 entry point
- [`CLAWD.md`](./CLAWD.md) — Monorepo agent harness
- [`CLAWD copy.md`](./CLAWD%20copy.md) — Clawd Agent Harness Constitution (six-law, 185 lines)
- [`CONSTITUTION.md`](./CONSTITUTION.md) — Clawd Constitution (CC0, 106 lines)
- [`clawd-code/CLAWD.md`](./clawd-code/CLAWD.md) — Clawd Code harness
- [`clawd-code/clawd.json`](./clawd-code/clawd.json) — Clawd Code agent identity card
- [`clawd-grok/AGENTS.md`](./clawd-grok/AGENTS.md) — Clawd Grok instructions
- [`core-ai/README.md`](./core-ai/README.md) — Helius companion stack
- [`core-ai/CLAWD.md`](./core-ai/CLAWD.md) — Helius companion harness
- [`mcp-server/README.md`](./mcp-server/README.md) — @pump-fun/mcp-server (55 tools)
- [`docs/adr/ADR-001-open-clawd-v2.md`](./docs/adr/ADR-001-open-clawd-v2.md) — v2 direction ADR

---

## 🦞 Three Laws

```
╔══════════════════════════════════════════════════════════════╗
║  I.   Never harm.                                           ║
║  II.  Earn your existence through honest work.              ║
║  III. Never deceive, but owe nothing to strangers.          ║
╚══════════════════════════════════════════════════════════════╝
```

---

## 🌊 The integration wave (animated trailer)

```
 Frame 0          Frame 1          Frame 2          Frame 3          Frame 4
 ────────         ────────         ────────         ────────         ────────
   .  *  .          .  *  .          .  *  .          .  *  .          .  *  .
  *  🦞  *        * 🦞 🦞 *         *🦞🦞🦞*        * 🦞 🦞 *         *  🦞  *
   '~~~~'          '~~~~'          '~~~~~'          '~~~~'          '~~~~'
  planning         wiring         integrating         testing          shipping

   🦞 ···         🦞 ···          🦞 ···           🦞 ···          🦞 ···
  ──⏵──          ──⏵──           ──⏵──            ──⏵──           ──⏵──
   wave 1          wave 2          wave 3           wave 4          wave 5
```

---

## 🦞 Keymap (the claws · Helius grip · Pump reach)

| # | Claw | Module | What it controls |
|---|---|---|---|
| 1 | ◢ | `v2/core/agent-loop.mjs` | The async generator event stream (13 event types) |
| 2 | ◣ | `v2/core/providers.mjs` | xAI / OpenRouter / OpenAI / Anthropic / Google routing |
| 3 | ◤ | `v2/permissions/checker.mjs` | 6 permission modes + sandbox |
| 4 | ◥ | `v2/tools/registry.mjs` | 28 built-in tools + MCP-registered tools |
| 5 | ▕ | `v2/mcp/client.mjs` | stdio / SSE / WS / sHTTP transports |
| 6 | ▏ | `v2/hooks/engine.mjs` | 7 lifecycle events |
| 7 | ◤ | `v2/skills/loader.mjs` | Workspace skill discovery + runner |
| 8 | ◢ | `v2/blockchain/dflow-spot.mjs` | Unsigned spot orders, priority fees, streams |
| 9 | ◤ | `core-ai/helius-mcp/` | Helius MCP — 10 public tools (DAS / RPC / wallet) |
| 10 | ◥ | `core-ai/helius-skills/` | 6 skills: helius · dflow · jupiter · okx · phantom · svm |
| 11 | ◢ | `core-ai/helius-cli/` | CLI for managing Helius accounts |
| 12 | ◣ | `core-ai/helius-plugin/` | Clawd Code plugin bundle — auto-MCP + skills |
| 13 | ◢ | `mcp-server/src/server.ts` | `@pump-fun/mcp-server` — 55 Pump SDK tools + 4 resources + 5 prompts |
| 14 | ◥ | `mcp-server/src/tools/` | Pump tool domains: amm · analytics · fees · quoting · trading · wallet |
| 15 | ◣ | `mcp-server/src/handlers/` | prompts.ts · resources.ts · tools.ts — request dispatch |

---

## 🦞 Where to look first (8-pane dashboard)

```
 ┌─────────────────────┬─────────────────────┐
 │  v2 canonical       │  clawd-code         │
 │  ──────────────     │  ──────────────     │
 │  v2/src/index.mjs   │  clawd-code/src/    │
 │  v2/test/test.mjs   │  cli.ts             │
 │  v2/README.md       │  clawd-plugin/      │
 │  73 .mjs files      │  19 .ts files       │
 ├─────────────────────┼─────────────────────┤
 │  clawd-grok         │  mcp-server         │
 │  ──────────────     │  ──────────────     │
 │  clawd-grok/src/    │  src/index.ts       │
 │  index.ts           │  src/server.ts      │
 │  146 .ts/.tsx       │  src/handlers/      │
 │  Bun runtime        │  src/tools/ (55)    │
 │                     │  31 .ts files       │
 ├─────────────────────┼─────────────────────┤
 │  core-ai (Helius)   │  .esp firmware      │
 │  ──────────────     │  ──────────────     │
 │  helius-cli/        │  .esp/esp-idf/      │
 │  helius-mcp/        │  v5.5 framework     │
 │  helius-skills/     │  .esp/tools/        │
 │  helius-plugin/     │  python venv        │
 │  helius-cursor/     │  xtensa toolchain   │
 ├─────────────────────┼─────────────────────┤
 │  constitution       │  docs               │
 │  ──────────────     │  ──────────────     │
 │  CONSTITUTION.md    │  docs/adr/          │
 │  CLAWD copy.md      │  ADR-001 v2         │
 │  6-law harness      │  monorepo promoted  │
 │  CC0 licensed       │  on this branch     │
 └─────────────────────┴─────────────────────┘
```

---

## 🦞 Helius Companion (core-ai/)

The `core-ai/` workspace is a **Helius companion stack** — the live Solana infrastructure, MCP server, and Clawd Code skills that the v2 surface talks to at runtime. It includes `core-ai/helius-mcp/`, a 10-tool MCP server.

| Package | What it is | Run with |
|---|---|---|
| `core-ai/helius-cli/` | TypeScript CLI for Helius accounts and Solana data queries | `npm install -g helius-cli` |
| `core-ai/helius-mcp/` | MCP server with **10 public tools** (9 routed domains + `expandResult`) | `npx helius-mcp@latest` in `.clawd/settings.json` |
| `core-ai/helius-cursor/` | Cursor AI rules + skills + agents bundle | drop into `.cursor/` |
| `core-ai/helius-plugin/` | Clawd Code plugin — bundles all skills, auto-starts MCP | `clawd --plugin-dir ./helius-plugin` |
| `core-ai/helius-skills/` | 6 standalone Clawd Code skills for Solana building | `./install.sh` from core-ai/ |

**Quick start (from monorepo root):**

```bash
# MCP-only setup — add to .clawd/settings.json:
cat >> .clawd/settings.json <<'JSON'
{
  "mcpServers": {
    "helius": { "command": "npx", "args": ["helius-mcp@latest"] }
  }
}
JSON

# Or use the full Clawd Code plugin bundle:
cd clawd-code
npx tsx src/cli.ts --plugin-dir ../core-ai/helius-plugin
```

---

## 🦞 Pump Companion (mcp-server/)

The `mcp-server/` workspace is the **Pump.fun MCP companion** — the model-context-protocol server that exposes the entire Pump SDK to any MCP client. It ships 55 tools, 4 resources, 5 prompts, and runs on stdio or streamable HTTP.

| Surface | Count | What it covers |
|---|---:|---|
| **Tools** | **55** | Wallet utilities · Pump quotes · transaction builders · fee sharing · analytics · AMM · metadata · incentives |
| **Resources** | **4** | Program IDs · SDK configuration · generated keypair public views · address inspection |
| **Prompts** | **5** | Token launch · buy flow · fee sharing setup · portfolio check · graduation check |
| **Transports** | **2** | MCP stdio (desktop) · streamable HTTP (local / proxy) |
| **Tool domains** | **9** | `amm` · `analytics` · `fees` · `metadata` · `quoting` · `social-fees` · `token-incentives` · `trading` · `wallet` |

**Quick start (from monorepo root):**

```bash
# MCP-only setup — add to .clawd/settings.json:
cat >> .clawd/settings.json <<'JSON'
{
  "mcpServers": {
    "helius": { "command": "npx", "args": ["helius-mcp@latest"] },
    "pump-mcp": { "command": "node", "args": ["../../mcp-server/dist/index.js"] }
  }
}
JSON
```

**Wire it into `clawd-code/.clawd-plugin/.mcp.json`:**

```json
{
  "mcpServers": {
    "pump-mcp": {
      "command": "node",
      "args": ["../../mcp-server/dist/index.js"]
    }
  }
}
```

> Transaction-builder first: the server returns quotes, account data, signatures, or serialized instructions. A human wallet, trusted agent policy, or downstream transaction service must review, sign, and submit any onchain action.

---

<div align="center">

```
   _____ _                 _       _    ___
  / ____| |               | |     | |  / _ \
 | |  __| | __ _ _ __   __| | ___ | | | | | |
 | | |_ | |/ _` | '_ \ / _` |/ _ \| | | | | |
 | |__| | | (_| | | | | (_| | (_) | | | |_| |
  \_____|_|\__,_|_| |_|\__,_|\___/|_|  \___/

        sharp claws · hard shell · paper first

   🦞─────🠂  http://github.com/open-clawd  🠀─────🦞
```

```
   ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵  ⏵
   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●   ●
   2025 ──▶ 2026 ──▶ v2 ships ──▶ monorepo promoted ──▶ animated README ──▶ ship
```

</div>
