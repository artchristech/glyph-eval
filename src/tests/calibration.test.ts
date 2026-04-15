/**
 * Tests for judge calibration.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fitCalibration, calibrate } from "../stats/calibration.js";

describe("fitCalibration", () => {
  it("identity calibration when distributions match", () => {
    const scores = [0.7, 0.8, 0.9, 0.85, 0.88];
    const params = fitCalibration(scores, scores);
    assert.ok(Math.abs(params.slope - 1.0) < 0.001);
    assert.ok(Math.abs(params.intercept) < 0.001);
  });

  it("shifts mean correctly", () => {
    const human = [0.8, 0.85, 0.9];
    const judge = [0.6, 0.65, 0.7]; // systematically 0.2 lower
    const params = fitCalibration(human, judge);
    const calibrated = calibrate(0.65, params);
    assert.ok(
      Math.abs(calibrated - 0.85) < 0.01,
      `Expected ~0.85, got ${calibrated}`,
    );
  });

  it("clamps to [0, 1]", () => {
    const human = [0.9, 0.95, 1.0];
    const judge = [0.1, 0.15, 0.2];
    const params = fitCalibration(human, judge);
    assert.ok(calibrate(0.5, params) <= 1.0);
    assert.ok(calibrate(-0.5, params) >= 0.0);
  });

  it("throws on mismatched arrays", () => {
    assert.throws(() => fitCalibration([1, 2], [1, 2, 3]));
  });
});
