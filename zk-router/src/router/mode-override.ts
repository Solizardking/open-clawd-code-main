/**
 * zk-router — Mode Override Detection
 *
 * Users prefix or include mode directives to force a specific tier:
 *   "simple mode: ..."  or  "/simple ..."   → SIMPLE
 *   "medium mode: ..."  or  "/medium ..."   → MEDIUM
 *   "complex mode: ..." or  "/complex ..."  → COMPLEX
 *   "max mode: ..."     or  "/max ..."      → REASONING
 *   "reasoning mode: ..." or "/reasoning ..." → REASONING
 *
 * Returns the forced tier and cleaned prompt (directive stripped), or
 * null if no override was detected.
 */

import type { ModeOverride, Tier } from "./types.js";

const MODE_MAP: Record<string, Tier> = {
  // SIMPLE
  simple: "SIMPLE",
  basic: "SIMPLE",
  cheap: "SIMPLE",

  // MEDIUM
  medium: "MEDIUM",
  balanced: "MEDIUM",

  // COMPLEX
  complex: "COMPLEX",
  advanced: "COMPLEX",

  // REASONING
  max: "REASONING",
  reasoning: "REASONING",
  think: "REASONING",
  deep: "REASONING",
};

export function detectModeOverride(prompt: string): ModeOverride | null {
  // Pattern 1: "/mode ..." at start of message
  const slashMatch = prompt.match(/^\/([a-z]+)\s+/i);
  if (slashMatch) {
    const mode = slashMatch[1].toLowerCase();
    if (MODE_MAP[mode]) {
      return {
        tier: MODE_MAP[mode],
        alias: `/${mode}`,
        cleanedPrompt: prompt.slice(slashMatch[0].length).trim(),
      };
    }
  }

  // Pattern 2: "mode mode: ..." or "mode mode, ..." at start
  const prefixMatch = prompt.match(/^([a-z]+)\s+mode[:\s,]+/i);
  if (prefixMatch) {
    const mode = prefixMatch[1].toLowerCase();
    if (MODE_MAP[mode]) {
      return {
        tier: MODE_MAP[mode],
        alias: `${mode} mode`,
        cleanedPrompt: prompt.slice(prefixMatch[0].length).trim(),
      };
    }
  }

  // Pattern 3: "[mode]" at start
  const bracketMatch = prompt.match(/^\[([a-z]+)\]\s*/i);
  if (bracketMatch) {
    const mode = bracketMatch[1].toLowerCase();
    if (MODE_MAP[mode]) {
      return {
        tier: MODE_MAP[mode],
        alias: `[${mode}]`,
        cleanedPrompt: prompt.slice(bracketMatch[0].length).trim(),
      };
    }
  }

  return null;
}

export function listModeAliases(): Array<{ alias: string; tier: Tier; pattern: string }> {
  return [
    { alias: "simple",   tier: "SIMPLE",    pattern: "/simple …, simple mode: …, [simple] …" },
    { alias: "basic",    tier: "SIMPLE",    pattern: "/basic …, basic mode: …" },
    { alias: "cheap",    tier: "SIMPLE",    pattern: "/cheap …, cheap mode: …" },
    { alias: "medium",   tier: "MEDIUM",    pattern: "/medium …, medium mode: …, [medium] …" },
    { alias: "balanced", tier: "MEDIUM",    pattern: "/balanced …" },
    { alias: "complex",  tier: "COMPLEX",   pattern: "/complex …, complex mode: …, [complex] …" },
    { alias: "advanced", tier: "COMPLEX",   pattern: "/advanced …" },
    { alias: "max",      tier: "REASONING", pattern: "/max …, max mode: …, [max] …" },
    { alias: "reasoning",tier: "REASONING", pattern: "/reasoning …, reasoning mode: …" },
    { alias: "think",    tier: "REASONING", pattern: "/think …" },
    { alias: "deep",     tier: "REASONING", pattern: "/deep …, deep mode: …" },
  ];
}
