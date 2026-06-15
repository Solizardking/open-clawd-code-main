---
name: UltraThink
version: 1.0.0
description: Deep reasoning and ultra-thinking patterns for complex multi-step problems. Triggers when the user wants careful, long-form, multi-perspective analysis before acting.
homepage: https://x402.wtf/skills/UltraThink-SKill
author: Clawd
license: MIT
tags: [reasoning, planning, multi-step, analysis]
---

# UltraThink Skill

> Slow down before you act. Reason across many angles. Then ship.

## When to Use

- "think hard about this", "be thorough", "consider everything"
- Complex architecture decisions, large refactors, design choices with many tradeoffs
- Bug hunts that span multiple files or async boundaries
- Investigations where premature commitment would be expensive

## How It Works

1. **Frame** the question in 1–3 sentences; list explicit assumptions
2. **Deconstruct** into independent sub-questions; tackle each in parallel mental threads
3. **Counter-argue** — list reasons *against* the leading hypothesis
4. **Probe edges** — boundary conditions, concurrency, partial failures, security
5. **Synthesize** — a single concrete recommendation with rationale + alternatives
6. **Plan** — concrete next steps, with explicit acceptance criteria

## Output Shape

```text
# UltraThink: <topic>

## Assumptions
- ...

## Sub-questions
- Q1: ...
  - angle A: ...
  - angle B: ...
- Q2: ...

## Counter-arguments
- ...

## Edge cases / risks
- ...

## Recommendation
- ...

## Next steps
1. ...
```

## Anti-patterns to Avoid

- "It works in the happy path" → no edge analysis
- Listing pros/cons without ranking or deciding
- "Just rewrite it" without a migration plan
- Skipping the counter-arguments step
