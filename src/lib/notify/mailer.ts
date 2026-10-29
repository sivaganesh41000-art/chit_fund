import "server-only";
import nodemailer from "nodemailer";
import { BUSINESS_NAME } from "@/lib/receipt";
import type { EmailContent } from "./emails";

export interface Mailer {
  /** The Gmail address mail is sent from. */
  readonly from: string;
  send(to: string[], content: EmailContent): Promise<void>;
}

/** Tests swap in a fake; `undefined` means "use Gmail from the environment". */
let override: Mailer | null | undefined;
export function setMailer(mailer: Mailer | null | undefined) {
  override = mailer;
}

let gmail: { key: string; mailer: Mailer } | undefined;

/**
 * Gmail through Nodemailer, using GMAIL_USER and a Google App Password
 * (GMAIL_APP_PASSWORD; spaces as Google shows it are fine). Null when not set up.
 */
export function getMailer(): Mailer | null {
  if (override !== undefined) return override;
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  if (!user || !pass) return null;

  const key = `${user}:${pass}`;
  if (gmail?.key !== key) {
    // A small pool reuses one login for the whole daily run instead of one per email.
    const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass }, pool: true, maxConnections: 3 });
    gmail = {
      key,
      mailer: {
        from: user,
        async send(to, { subject, html, text }) {
          await transport.sendMail({ from: { name: BUSINESS_NAME, address: user }, to, subject, html, text });
        },
      },
    };
  }
  return gmail.mailer;
}

/** A sending error as a short, safe sentence (never echoes credentials). */
export function describeSendError(error: unknown) {
  const e = error as { code?: string; responseCode?: number; message?: string };
  if (e.code === "EAUTH" || e.responseCode === 535) {
    return "Gmail rejected the login. Check GMAIL_USER and that GMAIL_APP_PASSWORD is an App Password (not your normal password).";
  }
  if (e.code === "ECONNECTION" || e.code === "ETIMEDOUT" || e.code === "ESOCKET" || e.code === "EDNS") {
    return "Couldn't reach Gmail. Check the internet connection and try again.";
  }
  if (e.responseCode === 550 || e.responseCode === 553) return "Gmail refused a recipient address.";
  return e.message ? e.message.slice(0, 200) : "Sending failed";
}
