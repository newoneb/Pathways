// Email delivery (D-039). Providers, in order:
//  1. Gmail SMTP with an app password (GMAIL_USER + GMAIL_APP_PASSWORD): free, ~500 messages a day.
//  2. Resend's HTTP API (RESEND_API_KEY), kept for when a custom domain exists.
// With neither, outside production the link is logged and returned so local dev and e2e can follow it.
// Callers always learn whether a message really went out, so the UI never claims an email was sent when it wasn't.
import { e2eMode, isProduction } from "./env";

export type SendResult = { sent: boolean; devLink?: string; devCode?: string };
export type Mail = { to: string; subject: string; text: string };

export function emailConfigured(): boolean {
  return Boolean((process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) || process.env.RESEND_API_KEY);
}

type Transport = { sendMail: (m: { from: string; to: string; subject: string; text: string }) => Promise<unknown> };
const holder = globalThis as unknown as { __exitsMailer?: Transport };

async function gmail(): Promise<Transport> {
  if (!holder.__exitsMailer) {
    const nodemailer = await import("nodemailer");
    holder.__exitsMailer = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER, pass: (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "") },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    }) as Transport;
  }
  return holder.__exitsMailer;
}

/** Sends one plain-text email. Returns false (never throws) when no provider is set or delivery fails. */
export async function sendEmail(mail: Mail): Promise<boolean> {
  try {
    if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
      const from = process.env.EMAIL_FROM ?? `Aheadways <${process.env.GMAIL_USER}>`;
      await (await gmail()).sendMail({ from, ...mail });
      return true;
    }
    const key = process.env.RESEND_API_KEY;
    if (key) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        // Without EMAIL_FROM, Resend's test sender (it only delivers to the Resend account's own address).
        body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "Aheadways <onboarding@resend.dev>", ...mail }),
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok;
    }
  } catch (err) {
    console.error("[email] send failed:", (err as Error).message);
    return false;
  }
  if (isProduction() && !e2eMode()) console.warn("[email] no provider set (GMAIL_USER + GMAIL_APP_PASSWORD): email not sent");
  return false;
}

export async function sendMagicLink(to: string, link: string, purpose: "submission" | "login", code?: string): Promise<SendResult> {
  // The code (D-073) is for the browser that asked: a mail app may open the link in its own browser, or
  // on a phone when you asked on a laptop, and signing in there wouldn't sign you in where you started.
  const subject = purpose === "submission" ? "Verify your Aheadways submission" : code ? `Your Aheadways sign-in code: ${code}` : "Your Aheadways sign-in link";
  const intro = purpose === "submission" ? "Thanks for adding your path. Verify your email so it counts fully (this also signs you in):" : "Sign in to Aheadways:";
  const codeLine = code ? `\n\nOr type this code on the page where you asked for the link: ${code}` : "";
  const text = `${intro}\n\n${link}${codeLine}\n\n${code ? "The link and the code expire" : "This link expires"} in 30 minutes. If you didn't ask for it, ignore this email.\n\nAheadways never shows your email or your individual path to anyone.`;
  if (emailConfigured()) return { sent: await sendEmail({ to, subject, text }) };
  if (isProduction() && !e2eMode()) {
    console.warn("[email] no provider set: verification email not sent");
    return { sent: false };
  }
  console.info(`[email:dev] to=${to} ${link}${code ? ` code=${code}` : ""}`);
  return { sent: false, devLink: link, devCode: code };
}
