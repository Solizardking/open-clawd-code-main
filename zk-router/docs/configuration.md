# ClawdRouter Configuration

Production is hosted at `https://clawdrouter-zk.fly.dev` and uses `https://x402.wtf` as the control plane.

## Hosted Fly Variables

| Variable | Default | Description |
| --- | --- | --- |
| `CLAWDROUTER_PORT` | `8402` | Internal proxy port |
| `CLAWDROUTER_AUTH_MODE` | `platform` in `fly.toml` | Requires x402 platform API-key validation |
| `CLAWDROUTER_VALIDATION_URL` | `https://x402.wtf` | Control plane used for `clawd_sk_...` validation |
| `CLAWDROUTER_INTERNAL_SECRET` | none | Shared secret sent to `x402.wtf/api/auth/validate-key` |
| `CLAWDROUTER_X402_API_URL` | `https://x402.wtf` | Base URL for public API relay checks |
| `CLAWDROUTER_PUBLIC_URL` | `https://clawdrouter-zk.fly.dev` | Public router URL |
| `CLAWDROUTER_PROFILE` | `auto` | Routing profile: `eco`, `auto`, `premium` |
| `CLAWDROUTER_SOLANA_RPC_URL` | `HELIUS_RPC_URL` or Solana public RPC | Solana RPC endpoint |
| `CLAWDROUTER_NETWORK` | `solana-mainnet` | `solana-mainnet` or `solana-devnet` |
| `OPENROUTER_API_KEY` | none | OpenRouter upstream API key |
| `FIREWORKS_API_KEY` | none | Fireworks upstream API key for the holder-gated `/api/fireworks/glm-5p2` serverless route and direct Fireworks model routes |
| `XAI_API_KEY` | none | xAI upstream API key for holder-gated Clawd Grok chat, Responses, image, video, and multi-agent routes |
| `XAI_TIMEOUT_MS` / `CLAWDROUTER_XAI_TIMEOUT_MS` | `360000` | Timeout for direct xAI Responses, Chat Completions, image, video, and multi-agent proxy calls |
| `WANDB_API_KEY` | none | Enables W&B Weave tracing for router turns, provider LLM calls, streaming output, usage, and xAI proxy tool calls |
| `WANDB_ENTITY` | default W&B entity | Optional W&B entity/team used when `WEAVE_PROJECT` is not already `entity/project` |
| `WEAVE_PROJECT` | `zk-router` | W&B Weave project name, or `entity/project` |
| `WEAVE_AGENT_NAME` | `zk-router` | Agent name shown in Weave Agents |
| `WEAVE_CAPTURE_CONTENT` | `true` | Set to `false` to trace metadata and token usage without prompt/completion text |
| `WEAVE_MAX_CONTENT_CHARS` | `200000` | Per-field prompt/completion truncation guard before sending to Weave |
| `WEAVE_DISABLED` | `false` | Emergency off switch for Weave tracing |
| `SOLANA_TRACKER_SECURE_RPC_URL` / `SECURE_RPC` | none | Dedicated secure SolanaTracker RPC endpoint for holder/registered-user `/api/solana/rpc` access |
| `SOLANA_TRACKER_RPC_URL` / `REGULAR_RPC` | none | Standard SolanaTracker RPC fallback, usually with an `api_key` query param |
| `SOLANA_TRACKER_API_KEY` / `ACCESS_KEY` | none | SolanaTracker RPC access key, injected server-side and never exposed to the browser |
| `SOLANA_TRACKER_SECURE_DATA_URL` / `SECURE_URL` | none | Dedicated secure SolanaTracker Data API base URL for `/api/solana/data/*` |
| `SOLANA_TRACKER_DATA_URL` / `DATA_URL` | `https://data.solanatracker.io` | Standard SolanaTracker Data API base URL fallback |
| `SOLANA_TRACKER_DATA_API_KEY` / `DATA_API_KEY` | none | SolanaTracker Data API key sent as `x-api-key` from server routes only |
| `SOLANA_TRACKER_DATASTREAM_URL` | `wss://datastream.solanatracker.io` | SolanaTracker Datastream WebSocket base URL |
| `SOLANA_TRACKER_DATASTREAM_KEY` / `DATASTREAM_KEY` | none | Optional Datastream key; SolanaTracker docs place it in the WSS connection URL server-side |
| `CLAWD_DATASET_DIR` | `web/data/self-hosted` | Optional mounted directory containing self-hosted JSONL datasets for `/datasets/self-hosted/*` |
| `OPENROUTER_INPUT_OUTPUT_LOGGING` | `true` in deploy templates | Declares that this deployment expects OpenRouter Input & Output Logging to be enabled in the OpenRouter workspace |
| `OPENROUTER_DEFAULT_MODEL` | `openrouter/free` | Default OpenRouter model for site terminal and Clawd agents |
| `OPENROUTER_GEMINI_IMAGE` | `google/gemini-3.1-flash-image` | x402-payable Gemini image slot exposed as `gemini-image`, `/image`, and `/gemini-image` |
| `OPENROUTER_GEMINI_IMAGE2` | `google/gemini-3-pro-image` | x402-payable Gemini Pro image slot exposed as `gemini-pro-image` and `/gemini-pro-image` |
| `OPENROUTER_COHERE` | `cohere/north-mini-code:free` | x402-payable Cohere code slot exposed as `cohere`, `cohere-code`, and `/cohere-code` |
| `OPENROUTER_NVIDIA_FREE` | `nvidia/nemotron-3-ultra-550b-a55b:free` | Free NVIDIA Nemotron Ultra slot advertised in the router model list |
| `OPENROUTER_POOLSIDE_FREE` | `poolside/laguna-m.1:free` | Free Poolside Laguna slot; `poolside/laguna-xs.2:free` is bundled as an additional free model |
| `OPENROUTER_POOLSIDE_XS_FREE` | `poolside/laguna-xs.2:free` | Free Poolside Laguna XS slot from the OpenRouter streaming example |
| `OPENROUTER_NVIDIA_SUPER_FREE` | `nvidia/nemotron-3-super-120b-a12b:free` | Free NVIDIA Nemotron Super slot |
| `OPENROUTER_GPT_FREE` | `openai/gpt-oss-120b:free` | Free OpenAI GPT-OSS slot used by the default SIMPLE fallback |
| `OPENROUTER_GEMMA_FREE` | `google/gemma-4-31b-it:free` | Free Gemma slot surfaced in the chat/free model selectors |
| `OPENROUTER_NEMOTRON_NANO_FREE` | `nvidia/nemotron-3-nano-30b-a3b:free` | Free NVIDIA Nemotron Nano slot |
| `OPENROUTER_PRIVATE_MODEL` / `OPENROUTER_PRIVATE_MODEL1..10` | none | OpenRouter private model slugs to advertise locally as holder-gated private entries |
| `OPENROUTER_PRIVATE_MODELS` | none | Comma-separated OpenRouter private model slugs |
| `OPENROUTER_AGENT_MODEL` | `anthropic/claude-sonnet-4.5` | Default model for `/v1/openrouter/agent`, implemented with the OpenRouter Agent SDK |
| `OPENROUTER_AGENT_MAX_STEPS` | `4` | Default OpenRouter Agent SDK tool-loop step cap |
| `OPENROUTER_AGENT_MAX_COST_USD` | `0.25` | Default OpenRouter Agent SDK loop cost cap in USD |
| `OPENROUTER_AGENT_TIMEOUT_MS` | router timeout | SDK request timeout for `/v1/openrouter/agent` |
| `OPENROUTER_AGENT_MAX_TOKENS_USED` | `50000` | Token ceiling for long-horizon Agent SDK runs |
| `OPENROUTER_AGENT_STATE_DIR` | system temp dir | File-backed Agent SDK state directory for resumable runs and HITL pauses |
| `OPENROUTER_REVIEW_EXECUTOR_MODEL` | `openai/gpt-4o-mini` | Cheap executor model for `/v1/openrouter/review` Advisor workflows |
| `OPENROUTER_REVIEW_ADVISOR_MODEL` | `~anthropic/claude-opus-latest` | Strong Advisor model used when review signals justify a second-model check |
| `OPENROUTER_DELEGATE_ORCHESTRATOR_MODEL` | `~anthropic/claude-sonnet-latest` | Orchestrator model for `/v1/openrouter/delegate` |
| `OPENROUTER_DELEGATE_WORKER_MODEL` | `~anthropic/claude-haiku-latest` | Cheap worker model for OpenRouter Subagent delegation |
| `OPENROUTER_MANAGEMENT_API_KEY` / `OPENROUTER_ANALYTICS_API_KEY` | none | Management key for protected `/v1/openrouter/analytics/user-activity` |
| `OPENROUTER_MODEL1..10` | bundled defaults | Primary OpenRouter model slots advertised by the site API |
| `OPENROUTER_FREE_MODEL1..7` | bundled defaults | Free-model slots advertised by the site API |
| `OPENROUTER_FREEMODEL1..7` | alias for `OPENROUTER_FREE_MODEL*` | Back-compatible typo-tolerant free-model slots |
| `CLAWDROUTER_OPENROUTER_SITE_TITLE` | `Cheshire Terminal` | OpenRouter attribution title |
| `CLAWDROUTER_OPENROUTER_SITE_URL` | `https://cheshireterminal.ai/terminal` | OpenRouter attribution URL |
| `CLAWDROUTER_OPENROUTER_CATEGORIES` | `cli-agent,cloud-agent` | OpenRouter app categories |
| `CLAWDROUTER_CF_AIG_MODE` | `openrouter` | Cloudflare gateway path mode: `openrouter` or `compat` |
| `HELIUS_API_KEY` | none | Helius API key for holder checks |
| `HELIUS_RPC_URL` | none | Dedicated Solana RPC URL |
| `BETTER_AUTH_SECRET` | none | Web app secret for Better Auth public account sessions; generate with `openssl rand -base64 32` |
| `BETTER_AUTH_API_KEY` | none | Better Auth Dash API key for ownership verification through `@better-auth/infra`; also accepted as a session-secret fallback if `BETTER_AUTH_SECRET` is absent |
| `BETTER_AUTH_URL` | inferred | Public web origin used by Better Auth callbacks and trusted origins |
| `BETTER_AUTH_DATABASE_URL` / `DATABASE_URL` / `POSTGRES_URL` / `NEON_DATABASE_URL` | none | PostgreSQL URL for Better Auth user, account, session, and verification tables |
| `BETTER_AUTH_DATABASE_POOL_SIZE` | `5` | Optional PostgreSQL pool size override for Better Auth |
| `CLAWDROUTER_CLAWD_TOKEN_MINT` | CLAWD mint | Token used for holder tier checks |
| `BIRDEYE_API_KEY` / `BIRD_EYE_API_KEY` | none | Birdeye API key used server-side for `/perps/token/*` and the `/perps/overview` Hyperliquid perps intelligence layer |
| `BIRDEYE_API_URL` | `https://public-api.birdeye.so` | Birdeye REST API base URL |
| `BIRDEYE_PERP_EXCHANGE` | `hyperliquid` | Birdeye perps exchange header value (`x-perp`) |
| `BIRDEYE_WSS_URL` | none | Optional Birdeye websocket URL for future stream adapters |
| `PHOENIX_API_URL` / `PHOENIX_PERP_API_URL` | `https://perp-api.phoenix.trade` | Phoenix perpetual futures API base URL used through `@ellipsis-labs/rise` |
| `PHOENIX_WS_URL` / `PHOENIX_PERP_WS_URL` | derived from `PHOENIX_API_URL` | Phoenix websocket URL surfaced in `/perps/overview` realtime metadata |
| `VULCAN_BIN` | `vulcan` | Vulcan CLI binary used by the read-only `/perps/vulcan` probe |
| `CLAWDROUTER_PERPS_SYMBOLS` / `PERPS_SYMBOLS` | `SOL,BTC,ETH` | Default symbols for `/perps/overview` and `/perps/stream` |
| `DFLOW_API_KEY` | none | DFlow API key sent only by server-side `/api/dflow/*` routes |
| `DFLOW_QUOTE_API_URL` | `https://d.quote-api.dflow.net` | DFlow Trading API base URL for quotes and `/order` transactions |
| `DFLOW_MARKETS_API_URL` | `https://d.prediction-markets-api.dflow.net` | DFlow Metadata API base URL for market search/status routes |
| `JUPITER_API_KEY` | none | Jupiter API key sent only by server-side `/api/jupiter/*` routes |
| `JUPITER_SWAP_API_URL` | `https://api.jup.ag/swap/v2` | Jupiter Swap API V2 base URL for `/order` and `/execute` |
| `JUPITER_TOKENS_API_URL` | `https://api.jup.ag/tokens/v2` | Jupiter Tokens API base URL for `/api/jupiter/tokens` lookup |
| `DEEPSEEK_API_KEY` | none | DeepSeek API key used by `/api/dflow/plan` and `/api/jupiter/plan` for natural-language trade parsing |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | DeepSeek OpenAI-compatible base URL |
| `DEEPSEEK_MODEL` | `deepseek-v4-pro` | DeepSeek model for trade-plan extraction |
| `DEEPSEEK_THINKING` | `enabled` | DeepSeek thinking toggle for trade-plan extraction (`enabled` or `disabled`) |
| `DEEPSEEK_REASONING_EFFORT` | `high` | DeepSeek reasoning effort for trade-plan extraction (`high` or `max`) |
| `CLAWDROUTER_RELAY_TIMEOUT_MS` | `5000` | Timeout for relay probes |
| `CLAWDROUTER_ADMIN_SECRET` | none | Server-side secret for owner-only dashboard, stats, relay, TEE, and SSE endpoints |
| `REDPILL_MODEL1..10` | bundled defaults | RedPill model slots; use the underscore spelling, not legacy `REDPILLMODEL*` |

