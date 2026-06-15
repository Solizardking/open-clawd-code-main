#!/usr/bin/env bash
# Open Clawd monorepo install — bootstraps v2, clawd-code, and clawd-grok.
#
# Usage:
#   ./install.sh                # install v2 (Node) only
#   ./install.sh --full         # install v2 + clawd-code + clawd-grok
#   ./install.sh --no-test      # install but skip the test suites
#   ./install.sh --help         # show this help
#
# Requirements:
#   - Node.js >= 18
#   - npm  >= 9  (for npm workspaces)
#   - bun  >= 1.0 (only required for clawd-grok)
#   - python3 + venv (only required for ESP-IDF tooling)
set -euo pipefail

# ─── Defaults ───────────────────────────────────────────────────────────
INSTALL_V2=1
INSTALL_CLAWD_CODE=1
INSTALL_CLAWD_GROK=1
INSTALL_MCP_SERVER=1
RUN_TESTS=1
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

# ─── Help ───────────────────────────────────────────────────────────────
show_help() {
  sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
  echo ""
  echo "Per-package flags:"
  echo "  --no-v2           Skip v2 install"
  echo "  --no-clawd-code   Skip clawd-code install"
  echo "  --no-clawd-grok   Skip clawd-grok install"
  echo "  --no-test         Skip running the test suites"
  echo "  -h, --help        Show this help"
}

# ─── Argument parsing ───────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --full)            INSTALL_V2=1; INSTALL_CLAWD_CODE=1; INSTALL_CLAWD_GROK=1; INSTALL_MCP_SERVER=1; shift ;;
    --no-v2)           INSTALL_V2=0; shift ;;
    --no-clawd-code)   INSTALL_CLAWD_CODE=0; shift ;;
    --no-clawd-grok)   INSTALL_CLAWD_GROK=0; shift ;;
    --no-mcp-server)   INSTALL_MCP_SERVER=0; shift ;;
    --no-test)         RUN_TESTS=0; shift ;;
    -h|--help)         show_help; exit 0 ;;
    *) echo "Unknown flag: $1" >&2; show_help; exit 1 ;;
  esac
done

cd "$ROOT_DIR"

# ─── Banner ─────────────────────────────────────────────────────────────
cat <<'BANNER'
┌──────────────────────────────────────────────┐
│  Open Clawd — Monorepo Install               │
│  v2 (Node) · clawd-code (TypeScript) ·       │
│  clawd-grok (Bun)                            │
└──────────────────────────────────────────────┘
BANNER

# ─── Tooling checks ────────────────────────────────────────────────────
command -v node >/dev/null 2>&1 || { echo "✗ node not found in PATH" >&2; exit 1; }
command -v npm  >/dev/null 2>&1 || { echo "✗ npm not found in PATH" >&2; exit 1; }

NODE_MAJOR="$(node -p "Number(process.versions.node.split('.')[0])")"
if [[ "$NODE_MAJOR" -lt 18 ]]; then
  echo "✗ Node.js >= 18 required (found $(node -v))" >&2
  exit 1
fi
echo "✓ node $(node -v)"

if [[ "$INSTALL_CLAWD_GROK" -eq 1 ]]; then
  if ! command -v bun >/dev/null 2>&1; then
    echo "⚠ bun not found in PATH — clawd-grok install will be skipped"
    INSTALL_CLAWD_GROK=0
  else
    echo "✓ bun $(bun --version)"
  fi
fi

# ─── Install v2 (canonical surface) ────────────────────────────────────
if [[ "$INSTALL_V2" -eq 1 ]]; then
  echo ""
  echo "── v2 (Open Clawd canonical surface) ──"
  (cd "$ROOT_DIR/v2" && npm install)
  echo "✓ v2 dependencies installed"
fi

# ─── Install clawd-code ────────────────────────────────────────────────
if [[ "$INSTALL_CLAWD_CODE" -eq 1 ]]; then
  echo ""
  echo "── clawd-code (TypeScript) ──"
  (cd "$ROOT_DIR/clawd-code" && npm install)
  echo "✓ clawd-code dependencies installed"
fi

# ─── Install clawd-grok ────────────────────────────────────────────────
if [[ "$INSTALL_CLAWD_GROK" -eq 1 ]]; then
  echo ""
  echo "── clawd-grok (Bun) ──"
  (cd "$ROOT_DIR/clawd-grok" && bun install)
  echo "✓ clawd-grok dependencies installed"
fi

# ─── Install mcp-server (@pump-fun/mcp-server) ───────────────────────
if [[ "$INSTALL_MCP_SERVER" -eq 1 ]]; then
  echo ""
  echo "── mcp-server (@pump-fun/mcp-server, 55 tools) ──"
  (cd "$ROOT_DIR/mcp-server" && npm install)
  echo "✓ mcp-server dependencies installed"
  if [[ -d "$ROOT_DIR/mcp-server/dist" ]]; then
    echo "✓ mcp-server dist/ already present — ready for `npm run pump-mcp`"
  else
    echo "⚠ mcp-server dist/ missing — run `npm run mcp-server:build` to compile"
  fi
fi

# ─── Optional: root workspaces (for the open-clawd / clawd / occ bins) ─
if [[ "$INSTALL_V2" -eq 1 ]]; then
  echo ""
  echo "── root workspaces (open-clawd / clawd / occ bins) ──"
  (cd "$ROOT_DIR" && npm install --no-audit --no-fund)
  echo "✓ root workspaces linked"
fi

# ─── Test suites ───────────────────────────────────────────────────────
if [[ "$RUN_TESTS" -eq 1 ]]; then
  echo ""
  echo "── running v2 test harness ──"
  (cd "$ROOT_DIR" && node v2/test/test.mjs) || {
    echo "✗ v2 tests failed" >&2
    exit 1
  }
fi

# ─── Summary ───────────────────────────────────────────────────────────
cat <<'DONE'

┌──────────────────────────────────────────────┐
│  Open Clawd install complete.                │
│                                              │
│  Quick start:                                │
│    node src/index.mjs "explain this codebase"│
│    node v2/src/index.mjs -p "prompt"         │
│    npx tsx clawd-code/src/cli.ts --mode CODE │
│    bun run clawd-grok/src/index.ts           │
│                                              │
│  See README.md for monorepo layout and       │
│  per-package instructions.                   │
└──────────────────────────────────────────────┘
DONE
