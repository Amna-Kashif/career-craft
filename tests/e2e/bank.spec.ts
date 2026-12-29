import { expect, test, type Page } from "@playwright/test";
import { completeOnboarding, expectText, register, signIn, uniqueEmail, writeCvPdf } from "./fixtures";

/**
 * Database question bank: Practice Center for a learner, and question-bank administration.
 * The AI provider is the test double; neither flow makes an AI request.
 */
test.describe.configure({ mode: "serial" });

const learner = uniqueEmail("bank");
const ADMIN_EMAIL = "e2e-admin@example.test"; // listed in ADMIN_EMAILS in playwright.config.ts

/** Answers the open attempt through the real UI, choosing right or wrong options per question via the test-only key route. */
async function answerAttempt(page: Page, pick: (index: number) => "right" | "wrong") {
  const attemptId = page.url().match(/\/assessments\/([^/?#]+)/)![1];
  const res = await page.request.get(`/api/e2e-answer-key/${attemptId}`);
  expect(res.status()).toBe(200);
  const key = (await res.json()) as { text: string; correct: string[]; wrong: string[] }[];
  for (let i = 0; i < key.length + 2; i++) {
    const text = (await page.locator("[data-question-text]").first().innerText()).trim();
    const k = key.find((x) => x.text.trim() === text)!;
    expect(k).toBeTruthy();
    const choice = pick(i) === "right" ? k.correct[0] : k.wrong[0];
    await page.getByRole("radio", { name: choice, exact: true }).check({ force: true });
    await expect(page.getByText(/^Saved$/).first()).toBeVisible({ timeout: 90_000 });
    const next = page.getByRole("button", { name: /^next/i });
    if ((await next.count()) > 0 && (await next.isEnabled())) await next.click();
    else break;
  }
}

test("a learner sets up a learner profile and role", async ({ page }) => {
  test.setTimeout(600_000); // first test on a cold dev server: routes and job handlers compile on first use
  await register(page, learner);
  await completeOnboarding(page);
  const ack = page.getByRole("checkbox").first(); // privacy notice must be acknowledged before the first upload
  if (await ack.isVisible().catch(() => false)) await ack.check();
  await page.locator('input[type="file"]').setInputFiles(await writeCvPdf("bank-cv.pdf"));
  await page.waitForURL(/\/review\//, { timeout: 120_000 });
  await page.getByRole("button", { name: /confirm profile/i }).click();
  await page.waitForURL(/\/dashboard\/targets|\/dashboard\/cvs\//, { timeout: 60_000 });
  await page.goto("/dashboard/targets");
  await page.getByRole("searchbox", { name: "Search roles" }).fill("Financial Analyst");
  await page.getByRole("listitem").filter({ hasText: "Financial Analyst" }).first().getByRole("button", { name: /add as target/i }).click();
  await expectText(page, /Matched|Partially matched|Missing|Not verifiable/i, 360_000);
});

test("Practice Center: start a category set, answer it, and review topic results", async ({ page }) => {
  test.setTimeout(480_000);
  await signIn(page, learner);
  await page.goto("/dashboard/practice");
  await expect(page.getByRole("heading", { name: /practice/i }).first()).toBeVisible();
  await expect(page.getByText(/never changes stage progress|does not (change|affect)|tracked separately/i).first()).toBeVisible();

  await page.locator("label").filter({ hasText: "By category" }).click();
  await expect(page.getByRole("radio", { name: /By category/i })).toBeChecked();
  await page.locator("#practice-category").selectOption({ label: "Finance" });
  await page.locator("#practice-count").fill("6");
  await page.getByRole("button", { name: /start practice/i }).click();
  await page.waitForURL(/\/assessments\/[^/]+$/, { timeout: 60_000 }); // ready at once: no AI wait

  await page.getByRole("button", { name: /begin assessment/i }).click();
  await expect(page.getByText(/Question 1/i).first()).toBeVisible({ timeout: 30_000 });
  await answerAttempt(page, (i) => (i < 4 ? "right" : "wrong"));
  await page.getByRole("button", { name: /submit/i }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /submit/i }).click();
  await page.waitForURL(/\/results/, { timeout: 120_000 });

  // Score breakdown and topic-wise results, with explanations after submission.
  await expect(page.getByText(/correct/i).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/unanswered/i).first()).toBeVisible();
  await expect(page.getByText(/performance by topic/i).first()).toBeVisible();
  await expect(page.getByText(/do(es)? not count|not count toward|practice/i).first()).toBeVisible();
  await expect(page.getByText(/explanation|why/i).first()).toBeVisible();

  // The set appears in practice history and on the overview.
  await page.goto("/dashboard/practice");
  await expect(page.getByRole("row").filter({ hasText: "Finance" }).first()).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByText(/practice activity/i).first()).toBeVisible();
});

test("practice never unlocks a stage", async ({ page }) => {
  await signIn(page, learner);
  await page.goto("/dashboard/assessments");
  await expect(page.getByText(/Pass .* to unlock/i).first()).toBeVisible(); // later stages remain locked after practice
});

test("learners cannot reach question-bank administration", async ({ page }) => {
  await signIn(page, learner);
  await page.goto("/admin/question-bank");
  await expect(page).toHaveURL(/\/dashboard/);
});

test.describe("administrator", () => {
  test("registers as the configured admin and sees the bank statistics", async ({ page }) => {
    await register(page, ADMIN_EMAIL, "E2E Admin");
    await completeOnboarding(page);
    await page.goto("/admin/question-bank");
    await expect(page.getByRole("heading", { name: /question bank/i }).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/600/).first()).toBeVisible();
    await expect(page.getByText(/Finance/).first()).toBeVisible();
  });

  test("creates a question, finds it, and rejects an invalid one with a clear reason", async ({ page }) => {
    await signIn(page, ADMIN_EMAIL);
    await page.goto("/admin/question-bank/new");
    const fill = async (opts: { options: string[]; text: string }) => {
      await page.getByLabel("Category").selectOption({ label: "Finance" });
      await page.getByLabel("Topic").selectOption({ index: 1 });
      await page.getByLabel("Question text").fill(opts.text);
      for (let i = 0; i < 4; i++) await page.getByLabel(`Option ${"ABCD"[i]}`, { exact: true }).fill(opts.options[i]);
      await page.getByLabel("Option A is correct").check();
      await page.getByLabel("Explanation").fill("Return on assets is net income divided by average total assets, so 90 divided by 900 gives ten percent.");
      await page.getByLabel("Skills").fill("roa");
    };
    await fill({ text: "A company reports net income of 90 and average total assets of 900. What is its return on assets (ROA)?", options: ["10%", "1%", "100%", "0.1%"] });
    await page.getByRole("button", { name: /create question/i }).click();
    await page.waitForURL(/\/admin\/question-bank\/[^/]+$/, { timeout: 60_000 });

    await page.goto("/admin/question-bank?q=return+on+assets+(ROA)");
    await expect(page.getByText(/return on assets \(ROA\)/).first()).toBeVisible();

    await page.goto("/admin/question-bank/new");
    await fill({ text: "A company reports net income of 70 and average total assets of 700. What is its return on assets (ROA)?", options: ["10%", "10%", "100%", "0.1%"] });
    await page.getByRole("button", { name: /create question/i }).click();
    await expect(page.getByText(/distinct/i).first()).toBeVisible({ timeout: 30_000 });
  });

  test("bulk import: dry run shows row errors, then only valid rows are imported", async ({ page }) => {
    await signIn(page, ADMIN_EMAIL);
    await page.goto("/admin/question-bank/import");
    const good = { category: "hr", subcategory: "hr-recruitment", difficulty: "beginner", kind: "concept", question: "Which document lists the duties and reporting line of a vacant position e2e?", options: ["Job description", "Offer letter", "Exit form", "Payslip"], correct: "A", explanation: "A job description sets out the purpose, duties and reporting line of a role and guides advertising and selection.", skills: "job-description", roles: "hr-officer" };
    const bad = { ...good, question: "Short?", correct: 9 };
    await page.getByLabel("Format").selectOption("json");
    await page.getByLabel("Or paste content").fill(JSON.stringify([good, bad]));
    await expect(page.getByRole("button", { name: /import valid rows/i })).toBeDisabled(); // a dry run is required first
    await page.getByRole("button", { name: /validate/i }).click();
    await expect(page.getByText(/validation result/i).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/correct/i).first()).toBeVisible();
    await page.getByRole("button", { name: /import valid rows/i }).click();
    await expect(page.getByText(/1 question was imported/i)).toBeVisible({ timeout: 60_000 });
  });

  test("quality and categories pages load with real data", async ({ page }) => {
    await signIn(page, ADMIN_EMAIL);
    await page.goto("/admin/question-bank/quality");
    await expect(page.getByText(/duplicate/i).first()).toBeVisible({ timeout: 90_000 });
    await page.goto("/admin/question-bank/categories");
    await expect(page.getByText(/Business Communication/).first()).toBeVisible();
  });
});
