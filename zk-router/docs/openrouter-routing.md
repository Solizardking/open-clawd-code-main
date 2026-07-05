# OpenRouter Routing Features

zk-router forwards OpenRouter-compatible routing controls on chat completion requests and adds a few local conveniences around model metadata, private model slots, and response-cache headers.

## Private Models

OpenRouter Private Models are invite-only Enterprise beta endpoints that let approved users and organizations call custom, fine-tuned, or dedicated deployments through the standard OpenRouter API. Private model slugs do not appear in OpenRouter public model lists.

Configure private slugs locally with any of:

```bash
OPENROUTER_PRIVATE_MODEL=acme/private-model
OPENROUTER_PRIVATE_MODEL1=acme/private-model
OPENROUTER_PRIVATE_MODELS=acme/private-model,acme/second-private-model
```

Configured private models are advertised by `/v1/models` with `x_clawd.privateModel: true`, `x_clawd.source: "private"`, and `x_clawd.holderOnly: true`. The holder gate keeps a public zk-router deployment from exposing the operator's OpenRouter private-model access to anonymous callers.

## Model Fallbacks

OpenRouter supports the `models` request field for priority-ordered failover:

```json
{
  "model": "openai/gpt-5.2",
  "models": ["anthropic/claude-sonnet-4.5", "google/gemini-2.5-pro"],
  "messages": [{ "role": "user", "content": "Hello" }]
}
```

zk-router passes caller-provided `models` through unchanged. For `zkrouter/auto` requests where the caller did not provide `models`, zk-router now sends the selected tier's fallback chain to OpenRouter so upstream downtime, rate limits, moderation refusals, and context errors can fail over at the OpenRouter layer.

## Provider Routing

The OpenRouter `provider` object is passed through unchanged. Supported fields include:

- `order`, `only`, and `ignore` for provider allow/deny ordering.
- `allow_fallbacks` to disable backup providers.
- `require_parameters` to require provider support for all request parameters.
- `data_collection`, `zdr`, and `enforce_distillable_text` for data-policy constraints.
- `quantizations`, `sort`, `preferred_min_throughput`, `preferred_max_latency`, and `max_price` for performance and price constraints.

Example:

```json
{
  "model": "openai/gpt-5.2",
  "provider": {
    "sort": "throughput",
    "allow_fallbacks": true,
    "data_collection": "deny"
  },
  "messages": [{ "role": "user", "content": "Hello" }]
}
```

## Auto Exacto

OpenRouter's Auto Exacto provider optimization runs automatically for tool-calling requests. zk-router does not need a local toggle: if your request includes `tools`, the request body is forwarded and OpenRouter can reorder providers by tool-call quality signals.

To opt out and restore price sorting, set:

```json
{
  "provider": { "sort": "price" }
}
```

or use the `:floor` virtual variant.

## Model Variants

OpenRouter virtual variants can be appended to model IDs:

- `:free` uses a free variant when OpenRouter offers one.
- `:extended` requests an extended-context variant.
- `:nitro` prioritizes throughput. zk-router also translates this to `provider.sort: "throughput"` before forwarding.
- `:online` is deprecated by OpenRouter; prefer the `openrouter:web_search` server tool. Existing `:online` slugs are still forwarded.
- `:thinking` enables extended reasoning variants where available.
- `:floor` prioritizes price. zk-router translates this to `provider.sort: "price"`.

Variant slugs resolve against local base-model metadata. For example, `sonnet:nitro` resolves the `sonnet` alias to `anthropic/claude-sonnet-4.5:nitro` for routing metadata.

## Response Caching

OpenRouter response caching is enabled with headers. zk-router supports both direct headers and request-body convenience fields:

```json
{
  "model": "google/gemini-2.5-flash",
  "cache_enabled": true,
  "cache_ttl_seconds": 600,
  "messages": [{ "role": "user", "content": "What is the meaning of life?" }]
}
```

These request fields are translated to:

- `X-OpenRouter-Cache`
- `X-OpenRouter-Cache-TTL`
- `X-OpenRouter-Cache-Clear`

The convenience fields are stripped from the JSON body before forwarding. Incoming `X-OpenRouter-Cache*` headers are also forwarded. Cache response headers such as `X-OpenRouter-Cache-Status`, `X-OpenRouter-Cache-Age`, `X-OpenRouter-Cache-TTL`, and `X-Generation-Id` are copied back to the client.
