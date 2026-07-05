# Open Clawd

Open Clawd is a monorepo for the Clawd agent ecosystem: a Grok-first terminal coding/trading agent with multiple runtimes (Node, Bun, Go, Python), Solana perps tooling, MCP servers, an LLM router, and embedded/edge build targets.

There is one canonical top-level entrypoint:

- `src/index.mjs` → `v3/src/index.mjs` (exposed as the `clawd`, `occ`, and `open-clawd` bins)
- `v3` is the root orchestrator; it delegates to the other runtimes when asked.

## Full build map

| Path | Language / toolchain | Role | Build |
| --- | --- | --- | --- |
| `src/` | Node ESM | One-file shim that re-exports `v3/src/index.mjs` | none |
| `v3/` | Node ESM | Unified root CLI: `code`, `trade`, `research`, `image`, `voice`, `repl` modes + delegation | none (runs from source) |
| `v2/` | Node ESM + Ink | Mature agent loop, 25+ tools, MCP client, permissions, TUI; `v3` falls back to it for interactive sessions | none (runs from source) |
| `clawd-code/` | TypeScript (`tsc`) | Curl-installable Solana-native coding CLI with wallet creation and paper-gated perps (`dist/cli.js`) | `npm run clawd-code:build` |
| `clawd-grok/` | TypeScript on Bun + OpenTUI | Grok-powered Solana perps CLI for Phoenix DEX; sessions, telegram, strategy runners; also hosts the `bitaxe-orelane` sub-project | `npm run clawd-grok:build` |
| `mcp-server/` | TypeScript (`tsc`) | Pump.fun MCP server: 55 tools, 4 resources, 5 prompts; stdio + streamable HTTP transports | `npm run mcp-server:build` |
| `zk-router/` | TypeScript (`tsc`) | Self-hosted LLM router with ZK-stamped routing decisions; ships Dockerfile, `fly.toml`, `render.yaml` | `npm run zk-router:build` |
| `clawdbot-go/` | Go + own Makefile | Sovereign Solana-native Go agent runtime: CLI, TUI, OpenClawd Studio; cross-compiles for Orin Nano, Raspberry Pi, RISC-V, macOS ARM64 | `npm run clawdbot-go:build` or `make clawdbot-go` |
| `clawd-agents/clawd-perps-agent/` | TypeScript (`tsc`) | `@solanaclawd/clawd-agents-perps` — unified perps integration surface for Clawd agents | `cd clawd-agents/clawd-perps-agent && npm run build` |
| `core-ai/` | Mixed (npm packages) | Clawd-wrapped Helius tooling: `helius-cli`, `helius-mcp`, `helius-skills`, plugin bundles, Convex assets | per-package |
| `open-computer-use/` | Python (Poetry) | E2B Desktop Sandbox computer-use agent driven by open-source LLMs | `poetry install` |
| `knowledge/` | Markdown + JSONL | Agent knowledge base: facts, decisions, gotchas, anti-patterns, architecture notes | n/a |
| `docs/adr/` | Markdown | Architecture decision records (ADR-001: Open Clawd v2) | n/a |
| `.esp/` | ESP-IDF | Embedded ESP32 toolchain (esp-idf + tools) | via `install.sh` (optional) |
| `outputs/gallery/` | — | Local image gallery written by `v3` image mode (replaces Replit ObjectStore) | n/a |

Identity documents at the root — `CLAWD.md`, `CONSTITUTION.md`, `SOUL.md` — define the agent's persona and operating constraints; they are consumed by the runtimes, not by the build.

## Build orchestration

Three layers, from broadest to narrowest:

1. **Root `Makefile`** — `make all` builds `zk-router`, `clawdbot-go`, `clawd-code`, and `mcp-server`. `make check-deps` verifies Node/npm/Go. `make help` lists every target, including Go cross-compilation (`clawdbot-go-orin`, `clawdbot-go-rpi`, `clawdbot-go-riscv`, `clawdbot-go-macos`) and Docker images (`docker-zk-router`, `docker-clawdbot-go`).
2. **Root `package.json`** — npm workspaces cover `v2`, `clawd-code`, `clawd-grok`, `mcp-server`, and `zk-router`, and expose per-package `*:build` / `*:dev` / `*:start` / `*:test` scripts (see Commands below).
3. **`install.sh`** — bootstraps v2 + clawd-code + clawd-grok (+ MCP server), with `--full`, `--no-test`, and per-package skip flags.

## How the pieces communicate

