/**
 * Tests for debiasing utilities.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { median } from "../judge/debiasing.js";

describe("median", () => {
  it("returns middle value for odd-length array", () => {
    assert.equal(median([1, 3, 5]), 3);
    assert.equal(median([5, 1, 3]), 3);
  });

  it("returns average of middle two for even-length array", () => {
    assert.equal(median([1, 2, 3, 4]), 2.5);
  });

  it("returns single value", () => {
    assert.equal(median([42]), 42);
  });

  it("returns 0 for empty array", () => {
    assert.equal(median([]), 0);
  });

  it("handles all same values", () => {
    assert.equal(median([0.9, 0.9, 0.9]), 0.9);
  });
});
