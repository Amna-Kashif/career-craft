import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BankImport } from "@/components/admin/bank-import";
import { PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { IMPORT_LIMITS } from "@/lib/services/question-bank-admin";

export const metadata: Metadata = { title: "Import questions" };

export default async function BankImportPage() {
  await requireAdmin();
  return (
    <>
      <Link href="/admin/question-bank" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden /> Question bank
      </Link>
      <PageHeader eyebrow="Question bank" title="Bulk import" description="Add many questions from a CSV or JSON file. Always validate first: the dry run shows exactly which rows would be accepted." />
      <BankImport limits={IMPORT_LIMITS} />
    </>
  );
}
