"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { toast } from "sonner";
import { SectionTitle, TableWrap, Td, Th, Tr } from "@/components/admin/table";
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/form";
import { importQuestionsAction } from "@/lib/actions/admin-bank";
import type { ImportRowReport } from "@/lib/services/question-bank-admin";

type Format = "json" | "csv";
type Report = { rows: ImportRowReport[]; summary: { total: number; valid: number; invalid: number; inserted: number; dryRun: boolean } };

const CSV_HEADER = "category,subcategory,difficulty,kind,question,context,option_a,option_b,option_c,option_d,correct,explanation,skills,roles,marks,seconds";

const EXAMPLE = {
  category: "excel-office",
  subcategory: "excel-formulas",
  difficulty: "beginner",
  kind: "concept",
  question: "Which function counts the cells in a range that meet a single condition?",
  context: "",
  options: ["COUNTIF", "COUNTA", "SUMPRODUCT", "SUBTOTAL"],
  correct: "A",
  explanation: "COUNTIF counts cells that meet one criterion. COUNTA counts non-empty cells without testing a condition, and COUNTIFS is used for several conditions.",
  skills: ["countif"],
  roles: ["data-analyst"],
};

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function csvTemplate() {
  const e = EXAMPLE;
  const row = [e.category, e.subcategory, e.difficulty, e.kind, e.question, e.context, ...e.options, e.correct, e.explanation, e.skills.join(";"), e.roles.join(";"), "", ""].map(csvCell).join(",");
  return `${CSV_HEADER}\n${row}\n`;
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BankImport({ limits }: { limits: { maxRows: number; maxBytes: number } }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [format, setFormat] = useState<Format>("csv");
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [validated, setValidated] = useState<{ content: string; format: Format; report: Report } | null>(null);
  const [inserted, setInserted] = useState<Report | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = validated && validated.content === content && validated.format === format ? validated.report : null;
  const canImport = Boolean(current && current.summary.valid > 0 && !inserted);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > limits.maxBytes) {
      setError(`That file is ${(file.size / 1_000_000).toFixed(1)} MB. The limit is ${(limits.maxBytes / 1_000_000).toFixed(0)} MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setContent(String(reader.result ?? ""));
      setFileName(file.name);
      setError(null);
      setInserted(null);
      if (/\.json$/i.test(file.name)) setFormat("json");
      else if (/\.csv$/i.test(file.name)) setFormat("csv");
    };
    reader.onerror = () => setError("That file could not be read.");
    reader.readAsText(file);
  };

  const run = async (dryRun: boolean) => {
    setError(null);
    if (dryRun) setChecking(true);
    else setImporting(true);
    try {
      const res = await importQuestionsAction({ format, content, dryRun });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (dryRun) {
        setValidated({ content, format, report: res.data });
        setInserted(null);
      } else {
        setInserted(res.data);
        toast.success(`${res.data.summary.inserted} ${res.data.summary.inserted === 1 ? "question" : "questions"} imported.`);
      }
    } catch {
      setError("The request did not reach the server. Check your connection and try again.");
    } finally {
      setChecking(false);
      setImporting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>1. Add your questions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
              <Field label="Format" htmlFor="imp-format">
                <Select
                  id="imp-format"
                  value={format}
                  onChange={(e) => {
                    setFormat(e.target.value as Format);
                    setInserted(null);
                  }}
                >
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </Select>
              </Field>
              <Field label="File" htmlFor="imp-file" hint={fileName ? `Loaded: ${fileName}` : "Choose a .csv or .json file, or paste below."}>
                <input
                  ref={fileRef}
                  id="imp-file"
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={(e) => {
                    onFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="block w-full text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded-md file:border file:border-input file:bg-transparent file:px-4 file:text-sm file:font-semibold hover:file:bg-accent"
                />
              </Field>
            </div>
            <Field label="Or paste content" htmlFor="imp-content" hint={`Up to ${limits.maxRows.toLocaleString("en-GB")} questions and ${(limits.maxBytes / 1_000_000).toFixed(0)} MB per import.`}>
              <Textarea
                id="imp-content"
                value={content}
                rows={10}
                spellCheck={false}
                className="font-mono text-xs"
                onChange={(e) => {
                  setContent(e.target.value);
                  setFileName(null);
                  setInserted(null);
                }}
                placeholder={format === "csv" ? CSV_HEADER : '[ { "category": "excel-office", ... } ]'}
              />
            </Field>
            {error && <Alert tone="danger">{error}</Alert>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => run(true)} loading={checking} disabled={!content.trim() || importing}>
                Validate (dry run)
              </Button>
              <Button variant="gold" onClick={() => run(false)} loading={importing} disabled={!canImport || checking}>
                <FileUp aria-hidden /> Import valid rows
              </Button>
              {content && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setContent("");
                    setFileName(null);
                    setValidated(null);
                    setInserted(null);
                    setError(null);
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Nothing is saved by the dry run. Importing is only enabled after the same content has been validated with at least one valid row; invalid rows are skipped and never inserted.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Accepted format</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">Every question is checked against the authoring rules (lengths, four distinct options, one correct answer, no duplicates of existing questions).</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              <dt className="font-mono font-semibold">category</dt>
              <dd className="text-muted-foreground">Category slug, for example excel-office (see Categories).</dd>
              <dt className="font-mono font-semibold">subcategory</dt>
              <dd className="text-muted-foreground">Topic slug belonging to that category.</dd>
              <dt className="font-mono font-semibold">difficulty</dt>
              <dd className="text-muted-foreground">beginner, intermediate or advanced.</dd>
              <dt className="font-mono font-semibold">kind</dt>
              <dd className="text-muted-foreground">concept, calculation, scenario, case or interview. A case needs context.</dd>
              <dt className="font-mono font-semibold">question, context</dt>
              <dd className="text-muted-foreground">Question text (25 to 450 characters) and optional context.</dd>
              <dt className="font-mono font-semibold">option_a to option_d</dt>
              <dd className="text-muted-foreground">Four distinct options. In JSON use an options array.</dd>
              <dt className="font-mono font-semibold">correct</dt>
              <dd className="text-muted-foreground">A, B, C or D.</dd>
              <dt className="font-mono font-semibold">explanation</dt>
              <dd className="text-muted-foreground">Why the answer is right (40 to 700 characters).</dd>
              <dt className="font-mono font-semibold">skills, roles</dt>
              <dd className="text-muted-foreground">Separated by semicolons. Roles are job-role slugs.</dd>
              <dt className="font-mono font-semibold">marks, seconds</dt>
              <dd className="text-muted-foreground">Optional. Blank uses the level default.</dd>
            </dl>
            <p className="text-xs text-muted-foreground">
              CSV columns, in order: <span className="font-mono break-all">{CSV_HEADER}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => download("question-bank-template.csv", csvTemplate(), "text/csv;charset=utf-8")}>
                <Download aria-hidden /> CSV template
              </Button>
              <Button size="sm" variant="outline" onClick={() => download("question-bank-example.json", `${JSON.stringify([EXAMPLE], null, 2)}\n`, "application/json")}>
                <Download aria-hidden /> JSON example
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Role slugs are listed on the <Link href="/admin/roles" className="text-primary underline">Role library</Link> page; category and topic slugs on <Link href="/admin/question-bank/categories" className="text-primary underline">Categories</Link>.
            </p>
          </CardContent>
        </Card>
      </div>

      {inserted && (
        <Alert tone="success" title={`${inserted.summary.inserted} ${inserted.summary.inserted === 1 ? "question was" : "questions were"} imported`}>
          {inserted.summary.invalid > 0 ? `${inserted.summary.invalid} invalid ${inserted.summary.invalid === 1 ? "row was" : "rows were"} skipped. ` : ""}
          <Link href="/admin/question-bank?source=import">View imported questions</Link>
        </Alert>
      )}

      {current && (
        <section>
          <SectionTitle title="2. Validation result" description="Review every row. Fix problems in your file and validate again, or import just the valid rows." />
          <div className="mb-4 flex flex-wrap gap-3">
            <Badge tone="outline">Total {current.summary.total}</Badge>
            <Badge tone="success">Valid {current.summary.valid}</Badge>
            <Badge tone={current.summary.invalid ? "danger" : "neutral"}>Invalid {current.summary.invalid}</Badge>
          </div>
          <TableWrap label="Import validation by row">
            <thead>
              <tr>
                <Th className="text-right">Row</Th>
                <Th>Status</Th>
                <Th>Category / topic</Th>
                <Th>Question</Th>
                <Th>Messages</Th>
              </tr>
            </thead>
            <tbody>
              {current.rows.map((r) => (
                <Tr key={r.index}>
                  <Td className="tnum text-right">{r.index}</Td>
                  <Td>
                    <Badge tone={r.ok ? "success" : "danger"}>{r.ok ? "OK" : "Error"}</Badge>
                  </Td>
                  <Td className="text-xs">
                    {r.category || "—"}
                    <br />
                    <span className="text-muted-foreground">{r.subcategory || "—"}</span>
                  </Td>
                  <Td className="max-w-xs text-xs">{r.question || "—"}</Td>
                  <Td className="text-xs">
                    {r.errors.length === 0 && r.warnings.length === 0 && <span className="text-muted-foreground">No issues.</span>}
                    {r.errors.length > 0 && (
                      <ul className="list-disc pl-4 text-destructive">
                        {r.errors.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    )}
                    {r.warnings.length > 0 && (
                      <ul className="list-disc pl-4 text-warning">
                        {r.warnings.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </TableWrap>
        </section>
      )}
    </div>
  );
}
