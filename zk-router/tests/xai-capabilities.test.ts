import assert from "node:assert/strict";
import test from "node:test";
import { XAI_CAPABILITIES } from "../src/xai.ts";

test("xAI capability manifest advertises search and tool routes", () => {
  const byId = new Map(XAI_CAPABILITIES.map((capability) => [capability.id, capability]));

  assert.deepEqual(byId.get("web-search")?.tools, ["web_search"]);
  assert.deepEqual(byId.get("x-search")?.tools, ["x_search"]);
  assert.deepEqual(byId.get("deep-search")?.tools, ["web_search", "x_search"]);
  assert.deepEqual(byId.get("code-execution")?.tools, ["code_execution"]);
  assert.deepEqual(byId.get("multi-agent-research")?.models, ["grok-4.20-multi-agent"]);

  for (const id of ["web-search", "x-search", "deep-search", "code-execution", "multi-agent-research"]) {
    assert.equal(byId.get(id)?.route, "/v1/xai/responses");
    assert.equal(byId.get(id)?.holderOnly, true);
  }
});
