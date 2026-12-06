import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  BarChart3,
  BookOpen,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  FileJson,
  FileText,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
  Users,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  calculateWeightedPercentage,
  createBackupJson,
  createCsvExport,
  createDemoData,
  createFeedbackDraft,
  createRubricSaveSnapshots,
  clearInvalidWorkbenchStorage,
  getEvaluationResult,
  hasUnsavedRubricChanges,
  isWorkbenchData,
  normalizeCriteriaWeights,
  parseBackupJson,
  PASS_THRESHOLD,
  WORKBENCH_STORAGE_KEY,
  writeWorkbenchData,
  type Criterion,
  type Evaluation,
  type FeedbackDraft,
  type Rubric,
  type WorkbenchData,
} from "@/lib/rubric-workbench";

type ViewKey = "builder" | "evaluate" | "submissions";
type StatusFilter = "all" | "pass" | "needs-revision";
type SortOrder = "newest" | "oldest" | "highest" | "lowest";

const NAV_ITEMS: { id: ViewKey; label: string; icon: typeof BookOpen; number: string }[] = [
  { id: "builder", label: "Rubric Builder", icon: BookOpen, number: "01" },
  { id: "evaluate", label: "Evaluate Submission", icon: ClipboardCheck, number: "02" },
  { id: "submissions", label: "Submissions & Export", icon: BarChart3, number: "03" },
];

function makeScoreMap(rubric: Rubric | undefined, previous: Record<string, number> = {}) {
  return Object.fromEntries(
    (rubric?.criteria ?? []).map((criterion) => [criterion.id, previous[criterion.id] ?? 0]),
  ) as Record<string, number>;
}

function formatPercent(value: number) {
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date);
}

