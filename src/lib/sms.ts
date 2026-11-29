/**
 * Text messages, used only for password-reset codes (D72): everyone can reset a forgotten password
 * with a code sent to their own mobile number, without asking a host.
 *
 * Drivers (SMS_DRIVER):
 *   sns  Amazon SNS in Mumbai (ap-south-1), the same AWS account as the server (D68). Indian SMS rules
 *        (TRAI DLT) need the company's registered entity ID, a sender ID and an approved template:
 *        SMS_DLT_ENTITY_ID, SMS_SENDER_ID, SMS_DLT_TEMPLATE_ID. The template must match RESET_TEXT.
 *   log  Local testing only (the app's address is localhost): the code goes to the server log.
 *   (unset) Codes are off: the "Forgot your password?" page says to ask a host.
 */
import "server-only";

export type SmsDriver = "sns" | "log";

export function smsDriver(env: NodeJS.ProcessEnv = process.env): SmsDriver | null {
  if (env.SMS_DRIVER === "sns") return "sns";
  if (env.SMS_DRIVER === "log" && isLocal(env.BETTER_AUTH_URL)) return "log";
  return null;
}

function isLocal(url: string | undefined): boolean {
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(url ?? "").hostname);
  } catch {
    return false;
  }
}

/** The text of the reset message. If you change it, register the new wording as the DLT template too. */
export function resetText(code: string, minutes: number): string {
  return `${code} is your Taamara Taamara code to reset your password. It works for ${minutes} minutes. Do not share it with anyone.`;
}

/** Sends one text message. Throws if sending isn't set up or the provider refuses it. */
export async function sendSms(to: string, text: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const driver = smsDriver(env);
  if (driver === "log") {
    console.info(`[sms] to ${to}: ${text}`);
    return;
  }
  if (driver !== "sns") throw new Error("Text messages are not set up (SMS_DRIVER).");
  const { SNSClient, PublishCommand } = await import("@aws-sdk/client-sns");
  const client = new SNSClient({ region: env.AWS_REGION || "ap-south-1" });
  const attributes: Record<string, { DataType: string; StringValue: string }> = {};
  const values: Record<string, string | undefined> = {
    "AWS.SNS.SMS.SMSType": "Transactional",
    "AWS.SNS.SMS.SenderID": env.SMS_SENDER_ID,
    "AWS.MM.SMS.EntityId": env.SMS_DLT_ENTITY_ID,
    "AWS.MM.SMS.TemplateId": env.SMS_DLT_TEMPLATE_ID,
  };
  for (const [key, value] of Object.entries(values)) if (value) attributes[key] = { DataType: "String", StringValue: value };
  await client.send(new PublishCommand({ PhoneNumber: to, Message: text, MessageAttributes: attributes }));
}
