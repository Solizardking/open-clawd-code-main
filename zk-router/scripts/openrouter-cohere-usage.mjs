#!/usr/bin/env node
import { OpenRouter } from "@openrouter/sdk";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error("OPENROUTER_API_KEY is required");
  process.exit(1);
}

const model = process.env.OPENROUTER_COHERE || "cohere/north-mini-code:free";
const serverURL =
  process.env.CLAWDROUTER_OPENROUTER_BASE_URL ||
  process.env.ZKROUTER_OPENROUTER_BASE_URL ||
  process.env.OPENROUTER_BASE_URL ||
  "https://openrouter.ai/api/v1";
const timeoutMs = Number(process.env.OPENROUTER_USAGE_TIMEOUT_MS ?? "30000");

const openrouter = new OpenRouter({
  apiKey,
  serverURL,
  httpReferer: "https://zk.x402.wtf",
  appTitle: "ClawdRouter Cohere usage check",
  timeoutMs,
});
const ctrl = new AbortController();
const timer = setTimeout(() => ctrl.abort(), timeoutMs);

try {
  const stream = await openrouter.chat.send({
    chatRequest: {
      model,
      messages: [
        {
          role: "user",
          content: "How many r's are in the word 'strawberry'?",
        },
      ],
      stream: true,
      streamOptions: { includeUsage: true },
    },
  }, { timeoutMs, signal: ctrl.signal });

  let response = "";
  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content;
    if (content) {
      response += content;
      process.stdout.write(content);
    }

    const reasoningTokens =
      chunk.usage?.reasoningTokens ??
      chunk.usage?.completionTokensDetails?.reasoningTokens ??
      chunk.usage?.outputTokensDetails?.reasoningTokens;
    if (reasoningTokens !== undefined && reasoningTokens !== null) {
      console.log("\nReasoning tokens:", reasoningTokens);
    }
  }

  if (!response) {
    console.error("No streamed content received");
    process.exitCode = 2;
  }
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`OpenRouter Cohere usage check failed: ${message}`);
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
}
