---
name: pay
version: 1.0.0
description: User-authorized paid HTTP/API access for agents through local Pay MCP and TouchID-gated payments (x402 MPP HTTP 402). Covers search, scraping, enrichment, AI/media generation, blockchain data, and more.
homepage: https://x402.wtf/skills/pay
author: Clawd
license: MIT
tags: [x402, payments, mpp, http-402, monetization, agents]
---

# Pay Skill

> User-authorized paid API access for agents through the x402 (MPP / HTTP 402) payment protocol.

## When to Use This Skill

- Agent needs to call a paid external API (search, scrape, enrichment, AI, image gen, blockchain data, etc.)
- User wants to monetize a hosted service through pay-per-call
- Building a flow where the agent gets a `402 Payment Required` and pays via local wallet

## What Is x402?

`x402` is an open payment protocol that extends HTTP with native pay-per-call semantics. When a request hits a paid endpoint:

1. The endpoint returns `402 Payment Required` with a quote (price, asset, recipient, memo)
2. The agent's local Pay MCP signs and submits a SPL/USDC transfer on Solana to settle the quote
3. The agent retries the request with the payment receipt header
4. The endpoint serves the response

Settlement is non-custodial — the user owns their funds, the agent never holds them.

## Key Tools

The Pay MCP server exposes:

| Tool | Purpose |
| --- | --- |
| `pay_quote` | Inspect a 402 quote — price, asset, recipient, memo, expiry |
| `pay_authorize` | TouchID-gated wallet unlock + payment signing (macOS) |
| `pay_settle` | Submit a paid request, retry with payment receipt |
| `pay_history` | Recent payments — amounts, recipients, receipts |
| `pay_balance` | Per-asset balance available for x402 spend |
| `pay_limit` | Set or change per-call / daily spend cap |

## Trigger Phrases

| User says | Tool |
| --- | --- |
| "fetch this paid URL" / "call the x402 endpoint" | `pay_quote` → `pay_settle` |
| "search using the paid search API" | `pay_settle` on the search endpoint |
| "show my recent payments" | `pay_history` |
| "set a $5 daily spend cap" | `pay_limit` |
| "what's my x402 balance" | `pay_balance` |

## Configuration

Set in `~/.clawd-code/.env`:

```bash
X402_WALLET_KEYPAIR=/path/to/your/solana-wallet.json
X402_DEFAULT_ASSET=USDC
X402_DEFAULT_NETWORK=solana-mainnet
X402_DAILY_LIMIT_USDC=25
X402_TOUCHID_REQUIRED=true
```

## Safety

- All x402 payments require **TouchID** confirmation on macOS
- Daily and per-call spend caps are enforced locally
- Quote + receipt are logged to `~/.clawd/pay-history.jsonl` (mode 0600)
- The agent **never** sees the private key — it only triggers the local Pay MCP to sign

## Reference Files

- `x402-protocol.md` — HTTP 402 + MPP spec overview
- `solana-settlement.md` — SPL transfer flow + memo format
- `touchid-gate.md` — macOS LocalAuthentication wiring

## Example Flow

```text
user: "Get me the latest on-chain Solana perps funding rates from the paid API"

agent:
  1. call pay_quote on https://api.example.com/funding-rates
  2. receive quote: 0.05 USDC, recipient Gxxx, expiry 60s
  3. ask user to confirm via TouchID
  4. call pay_settle → submit transfer + retry
  5. log receipt to history
  6. return funding-rate JSON to user
```
