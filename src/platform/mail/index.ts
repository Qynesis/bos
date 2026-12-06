import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null | undefined;

function getTransport(): Transporter | null {
  if (transporter !== undefined) return transporter;
  const host = process.env.SMTP_HOST;
  if (!host) {
    transporter = null;
    return null;
  }
  transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

export type MailInput = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
};

/** Sends an email. Without SMTP settings it logs instead (development without Mailpit). Never throws. */
export async function sendMail(input: MailInput): Promise<boolean> {
  const t = getTransport();
  if (!t) {
    console.info(`[mail] (no SMTP) to=${String(input.to)} subject=${input.subject}`);
    return false;
  }
  try {
    await t.sendMail({ from: process.env.SMTP_FROM ?? "Qynesis BOS <bos@qynesis.com>", ...input, text: input.text ?? stripHtml(input.html) });
    return true;
  } catch (e) {
    console.error("[mail] send failed", e);
    return false;
  }
}

function stripHtml(html: string) {
  return html.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain, readable transactional email: a paragraph, one button, an optional footnote. */
export function actionEmail(input: { intro: string; action?: { label: string; url: string }; outro?: string; heading?: string }) {
  const button = input.action
    ? `<p style="margin:28px 0"><a href="${esc(input.action.url)}" style="background:#1D9BF0;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600;display:inline-block">${esc(input.action.label)}</a></p>
       <p style="color:#536471;font-size:13px">Or open this link: <br><a href="${esc(input.action.url)}" style="color:#1D9BF0;word-break:break-all">${esc(input.action.url)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#F7F9F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#0F1419">
  <div style="max-width:520px;margin:0 auto;padding:32px 20px">
    <div style="background:#fff;border-radius:16px;padding:32px;border:1px solid #EFF3F4">
      <p style="font-weight:700;font-size:15px;margin:0 0 24px">Qynesis BOS</p>
      ${input.heading ? `<h1 style="font-size:22px;margin:0 0 12px">${esc(input.heading)}</h1>` : ""}
      <p style="font-size:15px;line-height:1.5;margin:0">${esc(input.intro).replace(/\n/g, "<br>")}</p>
      ${button}
      ${input.outro ? `<p style="color:#536471;font-size:13px;line-height:1.5;margin-top:24px">${esc(input.outro)}</p>` : ""}
    </div>
  </div></body></html>`;
}
