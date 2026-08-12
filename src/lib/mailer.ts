import "server-only";
import nodemailer from "nodemailer";
import { getSettings, type MailConfig } from "@/lib/settings";

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

/** True once outgoing mail is configured, so the UI can explain instead of failing silently. */
export async function isMailConfigured(): Promise<boolean> {
  return (await getSettings()).mail !== null;
}

function transport(config: MailConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    // 465 is implicit TLS; 587 upgrades with STARTTLS.
    secure: config.port === 465,
    auth: { user: config.user, pass: config.password },
  });
}

/**
 * Sends through the business's own mailbox, so invoices arrive from the address
 * customers already correspond with. Credentials come from Settings, falling
 * back to the SMTP_* environment variables.
 */
export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachment[];
  replyTo?: string;
  fromName?: string;
}): Promise<void> {
  const { mail } = await getSettings();
  if (!mail) {
    throw new Error(
      "Email isn't set up yet. An admin can add the SMTP details under Settings → System."
    );
  }

  const from = opts.fromName
    ? `"${opts.fromName.replace(/"/g, "")}" <${mail.from}>`
    : mail.from;

  await transport(mail).sendMail({
    from,
    to: opts.to,
    replyTo: opts.replyTo,
    subject: opts.subject,
    text: opts.text,
    html: opts.html,
    attachments: opts.attachments,
  });
}

/**
 * Proves a set of credentials actually works, by sending a real message.
 * Takes the config explicitly so the settings screen can test values that
 * haven't been saved yet.
 */
export async function sendTestMail(config: MailConfig, to: string): Promise<void> {
  await transport(config).sendMail({
    from: config.from,
    to,
    subject: "Test email",
    text:
      "This is a test from your finance app.\n\n" +
      "If you're reading it, outgoing mail is working and invoices will send.",
  });
}