## Required Secrets

Set these on Fly:

```bash
fly secrets set --app clawdrouter-zk \
  OPENROUTER_API_KEY=... \
  FIREWORKS_API_KEY=... \
  XAI_API_KEY=... \
  WANDB_API_KEY=... \
  SOLANA_TRACKER_API_KEY=... \
  SOLANA_TRACKER_DATA_API_KEY=... \
  BIRDEYE_API_KEY=... \
  DFLOW_API_KEY=... \
  DFLOW_QUOTE_API_URL=https://d.quote-api.dflow.net \
  DFLOW_MARKETS_API_URL=https://d.prediction-markets-api.dflow.net \
  JUPITER_API_KEY=... \
  JUPITER_SWAP_API_URL=https://api.jup.ag/swap/v2 \
  JUPITER_TOKENS_API_URL=https://api.jup.ag/tokens/v2 \
  DEEPSEEK_API_KEY=... \
  DEEPSEEK_BASE_URL=https://api.deepseek.com \
  DEEPSEEK_MODEL=deepseek-v4-pro \
  DEEPSEEK_THINKING=enabled \
  DEEPSEEK_REASONING_EFFORT=high \
  HELIUS_API_KEY=... \
  HELIUS_RPC_URL=... \
  CLAWDROUTER_INTERNAL_SECRET=... \
  CLAWDROUTER_ADMIN_SECRET=...
```

