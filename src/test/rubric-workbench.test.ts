import { describe, expect, it } from "vitest";

import {
  calculateWeightedPercentage,
  createBackupJson,
  createDemoData,
  getEvaluationResult,
  normalizeCriteriaWeights,
  parseBackupJson,
  type Criterion,
} from "@/lib/rubric-workbench";

const criteria: Criterion[] = [
  { id: "a", name: "Argument", weight: 20, maxScore: 4, scoreNotes: "" },
  { id: "b", name: "Evidence", weight: 20, maxScore: 4, scoreNotes: "" },
  { id: "c", name: "Clarity", weight: 20, maxScore: 4, scoreNotes: "" },
];

describe("rubric workbench scoring and data", () => {
  it("normalizes rubric weights to exactly 100 percent", () => {
    const normalized = normalizeCriteriaWeights(criteria);

    expect(normalized.map((criterion) => criterion.weight)).toEqual([34, 33, 33]);
    expect(normalized.reduce((total, criterion) => total + criterion.weight, 0)).toBe(100);
  });

  it("calculates a weighted percentage from criterion scores", () => {
    const rubric = { id: "r", title: "Essay", criteria };

    expect(
      calculateWeightedPercentage(rubric, { a: 4, b: 2, c: 0 }),
    ).toBe(50);
  });

  it("uses the documented 70 percent pass cutoff", () => {
    expect(getEvaluationResult(70)).toEqual({ grade: "C", status: "pass" });
    expect(getEvaluationResult(69.9).status).toBe("needs-revision");
  });

  it("round-trips the versioned JSON backup", () => {
    const data = createDemoData();

    expect(parseBackupJson(createBackupJson(data))).toEqual(data);
  });
});