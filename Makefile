# ── Open Clawd Monorepo :: Root Makefile ──────────────────────────────────
# Orchestrates builds across all workspaces:
#   zk-router    — Self-hosted LLM router with ZK-stamped routing decisions
#   clawdbot-go  — Solana-native Go agent runtime
#   clawd-code   — TypeScript clawd agent code
#   clawd-grok   — Grok-first terminal coding agent (Bun)
#   mcp-server   — MCP server for pump.fun
#   .esp         — Embedded ESP-IDF toolchain
# ──────────────────────────────────────────────────────────────────────

.PHONY: help all check-deps

# ── Default ───────────────────────────────────────────────────────────
all: zk-router clawdbot-go clawd-code mcp-server
	@echo ""
	@echo "🦞 All builds complete."

# ── Check Dependencies ───────────────────────────────────────────────
check-deps:
	@echo "🔍 Checking dependencies..."
	@node --version >/dev/null 2>&1 || (echo "✗ Node.js required"; exit 1)
	@npm --version >/dev/null 2>&1 || (echo "✗ npm required"; exit 1)
	@go version >/dev/null 2>&1 || echo "⚠ Go not found — clawdbot-go builds skipped"
	@echo "✓ Dependencies OK"

# ── zk-router (TypeScript LLM Router) ─────────────────────────────────
zk-router: zk-router/package.json zk-router/tsconfig.json
	@echo "🧭 Building zk-router..."
	@cd zk-router && npm install && npm run build
	@echo "✓ zk-router built"

zk-router-dev:
	@echo "🧭 Running zk-router in dev mode..."
	@cd zk-router && npm run dev

zk-router-start:
	@echo "🧭 Starting zk-router..."
	@cd zk-router && npm start

zk-router-test:
	@echo "🧭 Testing zk-router..."
	@cd zk-router && npm test

# ── clawdbot-go (Go Agent Runtime) ────────────────────────────────────
clawdbot-go: clawdbot-go/go.mod
	@echo "🦞 Building ClawdBot Go..."
	@cd clawdbot-go && make build
	@echo "✓ clawdbot-go built"

clawdbot-go-tui:
	@echo "🦞 Building ClawdBot Go TUI..."
	@cd clawdbot-go && make tui

clawdbot-go-studio:
	@echo "🦞 Building OpenClawd Studio..."
	@cd clawdbot-go && make studio

clawdbot-go-all:
	@echo "🦞 Building all ClawdBot Go targets..."
	@cd clawdbot-go && make all

clawdbot-go-orin:
	@echo "🦞 Cross-compiling for NVIDIA Orin Nano..."
	@cd clawdbot-go && make orin

clawdbot-go-rpi:
	@echo "🦞 Cross-compiling for Raspberry Pi..."
	@cd clawdbot-go && make rpi

clawdbot-go-riscv:
	@echo "🦞 Cross-compiling for RISC-V..."
	@cd clawdbot-go && make riscv

clawdbot-go-macos:
	@echo "🦞 Building for macOS ARM64..."
	@cd clawdbot-go && make macos

clawdbot-go-cross:
	@echo "🦞 All cross-compilation targets..."
	@cd clawdbot-go && make cross

clawdbot-go-test:
	@echo "🧪 Testing ClawdBot Go..."
	@cd clawdbot-go && make test

clawdbot-go-clean:
	@echo "🧹 Cleaning ClawdBot Go..."
	@cd clawdbot-go && make clean

# ── Existing workspace targets ────────────────────────────────────────
clawd-code:
	@echo "🦞 Building clawd-code..."
	@cd clawd-code && npm run build

clawd-grok:
	@echo "🦞 Building clawd-grok..."
	@cd clawd-grok && bun run build

mcp-server:
	@echo "🦞 Building MCP server..."
	@cd mcp-server && npm run build

# ── Clean ─────────────────────────────────────────────────────────────
clean:
	@echo "🧹 Cleaning all build artifacts..."
	@cd zk-router && npm run clean 2>/dev/null || true
	@cd clawdbot-go && make clean 2>/dev/null || true
	@echo "✓ Clean"

# ── Docker ────────────────────────────────────────────────────────────
docker-zk-router:
	@echo "🐳 Building zk-router Docker image..."
	@cd zk-router && docker build -t zk-router:latest .

docker-clawdbot-go:
	@echo "🐳 Building clawdbot-go Docker image..."
	@cd clawdbot-go && docker build -t clawdbot-go:latest .

# ── Install ────────────────────────────────────────────────────────────
install: zk-router clawdbot-go
	@echo "📦 Installing zk-router..."
	@cd zk-router && npm link 2>/dev/null || echo "⚠ zk-router npm link skipped"
	@cd clawdbot-go && make install 2>/dev/null || echo "⚠ clawdbot-go install skipped"
	@echo "✓ Install complete"

# ── Help ──────────────────────────────────────────────────────────────
help:
	@echo "Open Clawd Monorepo — Makefile targets:"
	@echo ""
	@echo "  all                     Build all workspaces"
	@echo "  check-deps              Verify required tooling"
	@echo ""
	@echo "  zk-router               Build zk-router (TypeScript)"
	@echo "  zk-router-dev           Run zk-router in dev mode"
	@echo "  zk-router-start         Start zk-router production"
	@echo "  zk-router-test          Run zk-router tests"
	@echo ""
	@echo "  clawdbot-go             Build ClawdBot Go CLI"
	@echo "  clawdbot-go-tui         Build ClawdBot Go TUI"
	@echo "  clawdbot-go-studio      Build OpenClawd Studio"
	@echo "  clawdbot-go-all         Build all Go targets"
	@echo "  clawdbot-go-orin        Cross-compile for Orin Nano"
	@echo "  clawdbot-go-rpi         Cross-compile for Raspberry Pi"
	@echo "  clawdbot-go-riscv       Cross-compile for RISC-V"
	@echo "  clawdbot-go-macos       Build for macOS ARM64"
	@echo "  clawdbot-go-cross       All cross-compilation targets"
	@echo "  clawdbot-go-test        Run Go tests"
	@echo "  clawdbot-go-clean       Clean Go artifacts"
	@echo ""
	@echo "  clawd-code              Build clawd-code"
	@echo "  clawd-grok              Build clawd-grok (Bun)"
	@echo "  mcp-server              Build MCP server"
	@echo ""
	@echo "  docker-zk-router        Build zk-router Docker image"
	@echo "  docker-clawdbot-go      Build clawdbot-go Docker image"
	@echo ""
	@echo "  clean                   Remove all build artifacts"
	@echo "  install                 Link binaries locally"