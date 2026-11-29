"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { normalizePhone } from "@/lib/phone";

type Step = { at: "number" } | { at: "code"; phoneNumber: string } | { at: "done" };

/** Two steps: your mobile number, then the code from the text message and a new password. */
export function ForgotPasswordForm({ minutes }: { minutes: number }) {
  const [step, setStep] = useState<Step>({ at: "number" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tooMany = (e: { message?: string; status?: number }) => e.status === 429 || /too many/i.test(e.message ?? "");

  async function sendCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const phoneNumber = normalizePhone(String(new FormData(e.currentTarget).get("phone") ?? ""));
    if (!phoneNumber) return setError("That mobile number doesn't look right.");
    setBusy(true);
    try {
      const r = await authClient.phoneNumber.requestPasswordReset({ phoneNumber });
      if (r.error) setError(tooMany(r.error) ? "Too many tries. Wait an hour and try again, or ask a host." : "Couldn't send the code. Please try again.");
      else setStep({ at: "code", phoneNumber });
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }

  async function reset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.at !== "code") return;
    setError(null);
    const f = new FormData(e.currentTarget);
    const otp = String(f.get("code") ?? "").replace(/\D/g, "");
    const newPassword = String(f.get("next") ?? "");
    if (otp.length !== 6) return setError("Type the 6-digit code from the text message.");
    if (newPassword.length < 8) return setError("Choose a password of at least 8 characters.");
    if (newPassword !== String(f.get("confirm") ?? "")) return setError("The two new passwords don't match.");
    setBusy(true);
    try {
      const r = await authClient.phoneNumber.resetPassword({ phoneNumber: step.phoneNumber, otp, newPassword });
      if (!r.error) setStep({ at: "done" });
      else if (tooMany(r.error)) setError("Too many wrong codes. Ask for a new code and try again.");
      else if (/expired|not found/i.test(r.error.message ?? "")) setError("That code has run out. Ask for a new one.");
      else setError("That code isn't right. Check the text message and try again.");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }

  const box = "flex flex-col gap-4 rounded-2xl border border-line bg-paper p-5 shadow-[var(--shadow-card)]";

  if (step.at === "done") {
    return (
      <div className={box}>
        <Notice tone="ok">Your password is changed. You&apos;ve been signed out on other phones and computers.</Notice>
        <Link href="/login" className="flex min-h-12 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-white no-underline">
          Sign in with your new password
        </Link>
      </div>
    );
  }

  if (step.at === "code") {
    return (
      <form key="code" onSubmit={reset} className={box} noValidate>
        <p className="text-[14.5px]">
          If this number has a login, we&apos;ve sent a 6-digit code by text message. It works for {minutes} minutes.
        </p>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Code from the text message" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" required />
        <Field label="New password" name="next" type="password" autoComplete="new-password" hint="At least 8 characters." required />
        <Field label="New password again" name="confirm" type="password" autoComplete="new-password" required />
        <Button type="submit" disabled={busy} className="min-h-12">
          {busy ? "Saving…" : "Save new password"}
        </Button>
        <button type="button" onClick={() => { setError(null); setStep({ at: "number" }); }} className="min-h-11 text-[14px] font-semibold text-ink-quiet">
          No code? Send it again
        </button>
      </form>
    );
  }

  return (
    <form key="number" onSubmit={sendCode} className={box} noValidate>
      <p className="text-[14.5px]">Type the mobile number you sign in with. We&apos;ll text you a code to choose a new password.</p>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Mobile number" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98100 00005" required />
      <Button type="submit" disabled={busy} className="min-h-12">
        {busy ? "Sending…" : "Text me a code"}
      </Button>
    </form>
  );
}
