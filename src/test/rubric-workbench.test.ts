import { describe, expect, it } from "vitest";

import {
  calculateWeightedPercentage,
  clearInvalidWorkbenchStorage,
  createBackupJson,
  createDemoData,
  getEvaluationResult,
  createRubricSaveSnapshots,
  hasUnsavedRubricChanges,
  isWorkbenchData,
  normalizeCriteriaWeights,
  parseBackupJson,
  WORKBENCH_STORAGE_KEY,
  writeWorkbenchData,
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

    expect(calculateWeightedPercentage(rubric, { a: 4, b: 2, c: 0 })).toBe(50);
  });

  it("uses the documented 70 percent pass cutoff", () => {
    expect(getEvaluationResult(70)).toEqual({ grade: "C", status: "pass" });
    expect(getEvaluationResult(69.9).status).toBe("needs-revision");
  });

  it("marks rubric edits unsaved until the current version is explicitly saved", () => {
    const rubric = createDemoData().rubrics[0];
    expect(rubric).toBeDefined();
    if (!rubric) return;

    const savedSnapshots = createRubricSaveSnapshots([rubric]);
    expect(hasUnsavedRubricChanges(rubric, savedSnapshots)).toBe(false);
    expect(
      hasUnsavedRubricChanges({ ...rubric, title: "Revised assessment" }, savedSnapshots),
    ).toBe(true);
    expect(hasUnsavedRubricChanges({ ...rubric, id: "new-rubric" }, savedSnapshots)).toBe(true);
  });

  it("round-trips the versioned JSON backup", () => {
    const data = createDemoData();

    expect(parseBackupJson(createBackupJson(data))).toEqual(data);
  });

  it("writes saved rubric and evaluation changes for reload", () => {
    const data = createDemoData();
    const rubric = data.rubrics[0];
    const evaluation = data.evaluations[0];
    expect(rubric).toBeDefined();
    expect(evaluation).toBeDefined();
    if (!rubric || !evaluation) return;

    const updatedData = {
      ...data,
      rubrics: [{ ...rubric, title: "Saved assessment title" }],
      evaluations: [{ ...evaluation, learnerName: "Saved learner name" }],
    };
    const entries = new Map<string, string>();
    const storage = { setItem: (key: string, value: string) => entries.set(key, value) };

    expect(writeWorkbenchData(storage, updatedData)).toBe(true);
    const saved = entries.get(WORKBENCH_STORAGE_KEY);
    expect(saved).toBeDefined();
    const parsed: unknown = JSON.parse(saved ?? "null");
    expect(isWorkbenchData(parsed)).toBe(true);
    if (!isWorkbenchData(parsed)) return;
    expect(parsed.rubrics[0]?.title).toBe("Saved assessment title");
    expect(parsed.evaluations[0]?.learnerName).toBe("Saved learner name");
  });

  it("returns a safe failure when localStorage writes are unavailable", () => {
    const storage = {
      setItem: () => {
        throw new Error("Storage is unavailable");
      },
    };

    expect(writeWorkbenchData(storage, createDemoData())).toBe(false);
  });

  it("clears partial or corrupt saved data while preserving a valid workbench", () => {
    const entries = new Map<string, string>([
      [WORKBENCH_STORAGE_KEY, JSON.stringify({ rubrics: [null] })],
    ]);
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      removeItem: (key: string) => {
        entries.delete(key);
      },
    };

    clearInvalidWorkbenchStorage(storage);
    expect(entries.has(WORKBENCH_STORAGE_KEY)).toBe(false);

    entries.set(WORKBENCH_STORAGE_KEY, JSON.stringify(createDemoData()));
    clearInvalidWorkbenchStorage(storage);
    expect(entries.has(WORKBENCH_STORAGE_KEY)).toBe(true);
  });

  it("does not throw when browser storage is unavailable during recovery", () => {
    const storage = {
      getItem: () => {
        throw new Error("Storage is unavailable");
      },
      removeItem: () => {
        throw new Error("Storage is unavailable");
      },
    };

    expect(() => clearInvalidWorkbenchStorage(storage)).not.toThrow();
  });
});
