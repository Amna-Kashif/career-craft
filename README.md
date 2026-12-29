# CareerCraft AI

**Build skills. Prove readiness. Get hired.**

CareerCraft AI is a career-readiness platform. A candidate uploads a CV, confirms the extracted profile, picks a target role (or pastes a job description), works through a six-stage AI-generated assessment pathway, and receives an explainable readiness score, a skill-gap analysis and a learning roadmap that adapts to their results.

Readiness scores are educational estimates. They are not guarantees of employment or official employer eligibility decisions.

---

## Contents

1. [Stack](#stack)
2. [Quick start (no credentials needed)](#quick-start-no-credentials-needed)
3. [What needs credentials](#what-needs-credentials)
4. [Environment variables](#environment-variables)
5. [Database](#database)
6. [AI configuration](#ai-configuration)
7. [File storage](#file-storage)
8. [Email](#email)
9. [Background jobs](#background-jobs)
10. [Administrators](#administrators)
11. [Testing](#testing)
12. [Deployment (Vercel + Neon)](#deployment-vercel--neon)
13. [Architecture](#architecture)
14. [Security and privacy](#security-and-privacy)
15. [Troubleshooting](#troubleshooting)
16. [Known limits](#known-limits)

---

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS v4, shadcn-style components on Radix primitives, Lucide icons, Motion |
| Database | Neon PostgreSQL via Drizzle ORM (embedded PGlite for local development and tests) |
| Authentication | Better Auth (email + password, verification, reset, sessions) |
| AI | Vercel AI SDK with Anthropic or OpenAI behind one provider abstraction; Zod-validated structured output |
| Storage | Cloudinary (authenticated raw assets) or local disk in development |
| Email | Resend |
| Charts | Recharts |
| Forms | React Hook Form + Zod |
| Tests | Vitest (unit + database-backed integration), Playwright (end-to-end) |
| Hosting | Vercel (with Vercel Cron for the job sweep) |

## Quick start (no credentials needed)

Requires Node.js 20.19 or newer (developed on Node 22).

```bash
npm install
npm run dev
```

Open http://localhost:3000.

With no `DATABASE_URL`, the app starts an embedded Postgres in `./.data/pglite`, applies the migrations and seeds the role library automatically. Uploaded files go to `./.data/uploads`. Verification and password-reset links are printed to the server console.

You can register, complete onboarding and browse every page immediately. **AI features need an API key**: add one to `.env.local` and restart.

```bash
cp .env.example .env.local      # PowerShell: Copy-Item .env.example .env.local
# then set ANTHROPIC_API_KEY=...  (or OPENAI_API_KEY=... with AI_PROVIDER=openai)
```

## What needs credentials

| Feature | Requires | Without it |
|---|---|---|
| CV extraction and analysis, job description analysis, CV↔role matching, readiness narrative, Interview Studio, AI coach, CV studio, role recommendations | `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` | The action fails with "AI features are not configured…". Nothing is faked. |
| **Stage assessments, practice sets, grading, weak-topic tracking, stage unlocking, readiness score, skill gaps, learning roadmap** | **None** | Work fully without AI: questions come from the database question bank and are scored by the server |
| Optional: stages an administrator switches to "AI" (AI-written questions and written-answer grading) | AI key | Clear retry message when the provider is unavailable |
| Hosted database | `DATABASE_URL` (Neon) | Embedded PGlite on local disk (development only) |
| CV file storage on Vercel | `CLOUDINARY_*` | Local disk (development only; uploads fail on Vercel with a clear error) |
| Verification, reset and notification emails | `RESEND_API_KEY`, `EMAIL_FROM` | Links are logged to the console in development; email verification is not enforced |
| OCR for scanned PDFs | `OCR_PROVIDER=ai` plus an AI key | Scanned PDFs are rejected with an explanation |
| Embedding-based duplicate detection | `OPENAI_API_KEY` + `OPENAI_EMBEDDING_MODEL` | Lexical near-duplicate detection only |
| Cron job sweep | `CRON_SECRET` | Jobs still run after each request; the recovery sweep is disabled in production |

Deterministic features need no AI at all: objective-question grading, stage locking, readiness score calculation, the skill matrix, analytics and PDF exports.

## Environment variables

See [`.env.example`](.env.example) for the full annotated list.

| Variable | Required in production | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Neon connection string |
| `BETTER_AUTH_SECRET` | Yes | Session signing secret (32+ random bytes) |
| `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL` | Yes | Public origin of the app |
| `AI_PROVIDER`, `AI_MODEL` | Recommended | `anthropic` or `openai`; optional model override |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | One of them | AI provider keys (server only) |
| `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_MODEL` | No | Second provider tried when the first fails |
| `AI_TIMEOUT_MS`, `AI_INPUT_COST_PER_MTOK`, `AI_OUTPUT_COST_PER_MTOK` | No | Timeout and cost-estimate inputs |
| `OCR_PROVIDER`, `OPENAI_EMBEDDING_MODEL` | No | Optional OCR and semantic duplicate detection |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Yes | Private CV storage |
| `MAX_UPLOAD_MB` | No | Upload limit, default 5 |
| `RESEND_API_KEY`, `EMAIL_FROM` | Recommended | Transactional email |
| `REQUIRE_EMAIL_VERIFICATION` | No | Defaults to `true` when Resend is configured |
| `ADMIN_EMAILS` | No | Emails that become administrators on registration |
| `CRON_SECRET` | Yes | Protects `/api/cron/jobs` |

No secret is ever prefixed with `NEXT_PUBLIC_`. All AI, database and storage calls happen on the server.

## Database

Schema: [`lib/db/schema.ts`](lib/db/schema.ts) (41 tables). Migrations: [`drizzle/`](drizzle).

```bash
npm run db:generate   # create a migration after changing lib/db/schema.ts
npm run db:migrate    # apply migrations to DATABASE_URL (or the local PGlite database)
npm run db:seed       # apply migrations and seed reference data (idempotent)
npm run db:studio     # Drizzle Studio (needs DATABASE_URL)
```

**Setting up Neon**

1. Create a project at https://neon.tech and copy the **pooled** connection string.
2. Put it in `DATABASE_URL` (keep `?sslmode=require`).
3. Run `npm run db:seed`.

**Seed data** is reference configuration only: 3 industries, 21 job roles with their competency frameworks, the 6 stage templates, achievements, verified learning resources and default settings ([`lib/db/seed-data.ts`](lib/db/seed-data.ts)). No sample users or fake results are created. Seeding never overwrites what administrators have edited.

To reset the local database, stop the server and delete `./.data`.

## AI configuration

All AI calls go through [`lib/ai/provider.ts`](lib/ai/provider.ts):

- **Provider abstraction**: switch with `AI_PROVIDER`; assessment logic never references a vendor.
- **Structured output**: every response is parsed against a strict Zod schema ([`lib/ai/schemas.ts`](lib/ai/schemas.ts)).
- **Reliability**: per-request timeout, SDK retries for transient errors, one extra attempt for malformed output, optional fallback provider, per-user daily usage limits.
- **Observability**: every call is logged with task, model, prompt version, tokens, estimated cost and latency (`ai_generation_logs`), visible in the admin dashboard.
- **Prompt versioning**: prompts live in [`prompts/`](prompts) with a version string stored alongside generated questions.

**How an assessment is generated** ([`lib/services/assessments.ts`](lib/services/assessments.ts)):

1. Code builds a **blueprint** ([`lib/scoring/adaptive.ts`](lib/scoring/adaptive.ts)): which competency, question type, difficulty and marks each slot gets. Every competency is covered; weaker and essential competencies get more slots; a retake is never easier than the attempt before it.
2. The AI writes one question per slot, given the role, the stage objectives and the candidate's recent questions to avoid.
3. Each question is **structurally validated** (options match the answer key, rubric sums to the marks, numeric tolerance is tight, and so on).
4. **Duplicate detection** rejects exact repeats (fingerprint) and near-repeats (similarity with numbers masked, so "same question, new figures" is caught), against the user's history and the current batch.
5. An **independent review** call solves each question without seeing the answer key. Disagreement or ambiguity rejects the question.
6. Rejected slots are regenerated (up to three rounds). If too few valid questions remain, the attempt fails with a retry message. Dummy questions are never substituted.
7. Questions, answer keys and rubrics are stored server-side. The browser only ever receives question text and options until the attempt is graded.

## Question bank (database-driven assessments)

Assessments do **not** call an AI provider when a user starts, takes or retakes a test. Questions live in the database and are selected, shuffled, scored and tracked by server code.

**Content.** 600 original multiple-choice questions, 100 in each of: Excel and Microsoft Office, Accounting, Finance, Human Resource Management, Marketing and Business Communication. Every category spans three levels (beginner, intermediate, advanced), five kinds (concept, calculation, workplace scenario, case study, interview situation) and 8-10 topics. Files: [`lib/question-bank/data/*.json`](lib/question-bank/data). Authoring rules: [`AUTHORING_GUIDE.md`](lib/question-bank/AUTHORING_GUIDE.md).

**Quality control.** Every question passes [`validate.ts`](lib/question-bank/validate.ts) (four distinct options, one correct answer, explanation, no "all of the above", tagged roles and skills, no duplicates, balanced answer positions, topic and difficulty quotas). The seed set was also solved blind by independent reviewers, every calculation question was recomputed with code, and flagged items were rewritten. Run `npm run bank:validate` at any time. The validator cannot prove a question is *factually* right; administrators can deactivate any question and users can report one from the results page.

**Selection** ([`select.ts`](lib/question-bank/select.ts), [`services/question-bank.ts`](lib/services/question-bank.ts)):

1. Role requirements and the CV's skills are mapped to bank topics by keywords stored in the database ([`relevance.ts`](lib/question-bank/relevance.ts)). Requirements the bank cannot test (for example React) are reported as "not covered", never filled with unrelated questions.
2. The adaptive blueprint decides how many questions each requirement gets (weak and essential skills more, skills the CV claims are verified) and at what difficulty (never lowered after a failure).
3. Questions are chosen by server-side secure randomness: never-seen first, then longest-unseen, and questions from your last three attempts only as a last resort. Answer options are shuffled with the correct answer tracked by id.
4. The chosen questions are copied into the attempt as a snapshot, so later edits to the bank never change a past attempt.

The bank is finite. When a user exhausts the relevant questions, older ones rotate back in; the results page and start toast say when questions repeat.

**Practice Center** builds sets by category, topic, level mix, size and timed or untimed mode, from "weak areas", or mixed for the target role. Practice is stored separately from official attempts and never changes stage progress or the readiness score.

**Administration** (`/admin/question-bank`): statistics and per-role coverage, add/edit/deactivate questions, categories and topics (with the keywords that drive matching), CSV/JSON bulk import with a mandatory dry run, duplicate detection and a quality review (answer-length cues, low or very high accuracy, user reports). Questions already shown to users can only be deactivated.

```bash
npm run bank:validate   # validate lib/question-bank/data/*.json
npm run db:seed         # migrate + seed roles, stages and the question bank (idempotent)
```

Re-seeding never overwrites a question an administrator edited, and keeps usage statistics. To change seed content, edit the JSON file and run `npm run db:seed`.

**Known limits.** The bank covers business, finance, HR, marketing and office skills. Roles whose skills are mostly technical (for example Frontend Developer) get only the communication and spreadsheet topics from the bank; stages for them say which requirements are not assessed. Add questions through the admin importer, or switch a stage to AI in the database (`assessment_stages.question_source = 'ai'`).

## File storage

[`lib/storage/index.ts`](lib/storage/index.ts)

- **Cloudinary** (production): files are uploaded with `type: authenticated`, `resource_type: raw`. They have no public URL; the app fetches them through a 60-second signed URL and streams them to the owner via `/api/cv/[versionId]?format=original`.
- **Local disk** (development): `./.data/uploads`, outside `public/`.

Uploads are validated by extension, declared type, size and magic bytes. Deleting a CV or an account removes the stored files first, then the database rows.

## Email

Set `RESEND_API_KEY` and a verified sender in `EMAIL_FROM`. Used for email verification, password reset and (if the user opts in) notification emails. With Resend configured, email verification is required before sign-in unless `REQUIRE_EMAIL_VERIFICATION=false`.

## Background jobs

Long AI tasks (CV parsing and analysis, role matching, question generation, written-answer grading, roadmap generation) run as jobs in the `jobs` table ([`lib/jobs/index.ts`](lib/jobs/index.ts)):

- The job row is written first, then the work starts after the HTTP response (`after()`), so the UI polls real progress from `/api/jobs/[id]`.
- A `dedupeKey` prevents duplicate generation for the same entity.
- `/api/cron/jobs` (every 5 minutes, see [`vercel.json`](vercel.json)) re-runs queued or stale jobs and auto-submits timed attempts whose deadline passed while the browser was closed.

On Vercel, set the function `maxDuration` high enough for your plan (routes that run jobs export `maxDuration = 300`). For very high volume, the handlers in [`lib/jobs/handlers.ts`](lib/jobs/handlers.ts) can be moved behind a dedicated queue (Inngest, QStash, Trigger.dev) without changing the services.

## Administrators

Make an account an administrator in either way:

```bash
# before registering: ADMIN_EMAILS=you@example.com in the environment
# after registering:
npm run make-admin -- you@example.com
```

The admin dashboard is at `/admin`: users, industries and roles, competency frameworks, stage configuration and pass marks, scoring weights, question-generation rules and usage limits, flagged questions, disputed evaluations, AI settings and usage, errors, announcements and the audit log.

Administrators cannot browse CVs or assessment answers. The one exception is a disputed answer, which is shown to resolve the dispute and recorded in the audit log.

## Testing

```bash
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
npm test              # Vitest: unit + integration
npm run test:e2e      # Playwright (starts its own dev server on port 3310; first run compiles each route, so allow ~15 minutes)
npm run build         # production build
```

- **Unit tests** (`tests/unit`): score calculation, pass thresholds, stage unlocking, adaptive blueprint, question validation, duplicate detection, CV parsing utilities, AI response schemas, numerical grading, PII redaction.
- **Integration tests** (`tests/integration`): run against a real in-memory Postgres with the migrations applied. They cover authentication, CV upload, AI generation with a mocked provider, assessment submission, readiness reports, user data isolation, admin authorization, and failure cases (invalid files, expired sessions, unavailable AI provider, auto-submission after the deadline, duplicate submissions).
- **End-to-end tests** (`tests/e2e`): the full browser journey on desktop, tablet and mobile viewports, the Practice Center and the question-bank admin pages. Browser tests answer real bank questions through `/api/e2e-answer-key/[attemptId]`, a route that returns 404 unless `AI_PROVIDER=mock`, a mode the app refuses in production.

Tests use `AI_PROVIDER=mock`, a test double that returns schema-valid, clearly labelled output so the whole pipeline can run offline. It is refused when `NODE_ENV=production` and is never a fallback for real providers.

First-time Playwright setup: `npx playwright install chromium`.

## Deployment (Vercel + Neon)

1. **Neon**: create a project, copy the pooled connection string.
2. **Migrate and seed** from your machine: `DATABASE_URL=… npm run db:seed`.
3. **Cloudinary**: create an account and copy the cloud name, API key and secret.
4. **Resend**: verify a sending domain and create an API key.
5. **AI provider**: create an Anthropic or OpenAI API key.
6. **Vercel**: import the repository and set every variable from the table above, including `BETTER_AUTH_SECRET`, `CRON_SECRET`, and `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL` set to the production origin.
7. Deploy. Vercel picks up the cron schedule from `vercel.json`.
8. Register your account, then run `npm run make-admin -- you@example.com` against the production `DATABASE_URL` (or set `ADMIN_EMAILS` before registering).

For later schema changes, run `npm run db:migrate` against production before deploying code that depends on them.

## Architecture

```text
app/
  (public)/            landing page
  (auth)/              sign in, sign up, forgot/reset password, verify email
  onboarding/          onboarding wizard
  dashboard/           overview, CVs, profile, targets, assessments, readiness, skill gaps,
                       roadmap, practice, coach, CV studio, analytics, achievements,
                       notifications, settings
  assessments/         distraction-free attempt runner and results
  interview-studio/    interview practice
  admin/               administrator dashboard
  api/                 auth, CV upload/download, autosave, job and attempt status,
                       coach streaming, exports, cron
components/            ui primitives, dashboard shell, feature components, charts, forms
lib/
  ai/                  provider abstraction, schemas, sanitisation, per-task modules,
                       question validation, duplicate detection, test double
  auth/                Better Auth configuration and session helpers
  db/                  schema, client, seed data
  scoring/             readiness, grading, progression, adaptive blueprint (pure functions)
  services/            business logic (CV, targets, assessments, readiness, roadmap,
                       interview, coach, dashboard, account, platform)
  actions/             server actions (thin, typed wrappers around services)
  jobs/                durable background jobs
  storage/             private file storage
  cv/                  text extraction, grounding, suggestion application
prompts/               versioned system prompts
drizzle/               SQL migrations
scripts/               migrate/seed, make-admin
tests/                 unit, integration, e2e
```

**Readiness score.** Default weights: CV relevance 15%, Foundation 15%, Role-specific skills 30%, Applied problem-solving 25%, Interview readiness 15% (configurable by administrators; the Final assessment can be given a weight too). Each component uses the best completed attempt for its stage. Components without a completed assessment are shown as pending and never counted as zero. The final score is issued only once every stage, including the final assessment, has a graded attempt; until then a provisional score over completed components is shown and labelled as such.

**Stage progression.** A stage is available when the stage before it has been passed. Passing requires the overall pass mark (default 70%) and the minimum on every essential competency that carried enough marks to judge (default 50%). Availability is recomputed on the server from database state in `syncPathway`; the client cannot unlock anything.

## Security and privacy

- **Authorization on the server, everywhere.** Every server action and route handler re-verifies the session; every query is scoped by `userId`. `proxy.ts` only does an optimistic redirect.
- **Answer keys stay on the server.** Correct options, numeric keys, rubrics, model answers and explanations are returned only for graded attempts owned by the caller.
- **Idempotent, transaction-safe submission.** The `in_progress → grading` status flip is the lock; a repeated or racing submission reports the existing result.
- **Server-side timing.** Deadlines are stored and enforced on the server; late saves are rejected and the attempt is auto-submitted.
- **Prompt-injection defences.** CVs, job descriptions and candidate answers are wrapped as untrusted data, cannot close their data block, and every prompt states that embedded instructions must be ignored. Model output never decides marks, competencies or difficulty outside the bounds code sets.
- **Data minimisation.** Emails, phone numbers, links, national ID numbers, dates of birth and demographic lines are stripped before CV text is sent to an AI provider. Question generation receives only a de-identified digest (degrees, job titles, skills), never names, employers or institutions.
- **No demographic scoring.** Prompts forbid using protected attributes, and scores are computed from marks.
- **Anti-fabrication.** Extracted skills, employers and qualifications with no support in the CV text are removed before review; the user confirms the profile before it is used; CV rewrites can only replace existing text, and new skills or achievements require the user's own confirmation or wording.
- **Uploads** are validated by magic bytes and size and stored privately.
- **Rate limits** on authentication (Better Auth) and per-user daily limits on AI features (stored in Postgres).
- **CSRF**: mutations use server actions (origin-checked by Next.js) and same-site session cookies.
- **Account control**: users can export all their data as JSON and delete their account, which removes stored files and all derived rows.
- **Audit log** for administrator actions.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| "AI features are not configured on this server yet." | No provider key. Set `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` (and `AI_PROVIDER`) and restart. |
| "The AI service could not complete this request." | The provider errored or timed out. Check `/admin/errors` and `/admin/ai`; confirm the key, the model name in `AI_MODEL` and your account's access to it. |
| Assessment generation fails with "could not produce enough valid, non-repeating questions" | The model's output failed validation or review repeatedly. Retry; if it persists use a stronger model, or relax the rules in `/admin/generation`. |
| "This PDF appears to be a scanned image…" | The PDF has no text layer. Upload a text PDF or DOCX, or enable `OCR_PROVIDER=ai`. |
| Cannot sign in after registering | Email verification is on. Open the link from the email (or from the server console when Resend is not configured), or set `REQUIRE_EMAIL_VERIFICATION=false`. |
| `BETTER_AUTH_SECRET is required in production` | Set the variable. |
| Uploads fail on Vercel | Set the `CLOUDINARY_*` variables. Vercel has no persistent disk. |
| A job stays "Queued" | Reload the page (polling restarts it), and make sure the cron job and `CRON_SECRET` are configured in production. |
| Local database looks corrupted or you want a clean start | Stop the server and delete `./.data`. |
| Two dev servers in the same folder conflict, or "PGlite failed to initialize properly" | The embedded database belongs to one process. Stop the other server or point `PGLITE_DATA_DIR` elsewhere. `npm run dev` runs Next.js in webpack mode (one server process) for this reason; `npm run dev:turbo` uses Turbopack, which renders in several worker processes and is not safe with the embedded database. Neon (`DATABASE_URL`) has no such limit. |
| Role library or question bank is empty on Neon | Run `npm run db:seed`. |
| "The question bank does not cover the skills required for this role yet" | The role's requirements do not map to any bank topic. Add questions and topic keywords in Admin → Question bank, or pick a role the bank covers. |

## Known limits

- **Voice answers** in the Interview Studio use the browser's speech-to-text (Web Speech API) to dictate into the answer box. Audio is not recorded, stored or analysed, and the feature is hidden in browsers that do not support it.
- **Near-duplicate detection** (AI-written stages) is lexical unless an embedding model is configured. Bank questions are checked at import time.
- **Subscription plans** are not implemented.
- **Legacy `.doc` files** are not supported (PDF and DOCX only).
- The embedded database is for development and tests only; production requires Neon.
