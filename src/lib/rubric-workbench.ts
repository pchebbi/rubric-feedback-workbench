export interface Criterion {
  id: string;
  name: string;
  weight: number;
  maxScore: number;
  scoreNotes: string;
}

export interface Rubric {
  id: string;
  title: string;
  criteria: Criterion[];
}

export interface FeedbackDraft {
  strengths: string[];
  improvements: string[];
  nextSteps: string[];
}

export interface Evaluation {
  id: string;
  rubricId: string;
  rubricSnapshot: Rubric;
  learnerName: string;
  submissionTitle: string;
  submissionText: string;
  scores: Record<string, number>;
  scorePercentage: number;
  grade: string;
  status: "pass" | "needs-revision";
  feedback: FeedbackDraft;
  savedAt: string;
}

export interface WorkbenchData {
  rubrics: Rubric[];
  evaluations: Evaluation[];
  activeRubricId: string;
}

export const PASS_THRESHOLD = 70;
export const BACKUP_VERSION = 1;
export const WORKBENCH_STORAGE_KEY = "rubric-workbench-data-v1";

export function writeWorkbenchData(
  storage: Pick<Storage, "setItem">,
  data: WorkbenchData,
): boolean {
  try {
    storage.setItem(WORKBENCH_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function copyRubric(rubric: Rubric): Rubric {
  return {
    ...rubric,
    criteria: rubric.criteria.map((criterion) => ({ ...criterion })),
  };
}

export function createRubricSaveSnapshots(rubrics: Rubric[]): Record<string, string> {
  return Object.fromEntries(rubrics.map((rubric) => [rubric.id, JSON.stringify(rubric)]));
}

export function hasUnsavedRubricChanges(
  rubric: Rubric | undefined,
  savedSnapshots: Record<string, string>,
): boolean {
  return rubric !== undefined && savedSnapshots[rubric.id] !== JSON.stringify(rubric);
}

export function createDemoData(): WorkbenchData {
  const rubric: Rubric = {
    id: "rubric-analytical-writing",
    title: "Analytical Writing · General Evaluation",
    criteria: [
      {
        id: "criterion-argument",
        name: "Central argument",
        weight: 30,
        maxScore: 4,
        scoreNotes:
          "4: Precise and compelling · 3: Clear and relevant · 2: Present but broad · 1: Difficult to identify · 0: Missing",
      },
      {
        id: "criterion-evidence",
        name: "Evidence & reasoning",
        weight: 25,
        maxScore: 4,
        scoreNotes:
          "4: Evidence is integrated and explained · 3: Relevant evidence with sound links · 2: Some evidence, limited reasoning · 1: Little relevant support · 0: Missing",
      },
      {
        id: "criterion-organization",
        name: "Organization",
        weight: 25,
        maxScore: 4,
        scoreNotes:
          "4: Cohesive and purposeful · 3: Logical progression · 2: Uneven but understandable · 1: Difficult to follow · 0: Missing",
      },
      {
        id: "criterion-conventions",
        name: "Clarity & conventions",
        weight: 20,
        maxScore: 4,
        scoreNotes:
          "4: Fluent and precise · 3: Clear with minor errors · 2: Errors sometimes distract · 1: Errors often obscure meaning · 0: Missing",
      },
    ],
  };

  const records = [
    {
      id: "demo-evaluation-maya",
      learnerName: "Maya Chen",
      submissionTitle: "Water access policy · Draft 2",
      submissionText:
        "The opening connects local water access to the wider policy question. Two source quotations would benefit from more explanation.",
      scores: {
        "criterion-argument": 4,
        "criterion-evidence": 3,
        "criterion-organization": 3,
        "criterion-conventions": 4,
      },
      savedAt: "2026-11-28T15:40:00.000Z",
    },
    {
      id: "demo-evaluation-iman",
      learnerName: "Iman Okafor",
      submissionTitle: "Community energy brief",
      submissionText:
        "The sources are well chosen. The main claim and paragraph transitions still need a clearer connection.",
      scores: {
        "criterion-argument": 2,
        "criterion-evidence": 3,
        "criterion-organization": 2,
        "criterion-conventions": 3,
      },
      savedAt: "2026-11-22T10:15:00.000Z",
    },
    {
      id: "demo-evaluation-noah",
      learnerName: "Noah Patel",
      submissionTitle: "Public transport analysis",
      submissionText:
        "The recommendation is supported by a helpful comparison. One section repeats an earlier point.",
      scores: {
        "criterion-argument": 4,
        "criterion-evidence": 4,
        "criterion-organization": 3,
        "criterion-conventions": 3,
      },
      savedAt: "2026-11-15T08:30:00.000Z",
    },
  ];

  const evaluations: Evaluation[] = records.map((record) => {
    const scorePercentage = calculateWeightedPercentage(rubric, record.scores);
    const result = getEvaluationResult(scorePercentage);
    return {
      ...record,
      rubricId: rubric.id,
      rubricSnapshot: copyRubric(rubric),
      scorePercentage,
      ...result,
      feedback: createFeedbackDraft(rubric, record.scores, record.submissionText),
    };
  });

  return {
    rubrics: [rubric],
    evaluations,
    activeRubricId: rubric.id,
  };
}

export function normalizeCriteriaWeights(criteria: Criterion[]): Criterion[] {
  if (criteria.length === 0) return [];

  const weights = criteria.map((criterion) =>
    Number.isFinite(criterion.weight) ? Math.max(0, criterion.weight) : 0,
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = weights.map((weight) =>
    total > 0 ? (weight / total) * 100 : 100 / criteria.length,
  );
  const normalized = shares.map((share) => Math.floor(share));
  const remainder = 100 - normalized.reduce((sum, weight) => sum + weight, 0);
  const priority = shares
    .map((share, index) => ({ index, fraction: share - Math.floor(share) }))
    .sort((left, right) => right.fraction - left.fraction || left.index - right.index);

  for (const [rank, entry] of priority.entries()) {
    if (rank >= remainder) break;
    normalized[entry.index] = (normalized[entry.index] ?? 0) + 1;
  }

  return criteria.map((criterion, index) => ({
    ...criterion,
    weight: normalized[index] ?? 0,
  }));
}

export function calculateWeightedPercentage(
  rubric: Rubric,
  scores: Record<string, number>,
): number {
  const totalWeight = rubric.criteria.reduce(
    (total, criterion) => total + Math.max(0, criterion.weight),
    0,
  );

  if (totalWeight === 0) return 0;

  const weightedScore = rubric.criteria.reduce((total, criterion) => {
    const score = Math.max(0, Math.min(scores[criterion.id] ?? 0, criterion.maxScore));
    const ratio = criterion.maxScore > 0 ? score / criterion.maxScore : 0;
    return total + ratio * Math.max(0, criterion.weight);
  }, 0);

  return Math.round((weightedScore / totalWeight) * 1000) / 10;
}

export function getEvaluationResult(scorePercentage: number): {
  grade: string;
  status: Evaluation["status"];
} {
  const grade =
    scorePercentage >= 90
      ? "A"
      : scorePercentage >= 80
        ? "B"
        : scorePercentage >= PASS_THRESHOLD
          ? "C"
          : scorePercentage >= 60
            ? "D"
            : "F";

  return {
    grade,
    status: scorePercentage >= PASS_THRESHOLD ? "pass" : "needs-revision",
  };
}

function scoreNoteFor(criterion: Criterion, score: number): string | undefined {
  const pattern = /(?:^|[|;·,])\s*(\d+)\s*[:=–-]\s*([^|;·,]+)/g;
  for (const match of criterion.scoreNotes.matchAll(pattern)) {
    if (Number(match[1]) === score) return match[2]?.trim();
  }
  return undefined;
}

function scoreDescriptor(score: number, maxScore: number): string {
  const ratio = maxScore > 0 ? score / maxScore : 0;
  if (ratio >= 0.8) return "Clear and confident understanding.";
  if (ratio >= 0.7) return "A sound response with room to extend the detail.";
  if (ratio >= 0.6) return "Developing understanding; some evidence is present.";
  if (ratio >= 0.4) return "Partial understanding; key evidence is still missing.";
  return "Limited evidence; revisit the core requirements.";
}

export function createFeedbackDraft(
  rubric: Rubric,
  scores: Record<string, number>,
  submissionText: string,
): FeedbackDraft {
  const strengths: string[] = [];
  const improvements: string[] = [];
  const lowerScores: Criterion[] = [];

  for (const criterion of rubric.criteria) {
    const score = Math.max(0, Math.min(scores[criterion.id] ?? 0, criterion.maxScore));
    const note = scoreNoteFor(criterion, score) ?? scoreDescriptor(score, criterion.maxScore);
    const line = `${criterion.name} (${score}/${criterion.maxScore}) — ${note}`;

    if (criterion.maxScore > 0 && score / criterion.maxScore >= PASS_THRESHOLD / 100) {
      strengths.push(line);
    } else {
      improvements.push(line);
      lowerScores.push(criterion);
    }
  }

  if (strengths.length === 0) {
    strengths.push("A clear opportunity to build on the next score level across the rubric.");
  }

  if (improvements.length === 0) {
    const criterion = rubric.criteria.at(-1);
    improvements.push(
      criterion
        ? `No criterion fell below the ${PASS_THRESHOLD}% passing range. For an extra challenge, deepen the detail in ${criterion.name}.`
        : "No criteria have been added to this rubric yet.",
    );
  }

  const nextSteps = lowerScores.slice(0, 3).map((criterion) => {
    const score = scores[criterion.id] ?? 0;
    const nextNote = scoreNoteFor(criterion, Math.min(score + 1, criterion.maxScore));
    return nextNote
      ? `Revisit ${criterion.name} and use the next score-level guide as a checklist: ${nextNote}`
      : `Add one clear example to ${criterion.name}, then compare it with the score-level notes.`;
  });

  const context = submissionText.trim().replace(/\s+/g, " ");
  if (context) {
    const excerpt = context.length > 200 ? `${context.slice(0, 197).trimEnd()}…` : context;
    nextSteps.push(`Use the submission notes as evidence in the discussion: “${excerpt}”`);
  }

  if (nextSteps.length === 0) {
    nextSteps.push(
      "Keep the score-level notes beside the next draft and check each criterion before submitting.",
    );
  }

  return { strengths, improvements, nextSteps };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isCriterion(value: unknown): value is Criterion {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "string" &&
    typeof value["name"] === "string" &&
    typeof value["weight"] === "number" &&
    Number.isFinite(value["weight"]) &&
    value["weight"] >= 0 &&
    typeof value["maxScore"] === "number" &&
    Number.isFinite(value["maxScore"]) &&
    value["maxScore"] > 0 &&
    typeof value["scoreNotes"] === "string"
  );
}

function isRubric(value: unknown): value is Rubric {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "string" &&
    typeof value["title"] === "string" &&
    Array.isArray(value["criteria"]) &&
    value["criteria"].every(isCriterion)
  );
}

function isEvaluation(value: unknown): value is Evaluation {
  if (!isRecord(value)) return false;
  const feedback = value["feedback"];
  const scores = value["scores"];
  return (
    typeof value["id"] === "string" &&
    typeof value["rubricId"] === "string" &&
    isRubric(value["rubricSnapshot"]) &&
    typeof value["learnerName"] === "string" &&
    typeof value["submissionTitle"] === "string" &&
    typeof value["submissionText"] === "string" &&
    isRecord(scores) &&
    Object.values(scores).every((score) => typeof score === "number" && Number.isFinite(score)) &&
    typeof value["scorePercentage"] === "number" &&
    Number.isFinite(value["scorePercentage"]) &&
    typeof value["grade"] === "string" &&
    (value["status"] === "pass" || value["status"] === "needs-revision") &&
    isRecord(feedback) &&
    isStringArray(feedback["strengths"]) &&
    isStringArray(feedback["improvements"]) &&
    isStringArray(feedback["nextSteps"]) &&
    typeof value["savedAt"] === "string"
  );
}

export function isWorkbenchData(value: unknown): value is WorkbenchData {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value["rubrics"]) &&
    value["rubrics"].every(isRubric) &&
    Array.isArray(value["evaluations"]) &&
    value["evaluations"].every(isEvaluation) &&
    typeof value["activeRubricId"] === "string"
  );
}

export function clearInvalidWorkbenchStorage(
  storage: Pick<Storage, "getItem" | "removeItem">,
): void {
  let hasValidData = false;
  try {
    const saved = storage.getItem(WORKBENCH_STORAGE_KEY);
    if (saved === null) return;
    hasValidData = isWorkbenchData(JSON.parse(saved));
  } catch {
    hasValidData = false;
  }

  if (!hasValidData) {
    try {
      storage.removeItem(WORKBENCH_STORAGE_KEY);
    } catch {
      // Storage may be disabled or unavailable; recovery still continues in memory.
    }
  }
}

export function parseBackupJson(text: string): WorkbenchData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON.");
  }

  if (
    !isRecord(parsed) ||
    parsed["version"] !== BACKUP_VERSION ||
    !isWorkbenchData(parsed["data"])
  ) {
    throw new Error("This is not a supported Rubric Workbench backup.");
  }

  return parsed["data"];
}

export function createBackupJson(data: WorkbenchData): string {
  return JSON.stringify({ version: BACKUP_VERSION, data }, null, 2);
}

export function createCsvExport(evaluations: Evaluation[]): string {
  const columns = [
    "Learner",
    "Submission",
    "Rubric",
    "Score (%)",
    "Grade",
    "Status",
    "Saved at",
    "Strengths",
    "Areas for improvement",
    "Next steps",
  ];
  const escapeCell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const rows = evaluations.map((evaluation) => [
    evaluation.learnerName,
    evaluation.submissionTitle,
    evaluation.rubricSnapshot.title,
    evaluation.scorePercentage.toFixed(1),
    evaluation.grade,
    evaluation.status,
    evaluation.savedAt,
    evaluation.feedback.strengths.join(" | "),
    evaluation.feedback.improvements.join(" | "),
    evaluation.feedback.nextSteps.join(" | "),
  ]);

  return [columns, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n");
}