function downloadText(filename: string, text: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function persistWorkbenchData(data: WorkbenchData) {
  try {
    return writeWorkbenchData(window.localStorage, data);
  } catch {
    // Accessing localStorage itself can throw in restricted browser contexts.
    return false;
  }
}

function feedbackAsText(draft: FeedbackDraft) {
  const list = (items: string[]) => items.map((item) => `• ${item}`).join("\n");
  return [
    "STRENGTHS",
    list(draft.strengths),
    "",
    "AREAS FOR IMPROVEMENT",
    list(draft.improvements),
    "",
    "NEXT STEPS",
    list(draft.nextSteps),
  ].join("\n");
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Rubric Workbench — Standardized Assessment" },
      {
        name: "description",
        content:
          "Build weighted rubrics, assess submissions consistently, draft structured feedback, and export saved evaluations.",
      },
      { property: "og:title", content: "Rubric Workbench — Standardized Assessment" },
      {
        property: "og:description",
        content:
          "A focused workspace for weighted scoring, structured assessment, and clear feedback drafts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const [data, setData] = useState<WorkbenchData>(() => createDemoData());
  const [savedRubricSnapshots, setSavedRubricSnapshots] = useState<Record<string, string>>(() =>
    createRubricSaveSnapshots(createDemoData().rubrics),
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [activeView, setActiveView] = useState<ViewKey>("builder");
  const [scores, setScores] = useState<Record<string, number>>(() =>
    makeScoreMap(createDemoData().rubrics[0]),
  );
  const [learnerName, setLearnerName] = useState("");
  const [submissionTitle, setSubmissionTitle] = useState("");
  const [submissionText, setSubmissionText] = useState("");
  const [formErrors, setFormErrors] = useState<{ learnerName?: string; submissionTitle?: string }>(
    {},
  );
  const [draft, setDraft] = useState<FeedbackDraft | null>(null);
  const [editingEvaluationId, setEditingEvaluationId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [minimumScore, setMinimumScore] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [inspectedEvaluationId, setInspectedEvaluationId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const activeRubric =
    data.rubrics.find((rubric) => rubric.id === data.activeRubricId) ?? data.rubrics[0];
  const activeRubricIsUnsaved = hasUnsavedRubricChanges(activeRubric, savedRubricSnapshots);
  const totalWeight =
    activeRubric?.criteria.reduce((sum, criterion) => sum + criterion.weight, 0) ?? 0;
  const weightsAreValid = activeRubric !== undefined && Math.abs(totalWeight - 100) < 0.001;
  const currentPercentage = activeRubric ? calculateWeightedPercentage(activeRubric, scores) : 0;
  const currentResult = getEvaluationResult(currentPercentage);
  const inspectedEvaluation = data.evaluations.find(
    (evaluation) => evaluation.id === inspectedEvaluationId,
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(WORKBENCH_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (isWorkbenchData(parsed)) {
          setData(parsed);
          setSavedRubricSnapshots(createRubricSaveSnapshots(parsed.rubrics));
          const restoredRubric =
            parsed.rubrics.find((rubric) => rubric.id === parsed.activeRubricId) ??
            parsed.rubrics[0];
          setScores(makeScoreMap(restoredRubric));
        } else clearInvalidWorkbenchStorage(window.localStorage);
      }
    } catch {
      setStorageError(true);
    }
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    setStorageError(!persistWorkbenchData(data));
  }, [data, isHydrated]);

  const filteredEvaluations = useMemo(() => {
    const query = search.trim().toLowerCase();
    const minimum = minimumScore === "" ? undefined : Number(minimumScore);
    const filtered = data.evaluations.filter((evaluation) => {
      const matchesQuery =
        !query ||
        [
          evaluation.learnerName,
          evaluation.submissionTitle,
          evaluation.rubricSnapshot.title,
          evaluation.submissionText,
        ].some((value) => value.toLowerCase().includes(query));
      const matchesStatus = statusFilter === "all" || evaluation.status === statusFilter;
      const matchesScore = minimum === undefined || evaluation.scorePercentage >= minimum;
      return matchesQuery && matchesStatus && matchesScore;
    });

    return filtered.sort((left, right) => {
      if (sortOrder === "highest") return right.scorePercentage - left.scorePercentage;
      if (sortOrder === "lowest") return left.scorePercentage - right.scorePercentage;
      const dateDifference = new Date(left.savedAt).getTime() - new Date(right.savedAt).getTime();
      return sortOrder === "oldest" ? dateDifference : -dateDifference;
    });
  }, [data.evaluations, minimumScore, search, sortOrder, statusFilter]);

  function saveActiveRubric() {
    if (!activeRubric) return;
    if (!persistWorkbenchData(data)) {
      setStorageError(true);
      toast.error("Rubric could not be saved in this browser.");
      return;
    }

    setSavedRubricSnapshots((current) => ({
      ...current,
      [activeRubric.id]: JSON.stringify(activeRubric),
    }));
    setStorageError(false);
    toast.success(`Rubric “${activeRubric.title.trim() || "Untitled rubric"}” saved.`);
  }

  function updateActiveRubric(update: (rubric: Rubric) => Rubric) {
    if (!activeRubric) return;
    setData((current) => ({
      ...current,
      rubrics: current.rubrics.map((rubric) =>
        rubric.id === activeRubric.id ? update(rubric) : rubric,
      ),
    }));
  }

  function selectRubric(rubricId: string) {
    const nextRubric = data.rubrics.find((rubric) => rubric.id === rubricId);
    setData((current) => ({ ...current, activeRubricId: rubricId }));
    setScores(makeScoreMap(nextRubric));
    setDraft(null);
    setEditingEvaluationId(null);
  }

  function addRubric() {
    const rubric: Rubric = {
      id: crypto.randomUUID(),
      title: "Untitled rubric",
      criteria: [],
    };
    setData((current) => ({
      ...current,
      rubrics: [...current.rubrics, rubric],
      activeRubricId: rubric.id,
    }));
    setScores({});
    setDraft(null);
    setEditingEvaluationId(null);
  }

  function loadSampleRubric() {
    const sample = createDemoData().rubrics[0];
    if (!sample) return;
    const existing = data.rubrics.find((rubric) => rubric.id === sample.id);
    const rubric = existing ?? sample;
    if (!existing) setData((current) => ({ ...current, rubrics: [...current.rubrics, sample] }));
    setData((current) => ({ ...current, activeRubricId: rubric.id }));
    setScores(makeScoreMap(rubric));
    setDraft(null);
    setStatusMessage("Sample rubric loaded.");
  }

  function addCriterion() {
    if (!activeRubric) return;
    const criterion: Criterion = {
      id: crypto.randomUUID(),
      name: `Criterion ${activeRubric.criteria.length + 1}`,
      weight: 0,
      maxScore: 4,
      scoreNotes:
        "4: Exceeds expectations · 3: Meets expectations · 2: Developing · 1: Beginning · 0: Missing",
    };
    updateActiveRubric((rubric) => ({ ...rubric, criteria: [...rubric.criteria, criterion] }));
    setScores((current) => ({ ...current, [criterion.id]: 0 }));
  }

  function updateCriterion(id: string, update: Partial<Criterion>) {
    updateActiveRubric((rubric) => ({
      ...rubric,
      criteria: rubric.criteria.map((criterion) =>
        criterion.id === id ? { ...criterion, ...update } : criterion,
      ),
    }));
    setDraft(null);
  }

  function removeCriterion(id: string) {
    updateActiveRubric((rubric) => ({
      ...rubric,
      criteria: rubric.criteria.filter((criterion) => criterion.id !== id),
    }));
    setScores((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setDraft(null);
  }

  function normalizeWeights() {
    updateActiveRubric((rubric) => ({
      ...rubric,
      criteria: normalizeCriteriaWeights(rubric.criteria),
    }));
    setStatusMessage("Criterion weights now total 100%.");
  }

  function updateScore(criterion: Criterion, value: number) {
    const bounded = Math.max(0, Math.min(criterion.maxScore, value));
    setScores((current) => ({ ...current, [criterion.id]: bounded }));
    setDraft(null);
  }

  function generateFeedback() {
    if (!activeRubric) return;
    setDraft(createFeedbackDraft(activeRubric, scores, submissionText));
    setCopyMessage("");
  }

  async function copyFeedback() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(feedbackAsText(draft));
      setCopyMessage("Feedback copied.");
    } catch {
      setCopyMessage("Clipboard access is unavailable in this browser.");
    }
  }

  function saveEvaluation() {
    if (!activeRubric) return;
    const nextErrors: { learnerName?: string; submissionTitle?: string } = {};
    if (!learnerName.trim()) nextErrors.learnerName = "Enter a learner or candidate name.";
    if (!submissionTitle.trim()) nextErrors.submissionTitle = "Enter a submission title or ID.";
    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      return;
    }
    if (activeRubric.criteria.length === 0) {
      setStatusMessage("Add at least one criterion before saving an evaluation.");
      return;
    }

    const percentage = calculateWeightedPercentage(activeRubric, scores);
    const result = getEvaluationResult(percentage);
    const feedback = draft ?? createFeedbackDraft(activeRubric, scores, submissionText);
    const evaluation: Evaluation = {
      id: editingEvaluationId ?? crypto.randomUUID(),
      rubricId: activeRubric.id,
      rubricSnapshot: {
        ...activeRubric,
        criteria: activeRubric.criteria.map((criterion) => ({ ...criterion })),
      },
      learnerName: learnerName.trim(),
      submissionTitle: submissionTitle.trim(),
      submissionText: submissionText.trim(),
      scores: { ...scores },
      scorePercentage: percentage,
      ...result,
      feedback,
      savedAt: new Date().toISOString(),
    };

    const nextData: WorkbenchData = {
      ...data,
      evaluations: editingEvaluationId
        ? data.evaluations.map((item) => (item.id === editingEvaluationId ? evaluation : item))
        : [evaluation, ...data.evaluations],
    };
    const persisted = persistWorkbenchData(nextData);
    setData(nextData);
    setStorageError(!persisted);
    setDraft(feedback);
    setEditingEvaluationId(evaluation.id);
    setFormErrors({});
    setStatusMessage(
      persisted
        ? editingEvaluationId
          ? "Evaluation changes saved."
          : "Evaluation saved."
        : "Evaluation saved for this session, but browser storage is unavailable.",
    );
  }

  function reloadEvaluation(evaluation: Evaluation) {
    const currentRubric = data.rubrics.find((rubric) => rubric.id === evaluation.rubricId);
    const sameVersion =
      currentRubric && JSON.stringify(currentRubric) === JSON.stringify(evaluation.rubricSnapshot);
    let rubric = currentRubric;
    let nextRubrics = data.rubrics;

    if (!sameVersion) {
      const savedCopyId = `${evaluation.rubricId}-saved-${evaluation.id}`;
      const existingCopy = data.rubrics.find((item) => item.id === savedCopyId);
      rubric =
        existingCopy ??
        (currentRubric
          ? {
              ...evaluation.rubricSnapshot,
              id: savedCopyId,
              title: `${evaluation.rubricSnapshot.title} · saved version`,
            }
          : evaluation.rubricSnapshot);
      if (!existingCopy) nextRubrics = [...data.rubrics, rubric];
    }

    setData((current) => ({
      ...current,
      rubrics: nextRubrics,
      activeRubricId: rubric?.id ?? evaluation.rubricId,
    }));
    setScores(makeScoreMap(rubric, evaluation.scores));
    setLearnerName(evaluation.learnerName);
    setSubmissionTitle(evaluation.submissionTitle);
    setSubmissionText(evaluation.submissionText);
    setDraft(evaluation.feedback);
    setEditingEvaluationId(evaluation.id);
    setFormErrors({});
    setActiveView("evaluate");
    setStatusMessage("Saved evaluation loaded for editing.");
  }

  function deleteEvaluation(evaluation: Evaluation) {
    const confirmed = window.confirm(
      `Delete the saved evaluation for ${evaluation.learnerName} — ${evaluation.submissionTitle}? This cannot be undone.`,
    );
    if (!confirmed) return;
    setData((current) => ({
      ...current,
      evaluations: current.evaluations.filter((item) => item.id !== evaluation.id),
    }));
    if (editingEvaluationId === evaluation.id) setEditingEvaluationId(null);
    setInspectedEvaluationId((current) => (current === evaluation.id ? null : current));
    setStatusMessage("Evaluation deleted.");
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const imported = parseBackupJson(await file.text());
      if (
        !window.confirm(
          "Replace the rubrics and evaluations saved in this browser with this backup?",
        )
      ) {
        return;
      }
      setData(imported);
      setSavedRubricSnapshots(createRubricSaveSnapshots(imported.rubrics));
      setScores(
        makeScoreMap(imported.rubrics.find((rubric) => rubric.id === imported.activeRubricId)),
      );
      setDraft(null);
      setEditingEvaluationId(null);
      setStatusMessage("Backup imported.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Unable to import this backup.");
    } finally {
      input.value = "";
    }
  }

  function resetDemoData() {
    const confirmed = window.confirm(
      "Restore the sample rubric and saved submissions? Your current browser data will be replaced.",
    );
    if (!confirmed) return;
    const demo = createDemoData();
    setData(demo);
    setSavedRubricSnapshots(createRubricSaveSnapshots(demo.rubrics));
    setScores(makeScoreMap(demo.rubrics[0]));
    setLearnerName("");
    setSubmissionTitle("");
    setSubmissionText("");
    setDraft(null);
    setEditingEvaluationId(null);
    setInspectedEvaluationId(null);
    setActiveView("builder");
    setStatusMessage("Demo data restored.");
  }

  function exportFilteredCsv() {
    downloadText(
      "rubric-evaluations.csv",
      createCsvExport(filteredEvaluations),
      "text/csv;charset=utf-8",
    );
  }

  function exportFilteredJson() {
    downloadText(
      "rubric-evaluations.json",
      JSON.stringify(filteredEvaluations, null, 2),
      "application/json;charset=utf-8",
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="app-topbar">
        <div className="app-topbar-inner">
          <a className="app-brand" href="/" aria-label="Rubric Workbench home">
            <span className="app-brand-mark" aria-hidden="true">
              <ClipboardCheck />
            </span>
            <span className="app-brand-name">
              Rubric <span>Workbench</span>
            </span>
          </a>
          <div className="app-header-actions">
            <span
              className={`save-indicator ${storageError ? "save-indicator-error" : ""}`}
              aria-live="polite"
            >
              <span className="save-indicator-dot" aria-hidden="true" />
              {storageError ? "Local save unavailable" : "Saved in this browser"}
            </span>
            <span className="header-action-divider" aria-hidden="true" />
            <input
              ref={backupInputRef}
              className="sr-only"
              type="file"
              accept=".json,application/json"
              aria-label="Choose a Rubric Workbench JSON backup"
              onChange={importBackup}
            />
            <Button
              variant="ghost"
              size="sm"
              className="header-tool-button"
              onClick={() =>
                downloadText(
                  "rubric-workbench-backup.json",
                  createBackupJson(data),
                  "application/json;charset=utf-8",
                )
              }
              title="Export a complete JSON backup"
            >
              <Download aria-hidden="true" />
              <span>Backup</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="header-tool-button"
              onClick={() => backupInputRef.current?.click()}
              title="Import a JSON backup"
            >
              <Upload aria-hidden="true" />
              <span>Import</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="header-tool-button reset-button"
              onClick={resetDemoData}
              title="Restore the sample rubric and submissions"
            >
              <RotateCcw aria-hidden="true" />
              <span>Reset demo</span>
            </Button>
          </div>
        </div>
      </header>

      <nav className="workspace-nav" aria-label="Assessment workspace">
        <div className="workspace-nav-inner" role="tablist" aria-label="Workspace views">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const selected = activeView === item.id;
            return (
              <Button
                key={item.id}
                id={`tab-${item.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`panel-${item.id}`}
                data-active={selected}
                variant="ghost"
                className="nav-tab"
                onClick={() => setActiveView(item.id)}
              >
                <span className="nav-tab-number">{item.number}</span>
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </Button>
            );
          })}
        </div>
      </nav>

      <main className="workspace-main">
        <p className="sr-only" role="status" aria-live="polite">
          {statusMessage}
        </p>

        {activeView === "builder" && (
          <section id="panel-builder" role="tabpanel" aria-labelledby="tab-builder" tabIndex={0}>
            <div className="page-heading">
              <div>
                <p className="eyebrow">
                  ASSESSMENT DESIGN <span> / </span> RUBRIC
                </p>
                <h1>Build a rubric</h1>
                <p className="page-subtitle">
                  Set the criteria, weighting, and score-level guidance.
                </p>
              </div>
              <div className="page-heading-actions">
                <Button variant="outline" onClick={loadSampleRubric}>
                  <BookOpen aria-hidden="true" /> Load Sample Rubric
                </Button>
                <Button onClick={addRubric}>
                  <Plus aria-hidden="true" /> New rubric
                </Button>
                <Button onClick={saveActiveRubric} disabled={!activeRubric}>
                  <Save aria-hidden="true" /> Save Rubric
                </Button>
              </div>
            </div>

            <div className="rubric-switcher-row">
              <div className="field-group rubric-selector-group">
                <label className="field-label" htmlFor="active-rubric">
                  Active rubric
                </label>
                <select
                  id="active-rubric"
                  className="field-select rubric-selector"
                  value={activeRubric?.id ?? ""}
                  onChange={(event) => selectRubric(event.currentTarget.value)}
                  disabled={data.rubrics.length === 0}
                >
                  {data.rubrics.map((rubric) => (
                    <option key={rubric.id} value={rubric.id}>
                      {rubric.title || "Untitled rubric"}
                    </option>
                  ))}
                </select>
              </div>
              <div
                className={`weight-summary ${weightsAreValid ? "weight-summary-valid" : "weight-summary-warning"}`}
              >
                <div className="weight-summary-copy">
                  <span className="weight-summary-label">TOTAL WEIGHT</span>
                  <strong>{formatPercent(totalWeight)}</strong>
                  <span className="weight-summary-status">
                    {weightsAreValid
                      ? "Balanced"
                      : `${formatPercent(Math.abs(100 - totalWeight))} ${totalWeight < 100 ? "remaining" : "over"}`}
                  </span>
                </div>
                <progress
                  className="weight-progress"
                  value={Math.min(totalWeight, 100)}
                  max={100}
                  aria-label={`Rubric weight total ${formatPercent(totalWeight)}`}
                />
              </div>
            </div>

            <div className="rubric-title-row">
              <div className="field-group rubric-title-field">
                <label className="field-label" htmlFor="rubric-title">
                  Assessment title
                </label>
                <Input
                  id="rubric-title"
                  value={activeRubric?.title ?? ""}
                  placeholder="Name this assessment"
                  maxLength={100}
                  disabled={!activeRubric}
                  onChange={(event) => {
                    const title = event.currentTarget.value;
                    updateActiveRubric((rubric) => ({
                      ...rubric,
                      title,
                    }));
                  }}
                />
              </div>
              <div className="rubric-title-meta">
                <span
                  className={`rubric-save-status ${activeRubricIsUnsaved ? "rubric-save-status-dirty" : "rubric-save-status-saved"}`}
                  aria-live="polite"
                >
                  {activeRubricIsUnsaved ? (
                    <Save aria-hidden="true" />
                  ) : (
                    <Check aria-hidden="true" />
                  )}
                  {activeRubricIsUnsaved ? "Unsaved changes" : "Saved"}
                </span>
                <div className="rubric-criterion-count">
                  <span className="eyebrow">CRITERIA</span>
                  <strong>{activeRubric?.criteria.length ?? 0}</strong>
                </div>
              </div>
            </div>

            {activeRubric && activeRubric.criteria.length > 0 ? (
              <div className="criterion-list" aria-label="Rubric criteria">
                <div className="criterion-list-heading" aria-hidden="true">
                  <span>CRITERION</span>
                  <span>WEIGHT</span>
                  <span>MAX SCORE</span>
                  <span>SCORE-LEVEL NOTES</span>
                  <span />
                </div>
                {activeRubric.criteria.map((criterion, index) => (
                  <div className="criterion-editor" key={criterion.id}>
                    <div className="criterion-index" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor={`criterion-name-${criterion.id}`}>
                        Criterion name
                      </label>
                      <Input
                        id={`criterion-name-${criterion.id}`}
                        value={criterion.name}
                        maxLength={80}
                        aria-label={`Criterion ${index + 1} name`}
                        onChange={(event) => {
                          const name = event.currentTarget.value;
                          updateCriterion(criterion.id, { name });
                        }}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor={`criterion-weight-${criterion.id}`}>
                        Weight %
                      </label>
                      <Input
                        id={`criterion-weight-${criterion.id}`}
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={criterion.weight}
                        onChange={(event) => {
                          const value = event.currentTarget.value;
                          updateCriterion(criterion.id, { weight: Math.max(0, Number(value) || 0) });
                        }}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor={`criterion-max-${criterion.id}`}>
                        Max score
                      </label>
                      <Input
                        id={`criterion-max-${criterion.id}`}
                        type="number"
                        min="1"
                        max="20"
                        step="1"
                        value={criterion.maxScore}
                        onChange={(event) => {
                          const value = event.currentTarget.value;
                          updateCriterion(criterion.id, {
                            maxScore: Math.max(1, Math.min(20, Math.round(Number(value) || 1))),
                          });
                        }}
                      />
                    </div>
                    <div className="field-group criterion-notes-field">
                      <label className="field-label" htmlFor={`criterion-notes-${criterion.id}`}>
                        Score-level notes
                      </label>
                      <Textarea
                        id={`criterion-notes-${criterion.id}`}
                        value={criterion.scoreNotes}
                        rows={2}
                        maxLength={360}
                        placeholder="4: Exceeds · 3: Meets · 2: Developing · 1: Beginning · 0: Missing"
                        onChange={(event) => {
                          const scoreNotes = event.currentTarget.value;
                          updateCriterion(criterion.id, { scoreNotes });
                        }}
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="remove-criterion-button"
                      aria-label={`Remove ${criterion.name || `criterion ${index + 1}`}`}
                      title="Remove criterion"
                      onClick={() => removeCriterion(criterion.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state criterion-empty-state">
                <span className="empty-state-icon">
                  <BookOpen aria-hidden="true" />
                </span>
                <h2>No criteria yet</h2>
                <p>Add the first criterion to start shaping this rubric.</p>
              </div>
            )}

            {activeRubric && !weightsAreValid && (
              <p className="weight-warning-note" role="alert">
                <TriangleAlert aria-hidden="true" />
                Rubric weights must total 100%. Normalize them or edit the percentages before
                scoring.
              </p>
            )}

            <div className="builder-footer">
              <Button variant="outline" onClick={addCriterion} disabled={!activeRubric}>
                <Plus aria-hidden="true" /> Add criterion
              </Button>
              <Button
                variant="secondary"
                onClick={normalizeWeights}
                disabled={!activeRubric || activeRubric.criteria.length === 0 || weightsAreValid}
              >
                <Check aria-hidden="true" /> Normalize to 100%
              </Button>
              <Button
                className="rubric-save-action"
                variant="outline"
                onClick={saveActiveRubric}
                disabled={!activeRubric}
              >
                <Save aria-hidden="true" /> Save Rubric
              </Button>
            </div>
          </section>
        )}

        {activeView === "evaluate" && (
          <section id="panel-evaluate" role="tabpanel" aria-labelledby="tab-evaluate" tabIndex={0}>
            <div className="page-heading">
              <div>
                <p className="eyebrow">
                  ASSESSMENT WORKSPACE <span> / </span> SCORING
                </p>
                <h1>Evaluate a submission</h1>
                <p className="page-subtitle">Score each criterion, then shape the feedback.</p>
              </div>
              <div className="field-group evaluation-rubric-select">
                <label className="field-label" htmlFor="evaluation-rubric">
                  Active rubric
                </label>
                <select
                  id="evaluation-rubric"
                  className="field-select"
                  value={activeRubric?.id ?? ""}
                  onChange={(event) => selectRubric(event.currentTarget.value)}
                  disabled={data.rubrics.length === 0}
                >
                  {data.rubrics.map((rubric) => (
                    <option key={rubric.id} value={rubric.id}>
                      {rubric.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!activeRubric ? (
              <div className="empty-state">
                <span className="empty-state-icon">
                  <ClipboardCheck aria-hidden="true" />
                </span>
                <h2>No active rubric</h2>
                <p>Create a rubric or load the sample to begin an evaluation.</p>
                <Button
                  onClick={() => {
                    setActiveView("builder");
                    loadSampleRubric();
                  }}
                >
                  <BookOpen aria-hidden="true" /> Load Sample Rubric
                </Button>
              </div>
            ) : (
              <div className="evaluation-layout">
                <div className="evaluation-form-column">
                  <div className="evaluation-metadata">
                    <div className="field-group">
                      <label className="field-label" htmlFor="learner-name">
                        Learner / candidate
                      </label>
                      <Input
                        id="learner-name"
                        autoComplete="name"
                        value={learnerName}
                        aria-invalid={Boolean(formErrors.learnerName)}
                        aria-describedby={formErrors.learnerName ? "learner-name-error" : undefined}
                        placeholder="Name"
                        maxLength={100}
                        onChange={(event) => {
                          const value = event.currentTarget.value;
                          setLearnerName(value);
                          setFormErrors({});
                          setDraft(null);
                        }}
                      />
                      {formErrors.learnerName && (
                        <span className="field-error" id="learner-name-error">
                          {formErrors.learnerName}
                        </span>
                      )}
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="submission-title">
                        Submission title / ID
                      </label>
                      <Input
                        id="submission-title"
                        value={submissionTitle}
                        aria-invalid={Boolean(formErrors.submissionTitle)}
                        aria-describedby={
                          formErrors.submissionTitle ? "submission-title-error" : undefined
                        }
                        placeholder="Title or reference ID"
                        maxLength={120}
                        onChange={(event) => {
                          const value = event.currentTarget.value;
                          setSubmissionTitle(value);
                          setFormErrors({});
                          setDraft(null);
                        }}
                      />
                      {formErrors.submissionTitle && (
                        <span className="field-error" id="submission-title-error">
                          {formErrors.submissionTitle}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="field-group submission-notes-group">
                    <label className="field-label" htmlFor="submission-notes">
                      Submission notes / text
                    </label>
                    <Textarea
                      id="submission-notes"
                      value={submissionText}
                      rows={4}
                      placeholder="Paste or type notes and submission excerpts"
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        setSubmissionText(value);
                        setDraft(null);
                      }}
                    />
                  </div>

                  <div className="score-section-heading">
                    <div>
                      <p className="eyebrow">CRITERION SCORES</p>
                      <h2>{activeRubric.title || "Untitled rubric"}</h2>
                    </div>
                    <span className="score-section-count">
                      {activeRubric.criteria.length} criteria
                    </span>
                  </div>

                  {!weightsAreValid && activeRubric.criteria.length > 0 && (
                    <p className="score-weight-note">
                      <TriangleAlert aria-hidden="true" /> Weights total{" "}
                      {formatPercent(totalWeight)}; the score is normalized against the active
                      total.
                    </p>
                  )}

                  {activeRubric.criteria.length > 0 ? (
                    <div className="score-criteria-list">
                      {activeRubric.criteria.map((criterion, index) => {
                        const selectedScore = scores[criterion.id] ?? 0;
                        const scoreOptions = Array.from(
                          { length: Math.floor(criterion.maxScore) + 1 },
                          (_, score) => score,
                        );
                        return (
                          <article className="score-criterion" key={criterion.id}>
                            <div className="score-criterion-main">
                              <span className="criterion-index" aria-hidden="true">
                                {String(index + 1).padStart(2, "0")}
                              </span>
                              <div>
                                <h3>{criterion.name || `Criterion ${index + 1}`}</h3>
                                <p>
                                  {criterion.weight}% weight <span aria-hidden="true">·</span> max{" "}
                                  {criterion.maxScore}
                                </p>
                                {criterion.scoreNotes && (
                                  <p className="score-guide">{criterion.scoreNotes}</p>
                                )}
                              </div>
                            </div>
                            <div className="score-control">
                              <div className="score-control-topline">
                                <label className="field-label" htmlFor={`score-${criterion.id}`}>
                                  Score
                                </label>
                                <span>
                                  {selectedScore} <span aria-hidden="true">/</span>{" "}
                                  {criterion.maxScore}
                                </span>
                              </div>
                              <Input
                                id={`score-${criterion.id}`}
                                type="number"
                                min="0"
                                max={criterion.maxScore}
                                step="1"
                                value={selectedScore}
                                aria-label={`${criterion.name} score out of ${criterion.maxScore}`}
                                onChange={(event) => {
                                  const value = event.currentTarget.value;
                                  updateScore(criterion, Number(value) || 0);
                                }}
                              />
                              <div
                                className="quick-score-buttons"
                                role="group"
                                aria-label={`Quick score for ${criterion.name}`}
                              >
                                {scoreOptions.map((score) => (
                                  <Button
                                    key={score}
                                    type="button"
                                    size="sm"
                                    variant={selectedScore === score ? "default" : "outline"}
                                    aria-pressed={selectedScore === score}
                                    onClick={() => updateScore(criterion, score)}
                                  >
                                    {score}
                                  </Button>
                                ))}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="empty-state compact-empty-state">
                      <h2>No criteria in this rubric</h2>
                      <p>Add at least one criterion before evaluating.</p>
                      <Button variant="outline" onClick={() => setActiveView("builder")}>
                        <BookOpen aria-hidden="true" /> Open Rubric Builder
                      </Button>
                    </div>
                  )}
                </div>

                <aside className="score-summary" aria-label="Evaluation result">
                  <p className="eyebrow">LIVE RESULT</p>
                  <div className="score-summary-value-row">
                    <strong className="score-summary-value">
                      {formatPercent(currentPercentage)}
                    </strong>
                    <span
                      className={`status-badge ${currentResult.status === "pass" ? "status-pass" : "status-review"}`}
                    >
                      {currentResult.status === "pass" ? "Pass" : "Needs revision"}
                    </span>
                  </div>
                  <div className="result-grade-row">
                    <span>Letter grade</span>
                    <strong>{currentResult.grade}</strong>
                  </div>
                  <progress
                    className="score-progress"
                    value={currentPercentage}
                    max={100}
                    aria-label={`Weighted score ${formatPercent(currentPercentage)}`}
                  />
                  <p className="passing-note">Passing score · {PASS_THRESHOLD}%</p>

                  <div className="result-breakdown">
                    <span className="eyebrow">WEIGHTED BREAKDOWN</span>
                    {activeRubric.criteria.map((criterion) => {
                      const score = scores[criterion.id] ?? 0;
                      const percent =
                        criterion.maxScore > 0 ? (score / criterion.maxScore) * 100 : 0;
                      return (
                        <div className="breakdown-row" key={criterion.id}>
                          <span>{criterion.name || "Untitled criterion"}</span>
                          <strong>{formatPercent(percent)}</strong>
                        </div>
                      );
                    })}
                    {activeRubric.criteria.length === 0 && (
                      <p className="muted-copy">No scores to calculate.</p>
                    )}
                  </div>

                  {activeRubric.criteria.length > 0 && (
                    <div className="evaluation-actions">
                      <Button className="action-button-wide" onClick={generateFeedback}>
                        <Sparkles aria-hidden="true" /> Generate Feedback Draft
                      </Button>
                      <Button
                        className="action-button-wide"
                        variant="outline"
                        onClick={saveEvaluation}
                      >
                        <Save aria-hidden="true" />{" "}
                        {editingEvaluationId ? "Save changes" : "Save Evaluation"}
                      </Button>
                    </div>
                  )}

                  {draft && (
                    <div className="feedback-draft" aria-live="polite">
                      <div className="feedback-draft-heading">
                        <div>
                          <p className="eyebrow">FEEDBACK DRAFT</p>
                          <h2>Structured feedback</h2>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Copy feedback draft"
                          title="Copy feedback"
                          onClick={copyFeedback}
                        >
                          {copyMessage === "Feedback copied." ? (
                            <Check aria-hidden="true" />
                          ) : (
                            <Copy aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                      <FeedbackSection title="Strengths" items={draft.strengths} tone="strength" />
                      <FeedbackSection
                        title="Areas for improvement"
                        items={draft.improvements}
                        tone="improvement"
                      />
                      <FeedbackSection title="Next steps" items={draft.nextSteps} tone="next" />
                      <p className="copy-message" aria-live="polite">
                        {copyMessage}
                      </p>
                    </div>
                  )}
                </aside>
              </div>
            )}
          </section>
        )}

        {activeView === "submissions" && (
          <section
            id="panel-submissions"
            role="tabpanel"
            aria-labelledby="tab-submissions"
            tabIndex={0}
          >
            <div className="page-heading">
              <div>
                <p className="eyebrow">
                  ASSESSMENT RECORDS <span> / </span> REPORTING
                </p>
                <h1>Submissions &amp; export</h1>
                <p className="page-subtitle">
                  Review saved evaluations and export the current selection.
                </p>
              </div>
              <div className="submissions-heading-count">
                <Users aria-hidden="true" />
                <strong>{data.evaluations.length}</strong>
                <span>saved evaluations</span>
              </div>
            </div>

            <div className="submissions-toolbar">
              <div className="search-field-wrap">
                <Search aria-hidden="true" />
                <Input
                  aria-label="Search evaluations"
                  placeholder="Search learner, submission, rubric…"
                  value={search}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setSearch(value);
                  }}
                />
              </div>
              <div className="field-group compact-filter">
                <label className="field-label" htmlFor="status-filter">
                  Status
                </label>
                <select
                  id="status-filter"
                  className="field-select"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.currentTarget.value as StatusFilter)}
                >
                  <option value="all">All statuses</option>
                  <option value="pass">Pass</option>
                  <option value="needs-revision">Needs revision</option>
                </select>
              </div>
              <div className="field-group compact-filter minimum-score-filter">
                <label className="field-label" htmlFor="minimum-score">
                  Minimum score
                </label>
                <div className="input-suffix-wrap">
                  <Input
                    id="minimum-score"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    placeholder="0"
                    value={minimumScore}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setMinimumScore(value);
                    }}
                  />
                  <span>%</span>
                </div>
              </div>
              <div className="field-group compact-filter sort-filter">
                <label className="field-label" htmlFor="sort-order">
                  Sort by
                </label>
                <select
                  id="sort-order"
                  className="field-select"
                  value={sortOrder}
                  onChange={(event) => setSortOrder(event.currentTarget.value as SortOrder)}
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="highest">Highest score</option>
                  <option value="lowest">Lowest score</option>
                </select>
              </div>
              <div className="export-actions">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filteredEvaluations.length === 0}
                  onClick={exportFilteredCsv}
                >
                  <Download aria-hidden="true" /> CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filteredEvaluations.length === 0}
                  onClick={exportFilteredJson}
                >
                  <FileJson aria-hidden="true" /> JSON
                </Button>
              </div>
            </div>

            <div className="results-count-row">
              <span>
                <strong>{filteredEvaluations.length}</strong> of {data.evaluations.length}{" "}
                evaluations
              </span>
              <span className="results-count-label">FILTERED RESULTS</span>
            </div>

            {inspectedEvaluation && (
              <section className="evaluation-inspector" aria-labelledby="inspection-title">
                <div className="inspector-heading">
                  <div>
                    <p className="eyebrow">EVALUATION DETAIL</p>
                    <h2 id="inspection-title">{inspectedEvaluation.learnerName}</h2>
                    <p>
                      {inspectedEvaluation.submissionTitle} <span aria-hidden="true">·</span>{" "}
                      {inspectedEvaluation.rubricSnapshot.title}
                    </p>
                  </div>
                  <div className="inspector-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => reloadEvaluation(inspectedEvaluation)}
                    >
                      <FileText aria-hidden="true" /> Reload to edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Close evaluation details"
                      title="Close details"
                      onClick={() => setInspectedEvaluationId(null)}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <div className="inspector-score-row">
                  <strong>{formatPercent(inspectedEvaluation.scorePercentage)}</strong>
                  <span
                    className={`status-badge ${inspectedEvaluation.status === "pass" ? "status-pass" : "status-review"}`}
                  >
                    {inspectedEvaluation.status === "pass" ? "Pass" : "Needs revision"}
                  </span>
                  <span>Grade {inspectedEvaluation.grade}</span>
                  <span>Saved {formatDate(inspectedEvaluation.savedAt)}</span>
                </div>
                <div className="inspector-criteria">
                  {inspectedEvaluation.rubricSnapshot.criteria.map((criterion) => (
                    <div className="inspector-criterion-row" key={criterion.id}>
                      <span>{criterion.name}</span>
                      <span>
                        {inspectedEvaluation.scores[criterion.id] ?? 0} / {criterion.maxScore}
                      </span>
                      <span>{criterion.weight}% weight</span>
                    </div>
                  ))}
                </div>
                {inspectedEvaluation.submissionText && (
                  <div className="inspector-notes">
                    <span className="eyebrow">SUBMISSION NOTES</span>
                    <p>{inspectedEvaluation.submissionText}</p>
                  </div>
                )}
                <div className="inspector-feedback-grid">
                  <FeedbackSection
                    title="Strengths"
                    items={inspectedEvaluation.feedback.strengths}
                    tone="strength"
                  />
                  <FeedbackSection
                    title="Areas for improvement"
                    items={inspectedEvaluation.feedback.improvements}
                    tone="improvement"
                  />
                  <FeedbackSection
                    title="Next steps"
                    items={inspectedEvaluation.feedback.nextSteps}
                    tone="next"
                  />
                </div>
              </section>
            )}

            {filteredEvaluations.length > 0 ? (
              <div className="evaluation-table-wrap">
                <table className="evaluation-table">
                  <thead>
                    <tr>
                      <th scope="col">LEARNER / CANDIDATE</th>
                      <th scope="col">SUBMISSION</th>
                      <th scope="col">RUBRIC</th>
                      <th scope="col">SCORE</th>
                      <th scope="col">STATUS</th>
                      <th scope="col">SAVED</th>
                      <th scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEvaluations.map((evaluation) => {
                      const isInspected = inspectedEvaluationId === evaluation.id;
                      return (
                        <tr key={evaluation.id} data-inspected={isInspected}>
                          <td>
                            <button
                              className="table-primary-link"
                              type="button"
                              aria-expanded={isInspected}
                              onClick={() =>
                                setInspectedEvaluationId(isInspected ? null : evaluation.id)
                              }
                            >
                              {evaluation.learnerName}
                            </button>
                          </td>
                          <td>{evaluation.submissionTitle}</td>
                          <td>{evaluation.rubricSnapshot.title}</td>
                          <td>
                            <strong className="table-score">
                              {formatPercent(evaluation.scorePercentage)}
                            </strong>
                            <span className="table-grade">{evaluation.grade}</span>
                          </td>
                          <td>
                            <span
                              className={`status-badge ${evaluation.status === "pass" ? "status-pass" : "status-review"}`}
                            >
                              {evaluation.status === "pass" ? "Pass" : "Needs revision"}
                            </span>
                          </td>
                          <td className="saved-date-cell">{formatDate(evaluation.savedAt)}</td>
                          <td>
                            <div className="table-actions">
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Reload ${evaluation.learnerName}'s evaluation`}
                                title="Reload evaluation"
                                onClick={() => reloadEvaluation(evaluation)}
                              >
                                <FileText aria-hidden="true" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="delete-evaluation-button"
                                aria-label={`Delete ${evaluation.learnerName}'s evaluation`}
                                title="Delete evaluation"
                                onClick={() => deleteEvaluation(evaluation)}
                              >
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state submissions-empty-state">
                <span className="empty-state-icon">
                  <FileText aria-hidden="true" />
                </span>
                <h2>
                  {data.evaluations.length === 0
                    ? "No saved evaluations"
                    : "No matching evaluations"}
                </h2>
                <p>
                  {data.evaluations.length === 0
                    ? "Saved assessments will appear here."
                    : "Try changing the search or filters."}
                </p>
                {data.evaluations.length === 0 && (
                  <Button variant="outline" onClick={() => setActiveView("evaluate")}>
                    <ClipboardCheck aria-hidden="true" /> Evaluate a submission
                  </Button>
                )}
              </div>
            )}
          </section>
        )}

        <footer className="workspace-footer">
          <span>
            <ClipboardCheck aria-hidden="true" /> RUBRIC WORKBENCH
          </span>
          <span>
            {data.rubrics.length} rubric{data.rubrics.length === 1 ? "" : "s"}{" "}
            <span aria-hidden="true">·</span> {data.evaluations.length} evaluation
            {data.evaluations.length === 1 ? "" : "s"}
          </span>
        </footer>
      </main>
    </div>
  );
}

function FeedbackSection({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "strength" | "improvement" | "next";
}) {
  return (
    <section className={`feedback-section feedback-section-${tone}`}>
      <h3>{title}</h3>
      <ul>
        {items.map((item, index) => (
          <li key={`${title}-${index}`}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
