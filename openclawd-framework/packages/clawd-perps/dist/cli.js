#!/usr/bin/env node
console.error(
  "@openclawdsolana/clawd-perps compatibility package is installed. " +
    "Use clawd-agents-perps for the local agent CLI or install the full openclawd-framework package.",
);
process.exitCode = 1;
