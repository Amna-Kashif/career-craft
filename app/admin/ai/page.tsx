import type { Metadata } from "next";
import { desc, gte, sql } from "drizzle-orm";
import { Activity } from "lucide-react";
import { ModelOverrideForm } from "@/components/admin/settings-forms";
import { SectionTitle, TableWrap, Td, Th, Tr, int, usd } from "@/components/admin/table";
import { DailyUsageChart, type DailyUsage } from "@/components/admin/usage-chart";
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { aiStatus } from "@/lib/ai/provider";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { aiGenerationLogs } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { getSetting } from "@/lib/settings";
import { pct } from "@/lib/utils";

export const metadata: Metadata = { title: "AI provider and usage" };

const DAY = 24 * 60 * 60 * 1000;
const nowMs = () => Date.now();
const PROVIDER_LABEL: Record<string, string> = { anthropic: "Anthropic", openai: "OpenAI", mock: "Mock (tests only)" };

function Configured({ ok, yes = "Configured", no = "Not configured" }: { ok: boolean; yes?: string; no?: string }) {
  return <Badge tone={ok ? "success" : "neutral"}>{ok ? yes : no}</Badge>;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold">{children}</dd>
    </div>
  );
}

export default async function AdminAiPage() {
  await requireAdmin();
  const now = nowMs();
  const since = (days: number) => new Date(now - days * DAY).toISOString();
  const d30 = new Date(now - 30 * DAY);
  const log = aiGenerationLogs;

  const windowed = (days: number) => ({
    calls: sql<number>`count(*) filter (where ${log.createdAt} >= ${since(days)}::timestamptz)::int`,
    errors: sql<number>`count(*) filter (where ${log.createdAt} >= ${since(days)}::timestamptz and ${log.status} = 'error')::int`,
    inputTokens: sql<number>`coalesce(sum(${log.inputTokens}) filter (where ${log.createdAt} >= ${since(days)}::timestamptz), 0)::float`,
    outputTokens: sql<number>`coalesce(sum(${log.outputTokens}) filter (where ${log.createdAt} >= ${since(days)}::timestamptz), 0)::float`,
    cost: sql<number>`coalesce(sum(${log.estimatedCostUsd}) filter (where ${log.createdAt} >= ${since(days)}::timestamptz), 0)::float`,
    latency: sql<number | null>`avg(${log.latencyMs}) filter (where ${log.createdAt} >= ${since(days)}::timestamptz and ${log.status} = 'ok')::float`,
  });

  const day = sql<string>`to_char(${log.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  // Key material never leaves this function: only booleans derived from it are rendered.
  const [overrides, [w1], [w7], [w30], daily, byTask] = await Promise.all([
    getSetting("aiOverrides"),
    db.select(windowed(1)).from(log).where(gte(log.createdAt, d30)),
    db.select(windowed(7)).from(log).where(gte(log.createdAt, d30)),
    db.select(windowed(30)).from(log).where(gte(log.createdAt, d30)),
    db
      .select({ date: day, calls: sql<number>`count(*)::int`, errors: sql<number>`count(*) filter (where ${log.status} = 'error')::int`, cost: sql<number>`coalesce(sum(${log.estimatedCostUsd}), 0)::float` })
      .from(log)
      .where(gte(log.createdAt, d30))
      .groupBy(day)
      .orderBy(day),
    db
      .select({
        task: log.task,
        calls: sql<number>`count(*)::int`,
        errors: sql<number>`count(*) filter (where ${log.status} = 'error')::int`,
        inputTokens: sql<number>`coalesce(sum(${log.inputTokens}), 0)::float`,
        outputTokens: sql<number>`coalesce(sum(${log.outputTokens}), 0)::float`,
        cost: sql<number>`coalesce(sum(${log.estimatedCostUsd}), 0)::float`,
        latency: sql<number | null>`avg(${log.latencyMs}) filter (where ${log.status} = 'ok')::float`,
      })
      .from(log)
      .where(gte(log.createdAt, d30))
      .groupBy(log.task)
      .orderBy(desc(sql`count(*)`)),
  ]);

  const status = aiStatus();
  const ai = env.ai;
  const keys = { anthropic: Boolean(ai.anthropicKey), openai: Boolean(ai.openaiKey) };
  const fallback = ai.fallbackProvider && ai.fallbackProvider !== "mock" && ai.fallbackProvider !== ai.provider ? ai.fallbackProvider : null;
  const fallbackUsable = fallback ? keys[fallback] : false;
  const embeddingsEnabled = Boolean(ai.embeddingModel && keys.openai);

  // Fill the 30-day series so days without calls show as zero rather than disappearing.
  const series: DailyUsage[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now - i * DAY);
    const date = d.toISOString().slice(0, 10);
    const row = daily.find((x) => x.date === date);
    series.push({ date, label: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(d), calls: row?.calls ?? 0, errors: row?.errors ?? 0, cost: row?.cost ?? 0 });
  }

  const windows = [
    { label: "Last 24 hours", w: w1 },
    { label: "Last 7 days", w: w7 },
    { label: "Last 30 days", w: w30 },
  ];

  return (
    <>
      <PageHeader eyebrow="Administration" title="AI provider and usage" description="Which AI provider the platform is using, whether it is configured, and how much it has been used." />

      {!status.configured && (
        <Alert tone="warning" title="No AI provider is configured" className="mb-6">
          CV analysis, question generation, grading of written answers, the coach and the interview studio are unavailable until ANTHROPIC_API_KEY or OPENAI_API_KEY is set in the deployment environment. Users see a clear message instead of generated content.
        </Alert>
      )}
      {status.mock && (
        <Alert tone="warning" title="The mock provider is active" className="mb-6">
          AI_PROVIDER is set to mock, which returns deterministic test output and is refused in production builds. Do not use it with real users.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Provider</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              <Row label="Active provider">{status.provider ? (PROVIDER_LABEL[status.provider] ?? status.provider) : "None"}</Row>
              <Row label="Default model (environment)">{ai.model ? <span className="font-mono text-[13px]">{ai.model}</span> : "Provider default"}</Row>
              <Row label="Model override (admin setting)">{overrides.model ? <span className="font-mono text-[13px]">{overrides.model}</span> : "None"}</Row>
              <Row label="Anthropic API key">
                <Configured ok={keys.anthropic} />
              </Row>
              <Row label="OpenAI API key">
                <Configured ok={keys.openai} />
              </Row>
              <Row label="Fallback provider">
                {fallback ? (
                  <span className="flex items-center gap-2">
                    {PROVIDER_LABEL[fallback] ?? fallback}
                    {ai.fallbackModel && <span className="font-mono text-[13px] font-normal text-muted-foreground">{ai.fallbackModel}</span>}
                    <Configured ok={fallbackUsable} yes="Key configured" no="Key not configured" />
                  </span>
                ) : (
                  "None"
                )}
              </Row>
              <Row label="Request timeout">
                <span className="tnum">{Math.round(ai.timeoutMs / 1000)} seconds</span>
              </Row>
              <Row label="OCR for scanned CVs">
                <Configured ok={ai.ocr && status.configured && !status.mock} yes="Enabled" no="Disabled" />
              </Row>
              <Row label="Embeddings for duplicate detection">
                <Configured ok={embeddingsEnabled} yes="Enabled" no="Disabled" />
              </Row>
              <Row label="Cost basis (per million tokens)">
                <span className="tnum">
                  {usd(ai.inputCostPerMTok)} input · {usd(ai.outputCostPerMTok)} output
                </span>
              </Row>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">Key values are never displayed. Only whether each key is present in the server environment is shown.</p>
          </CardContent>
        </Card>

        <div>
          <SectionTitle title="Model" description="Switch the model for the active provider without redeploying." />
          <ModelOverrideForm initial={overrides.model ?? ""} environmentDefault={ai.model ?? null} />
        </div>
      </div>

      <section className="mt-10">
        <SectionTitle title="Usage" description="From the AI generation log. Costs are estimates based on the configured per-token prices, not invoices from the provider." />
        <TableWrap label="AI usage totals by period">
          <thead>
            <tr>
              <Th>Period</Th>
              <Th className="text-right">Calls</Th>
              <Th className="text-right">Input tokens</Th>
              <Th className="text-right">Output tokens</Th>
              <Th className="text-right">Estimated cost</Th>
              <Th className="text-right">Error rate</Th>
              <Th className="text-right">Average latency</Th>
            </tr>
          </thead>
          <tbody>
            {windows.map(({ label, w }) => (
              <Tr key={label}>
                <Td className="font-semibold">{label}</Td>
                <Td className="tnum text-right">{int(w.calls)}</Td>
                <Td className="tnum text-right">{int(w.inputTokens)}</Td>
                <Td className="tnum text-right">{int(w.outputTokens)}</Td>
                <Td className="tnum text-right">{usd(w.cost)}</Td>
                <Td className="tnum text-right">{w.calls ? pct((w.errors / w.calls) * 100, 1) : "—"}</Td>
                <Td className="tnum text-right">{w.latency === null ? "—" : `${(w.latency / 1000).toFixed(1)} s`}</Td>
              </Tr>
            ))}
          </tbody>
        </TableWrap>
      </section>

      {w30.calls === 0 ? (
        <EmptyState className="mt-6" icon={Activity} title="No AI calls in the last 30 days" description="Daily charts and the per-task breakdown appear once the platform has made AI requests." />
      ) : (
        <>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Calls per day · 30 days</CardTitle>
              </CardHeader>
              <CardContent>
                <DailyUsageChart data={series} measure="calls" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Estimated cost per day · 30 days</CardTitle>
              </CardHeader>
              <CardContent>
                <DailyUsageChart data={series} measure="cost" />
              </CardContent>
            </Card>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Days are in UTC.</p>

          <section className="mt-8">
            <SectionTitle title="By task · 30 days" />
            <TableWrap label="AI usage by task over the last 30 days">
              <thead>
                <tr>
                  <Th>Task</Th>
                  <Th className="text-right">Calls</Th>
                  <Th className="text-right">Input tokens</Th>
                  <Th className="text-right">Output tokens</Th>
                  <Th className="text-right">Estimated cost</Th>
                  <Th className="text-right">Error rate</Th>
                  <Th className="text-right">Average latency</Th>
                </tr>
              </thead>
              <tbody>
                {byTask.map((t) => (
                  <Tr key={t.task}>
                    <Td className="font-mono text-[13px]">{t.task}</Td>
                    <Td className="tnum text-right">{int(t.calls)}</Td>
                    <Td className="tnum text-right">{int(t.inputTokens)}</Td>
                    <Td className="tnum text-right">{int(t.outputTokens)}</Td>
                    <Td className="tnum text-right">{usd(t.cost)}</Td>
                    <Td className="tnum text-right">{pct((t.errors / t.calls) * 100, 1)}</Td>
                    <Td className="tnum text-right">{t.latency === null ? "—" : `${(t.latency / 1000).toFixed(1)} s`}</Td>
                  </Tr>
                ))}
              </tbody>
            </TableWrap>
          </section>
        </>
      )}
    </>
  );
}