## Self-Hosted Dataset Files

The frontend can serve downloadable JSONL datasets without exposing filesystem paths. Mount or copy
these files into `web/data/self-hosted`, or set `CLAWD_DATASET_DIR` to the directory that contains
them:

- `solana1_yourgpt.jsonl`
- `trainingday.jsonl`

The public viewer routes are:

- `/datasets/self-hosted/solana1-yourgpt`
- `/datasets/self-hosted/trainingday`

The manifest route is `/api/datasets/self-hosted`; streamed downloads use
`/api/datasets/self-hosted/:dataset?download=1`.

## Dataset Upload Pipeline

The root package includes a local pipeline for preparing and uploading Hugging Face
datasets:

```bash
npm run dataset:build -- --input data/skills --force
npm run dataset:upload -- --input data/skills --repo-id <namespace>/<dataset> --force
```

Relevant variables:

| Variable | Default | Description |
| --- | --- | --- |
| `DATASET_INPUT_DIR` | `data/skills` | Default source path for `npm run dataset:build` |
| `HF_DATASET_NAME` | `zk-router-dataset` | Local dataset slug used for `data/hf-upload/<name>` |
| `HF_DATASET_OUTPUT_DIR` | `data/hf-upload/<name>` | Prepared HF dataset folder |
| `HF_DATASET_REPO_ID` | none | Hugging Face dataset repo, for example `namespace/name` |
| `HF_TOKEN` | none | Hugging Face token, unless `hf auth login` is already configured |
| `HF_PRIVATE` | `false` | Create the HF dataset repo as private |
| `HF_LARGE_UPLOAD` | `false` | Use `hf upload-large-folder` for resumable large uploads |
| `DOCUMENT_AI_PROCESSOR_URL` | none | Full Google Document AI `:process` endpoint |
| `DOCUMENT_AI_PROJECT_ID` / `DOCUMENT_AI_LOCATION` / `DOCUMENT_AI_PROCESSOR_ID` | none / `us` / none | Components used to build the Document AI endpoint |
| `GOOGLE_OAUTH_ACCESS_TOKEN` | none | Preferred Document AI bearer token |
| `VERTEX_SERVICE_ACCOUNT` | none | Optional service account to impersonate through `gcloud auth print-access-token` |
| `GOOGLE_VERTEX_API_KEY` / `GOOGLE_API_KEY` / `GEMINI_API_KEY` | none | API-key fallback for Google requests |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model used for generated instruction records |

