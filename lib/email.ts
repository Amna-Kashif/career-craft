import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";

const resend = env.email.resendKey ? new Resend(env.email.resendKey) : null;

export const emailConfigured = () => Boolean(resend);

function layout(title: string, body: string, cta?: { label: string; url: string }) {
  return `<!doctype html><html><body style="margin:0;background:#F7F5EF;font-family:Helvetica,Arial,sans-serif;color:#202823">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
    <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #DDDCD3;border-radius:10px">
      <tr><td style="padding:28px 32px 8px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#183D35;font-weight:700">CareerCraft AI</td></tr>
      <tr><td style="padding:0 32px;font-family:Georgia,serif;font-size:24px;line-height:1.2">${title}</td></tr>
      <tr><td style="padding:14px 32px 8px;font-size:15px;line-height:1.6;color:#3b4640">${body}</td></tr>
      ${cta ? `<tr><td style="padding:12px 32px 28px"><a href="${cta.url}" style="display:inline-block;background:#183D35;color:#F7F5EF;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;font-size:14px">${cta.label}</a></td></tr>` : `<tr><td style="padding:14px"></td></tr>`}
    </table>
    <p style="font-size:12px;color:#68736D;margin-top:16px">Build skills. Prove readiness. Get hired.</p>
  </td></tr></table></body></html>`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendEmail(opts: { to: string; subject: string; title: string; body: string; cta?: { label: string; url: string } }) {
  if (!resend) {
    // Without a Resend key, links are printed to the server console so local flows stay usable.
    if (!env.isProd) console.info(`[email:dev] To ${opts.to} — ${opts.subject}${opts.cta ? `\n  ${opts.cta.label}: ${opts.cta.url}` : ""}`);
    return { sent: false as const };
  }
  const { error } = await resend.emails.send({
    from: env.email.from,
    to: opts.to,
    subject: opts.subject,
    html: layout(esc(opts.title), esc(opts.body), opts.cta),
  });
  if (error) throw new Error(`Email delivery failed: ${error.message}`);
  return { sent: true as const };
}