1. `clawd` at the repo root launches `v3`.
2. `v3` handles the common modes directly: `code`, `trade`, `research`, `image`, `voice`, `repl`.
3. `v3` delegates to package-specific runtimes when you need them:
   - `clawd legacy ...` → `clawd-code`
   - `clawd grok ...` → `clawd-grok`
   - `clawd mcp ...` → `mcp-server`
4. When no explicit mode/prompt is provided, `v3` can fall back to `v2` for the older interactive agent loop.
5. Environment is shared through `.env`, `~/.clawd/.env`, and `~/.clawd-code/.env`; `v3` loads all of them, and `clawd-code` reads both home-dir files, so the standalone CLI and the root launcher share provider keys and RPC configuration.

`zk-router` and `clawdbot-go` are standalone services rather than delegated modes: the router fronts LLM providers over HTTP, and the Go runtime is its own agent engine (with `zk.x402.wtf` as its x402 gateway).

## Commands

### Root

```bash
npm install                 # workspaces: v2, clawd-code, clawd-grok, mcp-server, zk-router
npm run v3                  # unified CLI
npm run v2                  # legacy interactive agent loop
npm run clawd-code:build
npm run clawd-grok:build    # requires bun >= 1.0
npm run mcp-server:build
npm run zk-router:build
npm run clawdbot-go:build   # requires Go
npm run doctor              # = clawd verify (env / key check)
npm test                    # v2 test suite
make all                    # zk-router + clawdbot-go + clawd-code + mcp-server
```

### Canonical `clawd` usage

```bash
node src/index.mjs code "Build a Jupiter swap bot"
node src/index.mjs trade "funding rate on SOL perps"
node src/index.mjs research --agents 16 "compare Solana perp venues"
node src/index.mjs image "cyberpunk Solana trading desk"
node src/index.mjs verify
node src/index.mjs gallery
node src/index.mjs repl
```

Options: `--provider <xai|anthropic|openrouter|deepseek>`, `--model <id>`, `--stream`.

### Delegated runtimes

```bash
node src/index.mjs legacy code "Review this TypeScript"
node src/index.mjs grok --prompt "show me SOL perps orderbook depth"
node src/index.mjs mcp --http
```

`clawd mcp` currently has one runtime constraint in this repo: the installed MCP SDK path is not compatible with `node v25.x`. Use Node `18.x` through `22.x` when starting `mcp-server`.

### Other runtimes

```bash
# Go agent runtime
cd clawdbot-go && make build && make tui        # or: make studio / make cross

# LLM router
cd zk-router && npm run dev                     # or: npm start / npm test

# Computer-use agent (Python)
cd open-computer-use && poetry install && poetry run start
```

## Environment

Common variables used across the repo:

- `XAI_API_KEY` or `GROK_API_KEY`
- `ANTHROPIC_API_KEY`
- `DEEPSEEK_API_KEY`
- `OPENROUTER_API_KEY`
- `OPENAI_API_KEY`
- `HELIUS_API_KEY`
- `SOLANA_RPC_URL`
- `LIVE_TRADING`
- `OPERATOR_CONFIRMED`
- `CLAWD_PROVIDER`
- `CLAWD_MODEL`
- `CLAWD_STREAM`

Recommended config files:

- `~/.clawd/.env` for root and `v3`
- `~/.clawd-code/.env` for `clawd-code`
- local project `.env` for repo-specific overrides
- `zk-router/.env` for the router (loaded via `node --env-file`)

## What is still separate

This repo is coordinated, not fully consolidated:

- `v3` does not replace the entire `v2` agent architecture yet.
- `clawd-code`, `clawd-grok`, `clawdbot-go`, and `zk-router` own their own package manifests and runtime assumptions.
- `core-ai`, `mcp-server`, and `open-computer-use` are support systems, not automatic dependencies of every mode.

## Verification

Useful checks from the repo root:

```bash
node src/index.mjs --help
node src/index.mjs verify
make check-deps
```

Build checks:

```bash
npm run clawd-code:build
npm run mcp-server:build
cd clawd-grok && bun run typecheck
```

## Requirements

- Node.js ≥ 18 (18–22 for `mcp-server`), npm ≥ 9
- Bun ≥ 1.0 (only for `clawd-grok`)
- Go (only for `clawdbot-go`)
- Python 3 + Poetry (only for `open-computer-use`)
- python3 + venv (only for the optional ESP-IDF tooling in `.esp/`)

## License

MIT — see `LICENSE`.
