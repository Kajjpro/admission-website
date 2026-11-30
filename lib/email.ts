import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { SITE_NAME, SITE_URL } from "./site";

/**
 * Email goes through any SMTP account: a school Gmail with an app password, Brevo, or Resend.
 * Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and EMAIL_FROM. Without them, emails are skipped
 * and everything still works in the app.
 */
export function emailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transport: Transporter | null = null;
function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT ?? 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

export interface Email {
  to: string;
  subject: string;
  /** Short paragraphs. Plain text; it's escaped. */
  lines: string[];
  button?: { label: string; href: string };
  footer?: string;
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function absoluteUrl(href: string) {
  return href.startsWith("http") ? href : `${SITE_URL}${href.startsWith("/") ? "" : "/"}${href}`;
}

function render(email: Email) {
  const button = email.button
    ? `<p style="margin:24px 0"><a href="${escape(absoluteUrl(email.button.href))}" style="background:#0f172a;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px;display:inline-block">${escape(email.button.label)}</a></p>`
    : "";
  const footer = email.footer ?? `You get these emails because you use ${SITE_NAME}. Change them in Settings: ${SITE_URL}/settings`;
  const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<p style="font-size:13px;font-weight:600;color:#64748b;margin:0 0 16px">${escape(SITE_NAME)}</p>
<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:24px">
${email.lines.map((l, i) => `<p style="margin:${i ? "12px" : "0"} 0 0;font-size:${i ? "14px" : "16px"};line-height:1.55;${i ? "color:#334155" : "font-weight:600"}">${escape(l).replace(/\n/g, "<br>")}</p>`).join("\n")}
${button}
</div>
<p style="font-size:12px;color:#94a3b8;margin:16px 4px 0;line-height:1.5">${escape(footer)}</p>
</div></body></html>`;
  const text = [...email.lines, email.button ? `${email.button.label}: ${absoluteUrl(email.button.href)}` : "", "", footer].filter((l, i, a) => l || a[i - 1]).join("\n\n");
  return { html, text };
}

/** Sends one email. Returns false when email isn't set up or sending failed. */
export async function sendEmail(email: Email): Promise<boolean> {
  if (!emailConfigured()) return false;
  const { html, text } = render(email);
  try {
    await getTransport().sendMail({
      from: process.env.EMAIL_FROM ?? `${SITE_NAME} <${process.env.SMTP_USER}>`,
      to: email.to,
      subject: email.subject,
      html,
      text,
    });
    return true;
  } catch (e) {
    console.error("[email] send failed:", e instanceof Error ? e.message : e);
    return false;
  }
}
