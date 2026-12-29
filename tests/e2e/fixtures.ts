import fs from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

export const PASSWORD = "e2e-password-12345";

export function uniqueEmail(tag = "user") {
  return `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
}

const CV_LINES = [
  "Entry-level finance graduate seeking a Financial Analyst role.",
  "Skills: Excel, SQL, Budgeting, Forecasting, Communication, Teamwork",
  "Education",
  "Bachelor of Business Administration, Finance",
  "Experience",
  "Finance Intern at a manufacturing company",
  "- Prepared monthly variance reports in Excel for the finance manager",
  "- Reconciled supplier statements and flagged discrepancies",
  "Languages: English",
];

export async function writeCvPdf(name = "e2e-cv.pdf", lines = CV_LINES) {
  const dir = path.resolve(".data/e2e-files");
  fs.mkdirSync(dir, { recursive: true });
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  lines.forEach((l, i) => page.drawText(l, { x: 40, y: 760 - i * 20, size: 11, font }));
  const file = path.join(dir, name);
  fs.writeFileSync(file, await pdf.save());
  return file;
}

export function writeBadFile(name = "not-a-cv.exe") {
  const dir = path.resolve(".data/e2e-files");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, "MZ this is not a document");
  return file;
}

export async function register(page: Page, email: string, name = "E2E Candidate") {
  await page.goto("/sign-up");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/onboarding/);
}

export async function completeOnboarding(page: Page) {
  await page.locator("label").filter({ hasText: "Fresh graduate" }).click();
  await expect(page.getByRole("radio", { name: "Fresh graduate" })).toBeChecked();
  await page.getByRole("button", { name: /continue/i }).click();
  await page.getByRole("button", { name: /continue/i }).click();
  await page.getByRole("button", { name: /finish setup/i }).click();
  await page.waitForURL(/\/dashboard\/cvs/);
}

export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/dashboard|\/onboarding/);
}

/** Serial-test helper: waits for a visible text without failing the whole suite on a slow AI step. */
export async function expectText(page: Page, text: string | RegExp, timeout = 90_000) {
  await expect(page.getByText(text).first()).toBeVisible({ timeout });
}
