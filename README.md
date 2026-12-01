# Rubric Feedback Workbench

Build a responsive web application called "Rubric Workbench" for standardized rubric-based assessment and structured feedback drafting.

Core Workflows & Layout:

1. Top navigation / tabs with three views:

   - "Rubric Builder": Define an assessment title, add/edit/remove grading criteria (Criterion Name, Weight %, Max Score, and concise score-level notes), and see a live total weight indicator. Warn clearly if total weight is not 100%, and allow a one-click "Normalize to 100%" or "Load Sample Rubric" button.

   - "Evaluate Submission": Select an active rubric, enter a Learner/Candidate Name and Submission Title/ID, paste or type submission notes/text, score each criterion (numeric input + quick score buttons), and auto-calculate the weighted percentage and letter/status badge. Include a "Generate Feedback Draft" button that creates structured strengths, areas for improvement, and next steps from the criterion scores and notes, with one-click copy to clipboard and "Save Evaluation".

   - "Submissions & Export": View a searchable/filterable table of saved evaluations (filter by status/pass-fail or minimum score, sort by score or date), inspect or reload any saved evaluation, delete entries with confirmation, and export filtered records as CSV or JSON.

Data & Reliability:

- Persist rubrics and saved evaluations in browser localStorage automatically, plus include a "Reset Demo Data" option and a JSON backup import/export button.

- Keep the UI clean, accessible, high-contrast, and desktop-first with clear empty states and inline validation messages.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b5b25101-563c-4ba7-a9c5-ce009d84dc88).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
