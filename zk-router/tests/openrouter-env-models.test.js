import assert from "node:assert/strict";
import test from "node:test";
import { getModel, resolveAlias } from "../src/models.js";
test("OpenRouter env-backed model slots are registered as holder-only models", () => {
    const flashImage = getModel("google/gemini-3.1-flash-image");
    assert.ok(flashImage);
    assert.equal(flashImage.route, "openrouter");
    assert.equal(flashImage.holderOnly, true);
    assert.equal(flashImage.modality, "image");
    assert.deepEqual(flashImage.capabilities, ["image_generation"]);
    const proImage = getModel("gemini-pro-image");
    assert.ok(proImage);
    assert.equal(proImage.id, "google/gemini-3-pro-image");
    assert.equal(proImage.holderOnly, true);
    assert.equal(proImage.modality, "image");
    const cohere = getModel("cohere");
    assert.ok(cohere);
    assert.equal(cohere.id, "cohere/north-mini-code:free");
    assert.equal(cohere.free, true);
    assert.equal(cohere.reasoning, true);
    assert.equal(cohere.holderOnly, true);
    assert.ok(cohere.capabilities?.includes("streaming_usage"));
    assert.ok(cohere.capabilities?.includes("reasoning_tokens"));
});
test("OpenRouter env-backed model slots can be overridden by env", () => {
    const previous = process.env.OPENROUTER_COHERE;
    process.env.OPENROUTER_COHERE = "cohere/custom-north:free";
    try {
        assert.equal(resolveAlias("north-mini-code"), "cohere/custom-north:free");
        assert.equal(getModel("cohere")?.id, "cohere/custom-north:free");
    }
    finally {
        if (previous === undefined) {
            delete process.env.OPENROUTER_COHERE;
        }
        else {
            process.env.OPENROUTER_COHERE = previous;
        }
    }
});
//# sourceMappingURL=openrouter-env-models.test.js.map