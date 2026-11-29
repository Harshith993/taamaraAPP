/**
 * Logins and sessions (Better Auth, sessions stored in our own database).
 *
 * - Sign in with email + password or phone number + password; nobody can sign themselves up:
 *   owners create every account (src/modules/identity/users.ts).
 * - Switched-off accounts cannot start a session (databaseHooks below), and switching an account
 *   off deletes its sessions, so the person is signed out everywhere at once.
 * - Login attempts are rate limited per IP in the database.
 * - Anyone can reset a forgotten password with a 6-digit code texted to their own mobile number
 *   (D72, src/lib/sms.ts); a reset signs them out everywhere else. Hosts can still reset one too.
 */
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { phoneNumber } from "better-auth/plugins/phone-number";
import { db } from "@/lib/db";
import { checkRate, RateLimitError } from "@/lib/rate-limit";
import { resetText, sendSms } from "@/lib/sms";
import { recordAudit } from "@/modules/audit/audit";

/** How long a reset code works. */
export const RESET_CODE_MINUTES = 10;

const isProd = process.env.NODE_ENV === "production";

export const SESSION_DAYS = 30;

export const auth = betterAuth({
  appName: "Taamara Taamara",
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: async ({ user }) => {
      // They chose this password themselves, so they aren't asked to change it again.
      await db.user.update({ where: { id: user.id }, data: { mustChangePassword: false } });
      await recordAudit(db, { userId: user.id }, { action: "password-reset", entityType: "user", entityId: user.id, summary: "Reset their own password with a code sent to their phone" });
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * SESSION_DAYS,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 120,
    customRules: {
      "/sign-in/email": { window: 300, max: 8 },
      "/sign-in/phone-number": { window: 300, max: 8 },
      "/change-password": { window: 300, max: 8 },
      "/phone-number/request-password-reset": { window: 3600, max: 6 },
      "/phone-number/reset-password": { window: 300, max: 8 },
    },
  },
  advanced: {
    cookiePrefix: "taamara",
    useSecureCookies: isProd,
    database: { generateId: "uuid" },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await db.user.findUnique({ where: { id: session.userId }, select: { status: true } });
          if (!user || user.status !== "ACTIVE") {
            throw new APIError("FORBIDDEN", { message: "This account has been switched off. Please ask a host." });
          }
        },
        after: async (session) => {
          await db.user.update({ where: { id: session.userId }, data: { lastLoginAt: new Date() } });
          // Every sign-in is in the audit log (D56: an outside accountant logs in).
          await recordAudit(db, { userId: session.userId }, { action: "sign-in", entityType: "user", entityId: session.userId, summary: "Signed in" }, { ipAddress: session.ipAddress ?? null, userAgent: session.userAgent ?? null });
        },
      },
    },
  },
  plugins: [
    phoneNumber({
      // Codes are only for password resets; signing in is always phone (or email) + password.
      sendOTP: async () => {
        throw new APIError("NOT_IMPLEMENTED", { message: "Sign in with your phone number and password." });
      },
      otpLength: 6,
      expiresIn: RESET_CODE_MINUTES * 60,
      allowedAttempts: 3,
      // Better Auth answers "sent" whether or not the number has a login, so nobody can find out
      // which numbers are registered. Only active logins get a text, at most 3 an hour per number.
      sendPasswordResetOTP: async ({ phoneNumber, code }) => {
        const user = await db.user.findFirst({ where: { phoneNumber }, select: { id: true, status: true } });
        if (!user || user.status !== "ACTIVE") return;
        try {
          checkRate(phoneNumber, "password.reset");
        } catch (e) {
          if (e instanceof RateLimitError) return;
          throw e;
        }
        try {
          await sendSms(phoneNumber, resetText(code, RESET_CODE_MINUTES));
        } catch (e) {
          console.error(`Password reset code for user ${user.id} was not sent: ${(e as Error).message}`);
        }
      },
    }),
    nextCookies(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
