import { expect, test, type Page } from "@playwright/test";
import { completeOnboarding, register, uniqueEmail } from "./fixtures";

/** Runs on the desktop, tablet and mobile projects (see playwright.config.ts). */

async function noHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} should not scroll horizontally`).toBeLessThanOrEqual(1);
}

test("public pages fit the viewport", async ({ page }) => {
  for (const path of ["/", "/sign-in", "/sign-up", "/forgot-password"]) {
    await page.goto(path);
    await expect(page.locator("main, form").first()).toBeVisible();
    await noHorizontalOverflow(page, path);
  }
});

test("mobile navigation opens and closes on the landing page", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Hamburger menu only exists on small screens");
  await page.goto("/");
  await page.getByRole("button", { name: /menu/i }).click();
  await expect(page.getByRole("link", { name: "How It Works" }).last()).toBeVisible();
});

test("dashboard pages adapt to the viewport", async ({ page }) => {
  await register(page, uniqueEmail("resp"));
  await completeOnboarding(page);
  for (const path of ["/dashboard", "/dashboard/cvs", "/dashboard/targets", "/dashboard/assessments", "/dashboard/readiness", "/dashboard/skill-gaps", "/dashboard/settings"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await noHorizontalOverflow(page, path);
  }
  await page.goto("/dashboard");
  // The fixed sidebar appears from 1024px; narrower screens (phones, tablets) use the drawer.
  if ((page.viewportSize()?.width ?? 1440) < 1024) {
    await page.getByRole("button", { name: /open navigation/i }).click();
    await expect(page.getByRole("navigation", { name: "Dashboard" }).last()).toBeVisible();
  } else {
    await expect(page.getByRole("navigation", { name: "Dashboard" })).toBeVisible();
  }
});
