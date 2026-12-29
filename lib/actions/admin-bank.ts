"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { UserFacingError } from "@/lib/cv/extract";
import {
  createCategory,
  createSubcategory,
  deleteBankQuestion,
  importQuestions,
  IMPORT_LIMITS,
  saveBankQuestion,
  setBankQuestionActive,
  updateCategory,
  updateSubcategory,
  type QuestionForm,
} from "@/lib/services/question-bank-admin";
import { adminAction } from "./run";

/* Every export is wrapped in adminAction: the session and admin role are re-verified on the server for each call. */

const idSchema = z.string().trim().min(1).max(80);
const textSchema = z.string().max(2000, "Keep this under 2,000 characters.");

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new UserFacingError(issue?.message && issue.message !== "Invalid input" ? issue.message : "Check the values and try again.");
  }
  return r.data;
}

const refresh = () => revalidatePath("/admin/question-bank", "layout");

export async function saveBankQuestionAction(form: QuestionForm) {
  return adminAction("bank.question.save", async (admin) => {
    if (!form || typeof form !== "object") throw new UserFacingError("Check the question form and try again.");
    if (form.id !== undefined) parse(idSchema, form.id);
    const res = await saveBankQuestion(admin.id, form);
    refresh();
    return res;
  });
}

export async function setBankQuestionActiveAction(questionId: string, active: boolean) {
  return adminAction("bank.question.active", async (admin) => {
    await setBankQuestionActive(admin.id, parse(idSchema, questionId), parse(z.boolean(), active));
    refresh();
  });
}

export async function deleteBankQuestionAction(questionId: string) {
  return adminAction("bank.question.delete", async (admin) => {
    await deleteBankQuestion(admin.id, parse(idSchema, questionId));
    refresh();
  });
}

const keywordsSchema = z.string().max(1500, "Keep the keywords under 1,500 characters.");
const nameSchema = z.string().trim().min(2, "Enter at least 2 characters.").max(120, "Keep the name under 120 characters.");

export async function createCategoryAction(input: { name: string; description: string; keywords: string }) {
  return adminAction("bank.category.create", async (admin) => {
    const data = parse(z.object({ name: nameSchema, description: textSchema, keywords: keywordsSchema }), input);
    const id = await createCategory(admin.id, data);
    refresh();
    return { id };
  });
}

export async function updateCategoryAction(categoryId: string, input: { name: string; description: string; keywords: string; isActive: boolean }) {
  return adminAction("bank.category.update", async (admin) => {
    const data = parse(z.object({ name: nameSchema, description: textSchema, keywords: keywordsSchema, isActive: z.boolean() }), input);
    await updateCategory(admin.id, parse(idSchema, categoryId), data);
    refresh();
  });
}

export async function createSubcategoryAction(input: { categorySlug: string; name: string; keywords: string }) {
  return adminAction("bank.subcategory.create", async (admin) => {
    const data = parse(z.object({ categorySlug: idSchema, name: nameSchema, keywords: keywordsSchema }), input);
    const id = await createSubcategory(admin.id, data);
    refresh();
    return { id };
  });
}

export async function updateSubcategoryAction(subcategoryId: string, input: { name: string; keywords: string; isActive: boolean }) {
  return adminAction("bank.subcategory.update", async (admin) => {
    const data = parse(z.object({ name: nameSchema, keywords: keywordsSchema, isActive: z.boolean() }), input);
    await updateSubcategory(admin.id, parse(idSchema, subcategoryId), data);
    refresh();
  });
}

/** Validates (dryRun true) or imports (dryRun false) questions. The content arrives as text read in the browser. */
export async function importQuestionsAction(input: { format: "json" | "csv"; content: string; dryRun: boolean }) {
  return adminAction("bank.import", async (admin) => {
    const data = parse(z.object({ format: z.enum(["json", "csv"]), content: z.string().min(1, "Choose a file or paste some content first.").max(IMPORT_LIMITS.maxBytes, "That file is too large (2 MB maximum)."), dryRun: z.boolean() }), input);
    const res = await importQuestions(admin.id, data);
    if (!data.dryRun) refresh();
    return res;
  });
}
