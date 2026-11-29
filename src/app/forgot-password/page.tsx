import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LotusBadge, PetalStripe } from "@/components/brand";
import { Notice } from "@/components/ui";
import { RESET_CODE_MINUTES } from "@/lib/auth";
import { smsDriver } from "@/lib/sms";
import { getActor, homePathFor } from "@/modules/identity/session";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Reset your password" };

/** Signed out: reset a forgotten password with a code texted to your own mobile number (D72). */
export default async function ForgotPasswordPage() {
  const actor = await getActor();
  if (actor) redirect(actor.mustChangePassword ? "/set-password" : homePathFor(actor));
  const codesOn = smsDriver() !== null;

  return (
    <main className="flex min-h-dvh flex-col bg-white">
      <div className="lattice-plum flex items-center gap-3 px-5 pt-10 pb-5 text-ink">
        <LotusBadge />
        <h1 className="font-condensed text-[30px] leading-none">Reset your password</h1>
      </div>
      <PetalStripe />
      <div className="flex flex-1 justify-center px-4 py-8">
        <div className="flex w-full max-w-[420px] flex-col gap-4">
          {codesOn ? (
            <ForgotPasswordForm minutes={RESET_CODE_MINUTES} />
          ) : (
            <Notice tone="info">Text-message codes aren&apos;t switched on yet. Please ask a host to reset your password for now.</Notice>
          )}
          <Link href="/login" className="text-center text-[14.5px] font-semibold">
            ← Back to sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
