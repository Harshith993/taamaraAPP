// Browser check: anyone resets a forgotten password themselves with a code texted to their phone (D72).
//   vendor asks for a code from the sign-in page → a wrong code is refused → the right code and a new
//   password work → old sessions are signed out → the new password signs in → an unknown number gets
//   the same answer (nobody can find out which numbers have logins) → staff can change theirs too.
// Needs SMS_DRIVER=log on a localhost server, so the code is read from the database here.
// Usage: node tests/e2e/password-reset.cjs <screenshot-dir>
const { BASE, PHONE, launch, checker, query, resetLoginLimits } = require("./lib.cjs");

const VENDOR = "+919811000002"; // Imran Khan, Gulmohar Decor
const NEW_PASSWORD = "Marigold#2027";

async function codeFor(phone) {
  const [row] = await query(`SELECT value FROM verifications WHERE identifier = $1 ORDER BY "createdAt" DESC LIMIT 1`, [`phone-number-reset-${phone}`]);
  return row ? row.value.split(":")[0] : null;
}

(async () => {
  const out = process.argv[2] || "/tmp";
  const { check, report } = checker();
  const { browser, signIn } = await launch();
  try {
    // An existing session on another device, to check it is signed out by the reset.
    const other = await signIn("98110 00002", PHONE);
    await resetLoginLimits();

    const ctx = await browser.newContext({ viewport: PHONE });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/login`);
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await page.waitForURL(/\/forgot-password/);
    check("sign-in page links to the reset", true);
    await page.fill('input[name="phone"]', "98110 00002");
    await page.getByRole("button", { name: "Text me a code" }).click();
    await page.getByText(/we've sent a 6-digit code/).waitFor({ timeout: 10000 });
    check("the code box starts empty", (await page.inputValue('input[name="code"]')) === "");
    const code = await codeFor(VENDOR);
    check("a 6-digit code is made for the vendor's number", /^\d{6}$/.test(code ?? ""), code ?? "none");
    await page.screenshot({ path: `${out}/r1-code-sent.png`, fullPage: true });

    await page.fill('input[name="code"]', code === "000000" ? "111111" : "000000");
    await page.fill('input[name="next"]', NEW_PASSWORD);
    await page.fill('input[name="confirm"]', NEW_PASSWORD);
    await page.getByRole("button", { name: "Save new password" }).click();
    await page.getByText(/code isn't right/).waitFor({ timeout: 10000 });
    check("a wrong code is refused", true);

    await page.fill('input[name="code"]', code);
    await page.getByRole("button", { name: "Save new password" }).click();
    await page.getByText(/Your password is changed/).waitFor({ timeout: 10000 });
    check("the right code changes the password", true);
    await page.screenshot({ path: `${out}/r2-done.png`, fullPage: true });

    await other.page.goto(`${BASE}/vendor`);
    check("the reset signs out other devices", /\/login/.test(other.page.url()), other.page.url());

    await resetLoginLimits();
    await page.getByRole("link", { name: /Sign in with your new password/ }).click();
    await page.fill('input[name="login"]', "98110 00002");
    await page.fill('input[name="password"]', NEW_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => u.pathname.startsWith("/vendor"), { timeout: 15000 }).catch(() => {});
    check("the new password signs in", page.url().includes("/vendor"), page.url());
    const [audit] = await query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'password-reset'`);
    check("the reset is in the audit log", audit.n >= 1);

    // Unknown number: the same answer, and no code is made.
    const ctx2 = await browser.newContext({ viewport: PHONE });
    const p2 = await ctx2.newPage();
    await p2.goto(`${BASE}/forgot-password`);
    await p2.fill('input[name="phone"]', "90000 12345");
    await p2.getByRole("button", { name: "Text me a code" }).click();
    await p2.getByText(/we've sent a 6-digit code/).waitFor({ timeout: 10000 });
    check("an unknown number gets the same answer", true);
    await ctx2.close();

    // Signed in, staff and vendors can find "Change password".
    const host = await signIn("98000 00001");
    check("staff sidebar offers Change password", (await host.page.getByRole("link", { name: "Change password" }).count()) === 1);
    const v = await signIn("98110 00005", PHONE);
    await v.page.goto(`${BASE}/vendor/profile`);
    check("vendor profile offers Change my password", (await v.page.getByRole("link", { name: "Change my password" }).count()) === 1);

    // Put the demo password back so other checks keep working.
    await query(`UPDATE accounts SET password = (SELECT password FROM accounts a JOIN users u ON u.id = a."userId" WHERE u."phoneNumber" = '+919811000005' AND a."providerId" = 'credential') WHERE "userId" = (SELECT id FROM users WHERE "phoneNumber" = $1) AND "providerId" = 'credential'`, [VENDOR]);
  } catch (err) {
    check("flow ran without errors", false, err.message.split("\n")[0]);
  }
  await browser.close();
  report();
})();
