# Question bank authoring guide

The bank holds vetted multiple-choice questions that power CareerCraft AI's assessments and Practice Center.
They are chosen and scored by code, so **no AI call is made when a user starts, takes or retakes a test**.
Quality here is the product: a wrong answer key or an ambiguous stem directly costs a candidate marks.

## File format

One file per category: `lib/question-bank/data/<category-slug>.json`

```json
{
  "category": "accounting",
  "questions": [
    {
      "key": "acc-001",
      "subcategory": "acc-equation-debit-credit",
      "difficulty": 1,
      "kind": "concept",
      "question": "A business buys office furniture for cash. Which accounts are affected?",
      "context": "",
      "options": ["Furniture increases; cash decreases", "Furniture increases; capital increases", "Furniture decreases; cash increases", "Cash decreases; expenses increase"],
      "correct": 0,
      "explanation": "Furniture is an asset that increases (debit). Paying cash reduces another asset (credit), so total assets are unchanged.",
      "skills": ["debit-credit", "assets"],
      "roles": ["accounts-assistant", "bookkeeper"]
    }
  ]
}
```

| Field | Rules |
|---|---|
| `key` | Unique, sequential, `<prefix>-001` … `<prefix>-100`. One prefix per file. |
| `subcategory` | A subcategory slug of this category (see `taxonomy.ts`). |
| `difficulty` | `1` beginner (recall, definition, single step), `2` intermediate (apply, two steps, compare), `3` advanced (multi-step, judgement, edge cases, trade-offs). |
| `kind` | `concept`, `calculation` (figures to work out), `scenario` (a short workplace situation), `case` (needs `context`, at least 40 characters), `interview` (a situational or behavioural question a hiring manager might ask, with the best response among the options). |
| `question` | 25-450 characters. One clear task. |
| `context` | Optional (required for `case`). Up to 900 characters: a short case, a table of figures, or a spreadsheet layout written as plain text (e.g. `A1: Item | B1: Qty`). No images. |
| `options` | Exactly four, distinct, 1-220 characters. |
| `correct` | Index 0-3 of the correct option. |
| `explanation` | 40-700 characters. Explains **why** the answer is right and, where useful, the common mistake. |
| `skills` | 1-4 lower-case kebab-case tags (`vlookup`, `journal-entries`, `npv`). |
| `roles` | At least one job-role slug the question is relevant to (list below). Tag every role that genuinely needs the knowledge, not all of them. |

Role slugs: `financial-analyst`, `accounts-assistant`, `finance-officer`, `audit-associate`, `banking-officer`, `bookkeeper`, `tax-associate`, `frontend-developer`, `backend-developer`, `full-stack-developer`, `software-engineer`, `data-analyst`, `business-intelligence-analyst`, `ui-ux-designer`, `qa-analyst`, `business-analyst`, `project-coordinator`, `hr-officer`, `marketing-executive`, `operations-executive`, `supply-chain-assistant`.

## Quality standard

1. **Original.** Write every question yourself. Do not copy textbook, exam-board or website questions.
2. **Exactly one defensible answer.** If a knowledgeable professional could argue for a second option, rewrite it.
3. **Verify every number.** For each `calculation` question, work the arithmetic through step by step, then confirm that the correct option is exactly the result and each distractor is a plausible wrong result (a common mistake), not a random number. State rounding and units in the question.
4. **Verify every fact and every software behaviour.** Be careful with Excel function names, argument order and which versions have a function (XLOOKUP needs Excel 365/2021). If you are not sure a statement is true in general, do not use it.
5. **Neutral jurisdiction.** Use widely accepted principles. Do not depend on one country's tax rates, statutes, section numbers or holidays. For accounting, use treatments that are the same under IFRS and US GAAP, or avoid the difference. For labour law, test general principles (written contracts, notice, non-discrimination, health and safety, records, fair dismissal process), not statute detail.
6. **Plausible distractors.** Wrong options should reflect real misconceptions. Avoid joke options, "all/none of the above", and "both A and B".
7. **No cues.** Do not make the correct option systematically the longest, the most detailed, or the only one with an absolute word ("always", "never"). Vary its position: across the file, each of A, B, C, D should be correct in roughly 25% of questions.
8. **Varied stems.** Do not start most questions with "Which of the following". Mix definitions, applications, comparisons, "what is the best next step", "what went wrong", figure work and short scenarios. No near-duplicates, no one-number-changed variations of the same question.
9. **Self-contained.** Everything needed is in the question and context. No images, no links, no "refer to the previous question".
10. **Respectful and inclusive.** Use varied, neutral names and workplaces; avoid stereotypes. Never use demographic characteristics to decide an answer.
11. **Job-relevant.** Prefer realistic workplace uses over trivia. `scenario` and `case` questions should read like real work.

## Checking your work

```bash
npm run bank:validate -- <category-slug>
```

The validator blocks malformed questions, duplicates, bad option sets, unbalanced answer positions, thin subcategory coverage and missing difficulty/kind quotas. Fix every ERROR and COVERAGE line. Treat warnings seriously, too.
