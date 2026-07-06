# @openclawdsolana/clawd-perps

This package provides the local SDK surface expected by
`clawd-agents/clawd-perps-agent`.

The full Phoenix Rise SDK is not bundled in this checkout. Methods fail closed
with `ToolResult.success = false`, which lets the agent's Phoenix adapter fall
back to the Vulcan CLI path already implemented in `src/adapters/phoenixRise.ts`.
