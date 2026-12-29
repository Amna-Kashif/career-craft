import { cn } from "@/lib/utils";

type Part = { text: string; changed: boolean };

/** Word-level diff (longest common subsequence). Returns the tokens of each side with changed runs marked. */
export function wordDiff(before: string, after: string): { before: Part[]; after: Part[] } {
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  // Guard against pathological sizes; CV fields are capped well below this.
  if (a.length * b.length > 400_000) return { before: [{ text: before, changed: true }], after: [{ text: after, changed: true }] };
  const w = b.length + 1;
  const lcs = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * w + j] = a[i] === b[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
  }
  const outA: Part[] = [];
  const outB: Part[] = [];
  const add = (out: Part[], text: string, changed: boolean) => {
    const last = out[out.length - 1];
    // Whitespace between two changed words joins the run so highlights read as phrases.
    if (last && (last.changed === changed || (!text.trim() && last.changed))) last.text += text;
    else out.push({ text, changed });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      add(outA, a[i], false);
      add(outB, b[j], false);
      i++;
      j++;
    } else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) add(outA, a[i++], true);
    else add(outB, b[j++], true);
  }
  while (i < a.length) add(outA, a[i++], true);
  while (j < b.length) add(outB, b[j++], true);
  return { before: outA, after: outB };
}

export function DiffText({ parts, side }: { parts: Part[]; side: "before" | "after" }) {
  return (
    <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
      {parts.map((p, i) =>
        p.changed && p.text.trim() ? (
          side === "before" ? (
            <del key={i} className={cn("rounded-[3px] bg-destructive-soft px-0.5 text-destructive decoration-destructive/60")}>
              {p.text}
            </del>
          ) : (
            <ins key={i} className="rounded-[3px] bg-success/15 px-0.5 font-medium text-success no-underline">
              {p.text}
            </ins>
          )
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}