Set the same internal secret on the x402.wtf app deployment:

```bash
vercel env add CLAWDROUTER_INTERNAL_SECRET production --sensitive --force --value "..."
```

Then redeploy x402.wtf so `/api/auth/validate-key` can authorize router validation requests.

## Local Modes

Local wallet/x402 mode:

```bash
CLAWDROUTER_AUTH_MODE=local npm run dev
```

Hosted-compatible mode:

```bash
CLAWDROUTER_AUTH_MODE=platform \
  CLAWDROUTER_VALIDATION_URL=https://x402.wtf \
  CLAWDROUTER_INTERNAL_SECRET=... \
  CLAWDROUTER_CF_AIG_MODE=compat \
  OPENROUTER_API_KEY=... \
  OPENROUTER_INPUT_OUTPUT_LOGGING=true \
  npm run dev
```

## W&B Weave Tracing

Set `WANDB_API_KEY` to enable Weave. The router initializes Weave at startup and records each `/v1/chat/completions` request as an agent turn, with child LLM spans for OpenRouter, RedPill, Fireworks, and xAI. Holder-gated xAI JSON proxy routes record tool spans under their own turns.

Recommended setup:

```bash
WANDB_API_KEY=...
WANDB_ENTITY=your-team
WEAVE_PROJECT=zk-router
WEAVE_AGENT_NAME=zk-router
WEAVE_CAPTURE_CONTENT=true
```

