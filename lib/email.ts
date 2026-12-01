// Magic-link delivery. With RESEND_API_KEY set, sends through Resend's HTTP API (no SDK dependency).
// Otherwise, outside production, the link is logged and returned so local dev and e2e can follow it.
import { e2eMode, isProduction } from "./env";

export type SendResult = { sent: boolean; devLink?: string };

export async function sendMagicLink(to: string, link: string, purpose: "submission" | "login"): Promise<SendResult> {
  const subject = purpose === "submission" ? "Verify your Exits submission" : "Your Exits sign-in link";
  const text = `${purpose === "submission" ? "Thanks for adding your path. Verify your email so it counts fully:" : "Sign in to Exits:"}\n\n${link}\n\nThis link expires in 30 minutes. If you didn't ask for it, ignore this email.`;
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "Exits <noreply@exits.fyi>", to, subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    return { sent: res.ok };
  }
  if (isProduction() && !e2eMode()) {
    console.warn("[email] RESEND_API_KEY not set: verification email not sent");
    return { sent: false };
  }
  console.info(`[email:dev] to=${to} ${link}`);
  return { sent: false, devLink: link };
}
