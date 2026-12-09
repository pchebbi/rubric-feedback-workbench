# Rubric Workbench — Standardized Assessment & Feedback Tool

A responsive React + TypeScript web application built through structured AI-assisted prototyping (**Lovable**) and verified with manual QA boundary, regression, and persistence testing.

## Problem Statement
Grading student assignments or candidate assessments manually often introduces inconsistent scoring across criteria and repetitive feedback writing. **Rubric Workbench** standardizes evaluation by letting instructors or QA leads define weighted scoring rubrics, compute exact weighted percentages automatically, draft structured feedback, and export records.

## Key Features
* **Rubric Builder:** Create custom evaluation rubrics with weighted criteria, explicit save controls, and `localStorage` persistence across page reloads.
* **Weighted Evaluation Engine:** Computes weighted percentage totals accurately across multi-criteria rubrics (verified against manual hand calculations).
* **Input Guardrails & Boundary Controls:** Enforces numeric score bounds (`0–10`), prevents invalid characters or negative entries, and handles empty notes safely without runtime crashes.
* **Structured Feedback & Export:** Generates criterion-based feedback summaries and exports evaluation records to **CSV** and **JSON**.

## Tech Stack
* **Frontend:** React, TypeScript, Tailwind CSS, Vite
* **Prototyping & Version Control:** Lovable (AI-assisted scaffolding & iterative debugging), GitHub Sync
* **Quality Assurance:** Manual functional, boundary value, regression, and persistence testing

---

## QA Verification & Defect Summary

All core flows were verified using structured test cases (`TC-01` and `TC-02`) covering happy-path calculations, boundary limits (`0` and `max`), invalid inputs, state persistence, and file exports.

| Test ID | Test Area | Scenarios Verified | Outcome | Notes / Defect Tracking |
| :--- | :--- | :--- | :--- | :--- |
| **TC-01** | Happy Path, Input Stability & Persistence | Text input stability (typing/Backspace), explicit rubric save, weighted calculation (`9/10` at 60% + `5/10` at 40% = `74%`), `Ctrl+R` reload | **Partial Pass** | Resolved global input-state crash during regression testing; rubric persistence passes on reload. Logged **DEF-01** for saved evaluations clearing on reload. |
| **TC-02** | Boundary Values, Invalid Inputs & Exports | Zero (`0/10`) & max (`10/10`) boundaries, blank notes, invalid inputs (`-4`, `15`, `abc`), CSV & JSON downloads | **Partial Pass** | Numeric `0–10` bounds, blank-note handling, and CSV/JSON generation passed. Logged **DEF-02** where exports included only the latest session entry rather than full batch records. |

### Known Limitations & Open Defects (Roadmap)
* **DEF-01 (Evaluation Persistence):** Saved evaluations currently remain in active session memory but clear on full browser reload (`Ctrl+R`); scheduled for `localStorage` array persistence patch.
* **DEF-02 (Multi-Record Export):** CSV/JSON exports currently serialize only the most recent submission rather than appending multiple session evaluations into a collection.

---

## Running Locally
```bash
git clone https://github.com/pchebbi/rubric-feedback-workbench.git
cd workbench
npm install
npm run dev
