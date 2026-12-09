import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type { Tx, Db } from "@/platform/db";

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
    // Fail fast instead of holding a request (or the cron) for minutes when the relay is down.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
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

export const mailConfigured = () => Boolean(process.env.SMTP_HOST);

/**
 * Sends now and throws when the relay refuses or is unreachable (the outbox then retries).
 * Without SMTP settings it only logs, so development without Mailpit doesn't pile up retries.
 */
export async function deliverMail(input: MailInput): Promise<void> {
  const t = getTransport();
  if (!t) {
    console.info(`[mail] (no SMTP) to=${String(input.to)} subject=${input.subject}`);
    return;
  }
  await t.sendMail({ from: process.env.SMTP_FROM ?? "Qynesis BOS <bos@qynesis.com>", ...input, text: input.text ?? stripHtml(input.html) });
}

/** Sends now and reports success instead of throwing. For sends the person waits on (e.g. emailing a PDF). */
export async function sendMail(input: MailInput): Promise<boolean> {
  if (!getTransport()) {
    console.info(`[mail] (no SMTP) to=${String(input.to)} subject=${input.subject}`);
    return false;
  }
  try {
    await deliverMail(input);
    return true;
  } catch (e) {
    console.error("[mail] send failed", e);
    return false;
  }
}

/**
 * Queues an email in the outbox: written with the caller's transaction (or straight away), sent by the dispatcher,
 * retried with back-off when the relay is down. Call dispatchSoon() after the transaction commits.
 */
export async function queueMail(tx: Tx | Db, input: { to: string; subject: string; html: string; text?: string }) {
  await tx.outboxEvent.create({ data: { type: "mail.send", payload: input } });
}

/** Checks the relay accepts a connection and login (Settings → System). */
export async function verifyMail(): Promise<{ ok: boolean; error?: string }> {
  const t = getTransport();
  if (!t) return { ok: false, error: "No mail server is set (SMTP_HOST)." };
  try {
    await t.verify();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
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