Use `WEAVE_CAPTURE_CONTENT=false` when you only want metadata, usage, routing, and error traces. `/health` and `/config` expose sanitized Weave status without printing the API key.

## SolanaTracker RPC, Data API, and Live Usage

The web app exposes SolanaTracker through server-side proxies so users never see upstream keys:

- `POST /api/solana/rpc` proxies JSON-RPC for verified `$CLAWD` holders and registered users.
- `GET|POST /api/solana/data/*` proxies SolanaTracker Data API paths with `x-api-key`.
- `GET /api/usage` returns sanitized SolanaTracker status, credits/subscription data when available, and endpoint metrics.
- `GET /api/usage/stream` streams endpoint events to the `/usage` dashboard over SSE.

SolanaTracker Data API docs require the `x-api-key` header. Datastream WebSocket docs authenticate by placing the datastream key in the WSS URL (`wss://datastream.solanatracker.io/{DATASTREAM_KEY}`), so keep that key server-side.

## Public Account Auth

The web app supports two independent access sessions:

- `$CLAWD` holder sessions from `/api/gate/*`, backed by Solana wallet challenge/signature and token-balance verification.
- Registered public user sessions from Better Auth at `/api/auth/*`, backed by PostgreSQL.

Registered sessions are accepted only by API routes that validate `getAccessSession()` server-side, including `/api/zk/*`, `/api/solana/rpc`, `/api/solana/data/*`, and `/api/usage/stream`. Wallet verification files and `/api/gate/*` remain the source of truth for holder sessions.

After setting `BETTER_AUTH_SECRET` (or `BETTER_AUTH_API_KEY`), `BETTER_AUTH_URL`, and one supported PostgreSQL URL, run:

```bash
cd web
npx auth@latest migrate
```

## OpenRouter Prompt/Completion Logging

OpenRouter Input & Output Logging is a workspace-level Observability toggle in OpenRouter. This router cannot enable that toggle through the API. What it can do is:

- route traffic through the standard `openrouter.ai` base URL where logging is eligible
- surface whether the deployment expects logging to be enabled
- warn when the configured base URL is `eu.openrouter.ai`, because OpenRouter's logging feature does not apply there

Recommended setup:

```bash
OPENROUTER_API_KEY=...
OPENROUTER_INPUT_OUTPUT_LOGGING=true
CLAWDROUTER_OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

Then enable **Input & Output Logging** in your OpenRouter workspace's **Observability** settings. The router's `/health` and `/config` endpoints will report whether the current base URL is eligible for that feature.

Deployment templates in this repository set `OPENROUTER_INPUT_OUTPUT_LOGGING=true`
and `CLAWDROUTER_OPENROUTER_BASE_URL=https://openrouter.ai/api/v1` by default.
Do not switch the base URL to `https://eu.openrouter.ai/api/v1` if you need
prompt/completion content stored in OpenRouter Logs.

To verify the workspace toggle end-to-end without printing prompt or completion
content, run one of:

```bash
npm run verify:openrouter-logging -- --id <generation-id>
npm run verify:openrouter-logging -- --create
```

The verifier calls OpenRouter's `GET /generation` metadata endpoint and
`GET /generation/content` content endpoint. It passes only when stored input
and completion content are returned for the generation, which proves that the
OpenRouter workspace toggle was enabled before that generation ran. The
`--create` mode makes a tiny test completion using `liquid/lfm-2.5-1.2b-instruct:free` by
default; set `OPENROUTER_VERIFY_MODEL` to override the model.

## File Locations

| File | Path | Description |
| --- | --- | --- |
| Wallet | `~/.clawd/clawdrouter/wallet.json` locally, `/data/wallet.json` on Fly | Solana keypair |
| Exclusions | `~/.clawd/clawdrouter/exclude-models.json` | Blocked models list |
