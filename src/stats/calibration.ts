/**
 * Judge calibration: linear transform to align LLM judge scores
 * with human reference scores.
 *
 * Calibrate once against a held-out set of human-graded tasks,
 * then apply the transform to all future judge outputs.
 */

export interface CalibrationParams {
  slope: number;
  intercept: number;
  /** Human-graded reference mean */
  human_mean: number;
  /** Human-graded reference std */
  human_std: number;
  /** Judge raw mean (before calibration) */
  judge_mean: number;
  /** Judge raw std (before calibration) */
  judge_std: number;
  /** Number of calibration samples */
  n_samples: number;
}

/**
 * Fit calibration parameters from paired human and judge scores.
 * Uses a simple linear scaling: calibrated = (raw - judge_mean) / judge_std * human_std + human_mean
 */
export function fitCalibration(
  humanScores: number[],
  judgeScores: number[],
): CalibrationParams {
  if (humanScores.length !== judgeScores.length) {
    throw new Error("Score arrays must have equal length");
  }

  const n = humanScores.length;
  const humanMean = mean(humanScores);
  const humanStd = std(humanScores, humanMean);
  const judgeMean = mean(judgeScores);
  const judgeStd = std(judgeScores, judgeMean);

  const slope = judgeStd > 0 ? humanStd / judgeStd : 1;
  const intercept = humanMean - slope * judgeMean;

  return {
    slope,
    intercept,
    human_mean: humanMean,
    human_std: humanStd,
    judge_mean: judgeMean,
    judge_std: judgeStd,
    n_samples: n,
  };
}

/**
 * Apply calibration to a raw judge score.
 * Clamps result to [0, 1].
 */
export function calibrate(
  rawScore: number,
  params: CalibrationParams,
): number {
  const calibrated = params.slope * rawScore + params.intercept;
  return Math.max(0, Math.min(1, calibrated));
}

function mean(values: number[]): number {
  return values.reduce((s, v) => s + v, 0) / (values.length || 1);
}

function std(values: number[], mu: number): number {
  if (values.length < 2) return 0;
  const variance =
    values.reduce((s, v) => s + (v - mu) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}
