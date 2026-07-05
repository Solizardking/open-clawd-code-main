# Ollama Model Bridge

zk-router hosts the Solana Clawd local model fleet as a first-class provider route named `ollama`.

## Runtime

Default local upstream:

```bash
ZKROUTER_OLLAMA_HOST=http://127.0.0.1:11434
```

If the upstream already exposes an OpenAI-compatible `/v1` base URL:

```bash
ZKROUTER_OLLAMA_BASE_URL=https://your-mesh.example/v1
```

Disable the local fleet without deleting registry entries:

```bash
ZKROUTER_OLLAMA_ENABLED=false
```

## Router Usage

```bash
curl -sS http://127.0.0.1:18800/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "deepsolana",
    "messages": [{"role":"user","content":"Summarize the risk in this Solana transaction."}],
    "stream": false
  }'
```

## Model IDs

| Model | Primary Alias | Use |
| --- | --- | --- |
| `8bit/DeepSolana:latest` | `deepsolana` | Solana reasoning and research |
| `8bit/solana-trading-factory:latest` | `trading-factory` | Trading strategy and market workflows |
| `8bit/solana-trading-factory:8b-lora-20260620` | `trading-factory-lora` | Fixed LoRA checkpoint |
| `8bit/solana-clawd-core-ai:latest` | `clawd-core` | Fast local Clawd orchestration |
| `8bit/solana-clawd-core-ai:1.5b-merged-20260620` | `clawd-core-merged` | Fixed merged checkpoint |
| `8bit/solana-clawd-core-ai:preview` | `clawd-core-preview` | Core AI preview |
| `8bit/solana-clawd:preview` | `clawd-preview` | Clawd preview runtime |
| `hermes3:8b` | `hermes3` | Tool-friendly local chat |
| `qwen2.5:1.5b` | `qwen-local` | Fast small local tasks |
| `nemotron3:33b` | `nemotron3` | Larger local reasoning |

## Agent Harnesses

Run this once from the repo root to place a neutral `clawd-models.json` bridge file in each agent-harness directory:

```bash
node scripts/install-agent-model-bridge.mjs
```

The script reads `.agents/models/solana-ollama-models.json` and writes a compact pointer into directories such as `.claude`, `.continue`, `.qwen`, `.goose`, `.openhands`, and `web/.agents`. It avoids build caches and dependency directories.
