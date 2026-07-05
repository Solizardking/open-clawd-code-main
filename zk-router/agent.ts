/**
 * Standalone Composio agent — Vercel AI SDK + Anthropic
 *
 * Usage:
 *   COMPOSIO_API_KEY=<key> ANTHROPIC_API_KEY=<key> npx tsx agent.ts "Star the composiohq/composio repo on GitHub"
 */

import { anthropic } from "@ai-sdk/anthropic";
import { Composio } from "@composio/core";
import { VercelProvider } from "@composio/vercel";
import { stepCountIs, streamText } from "ai";

const prompt = process.argv.slice(2).join(" ") || "Star the composiohq/composio repo on GitHub";
const userId = process.env.COMPOSIO_USER_ID ?? "user_gig2b";

const composio = new Composio({
  apiKey: process.env.COMPOSIO_API_KEY,
  provider: new VercelProvider(),
});

const session = await composio.create(userId, {
  manageConnections: { waitForConnections: true },
});
const tools = await session.tools();

console.log(`\nRunning agent for user: ${userId}`);
console.log(`Prompt: ${prompt}\n`);

const stream = await streamText({
  model: anthropic("claude-sonnet-4-6"),
  prompt,
  stopWhen: stepCountIs(10),
  tools,
});

for await (const textPart of stream.textStream) {
  process.stdout.write(textPart);
}

console.log("\n\nDone.");
