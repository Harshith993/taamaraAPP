// Demo video for vendors: the vendor portal on a phone (Roshni Lights, 393×852).
// Usage: node scripts/demo/vendor.cjs <work-dir>   (then scripts/demo/stitch.cjs <work-dir> out.mp4)
// Needs the production server on :3000 and a freshly seeded database (scripts/demo/reset-db.sh).
// The office's steps between scenes (approving the quote, the work order, sign-off) run off camera
// in scripts/demo/prep.cjs.
const path = require("path");
const { Demo } = require("./lib.cjs");
const prep = require("./prep.cjs");
const { makeMedia } = require("./media.cjs");

const VENDOR = "98110 00005";
const VENDOR_E164 = "+919811000005";
const NEW_PASSWORD = "Roshni@2027";
const NAHARGARH = { latitude: 26.9373, longitude: 75.8155 };
const phoneOptions = { permissions: ["geolocation"], geolocation: NAHARGARH };

(async () => {
  const workDir = process.argv[2] || "/tmp/demo-vendor";
  const demo = new Demo("For vendors", { workDir, frame: "phone", speed: 1.1, chapters: 10 });
  const media = await makeMedia(path.join(workDir, "media"));
  await demo.open();
  const tabs = (d) => d.page.getByRole("navigation", { name: "Sections" });
  const TAB_URLS = { Jobs: "/vendor", Messages: "/vendor/messages", Alerts: "/vendor/notifications", Profile: "/vendor/profile" };
  const openTab = async (d, name) => {
    if (!(await d.click(tabs(d).getByRole("link", { name }), { after: 1500 }))) await d.go(TAB_URLS[name]);
    await d.idle();
  };

  await prep.inviteQuote();

  // Scene 1: sign in, what needs you now, send a quote
  await demo.segment({ device: "phone", intro: true, options: phoneOptions }, async (d) => {
    await d.start("/login", { card: ["Taamara Taamara · for vendors", "Your jobs, on your phone", "A short guide for our vendor partners: quotes, work orders, proof and payments."] });
    await d.page.evaluate(() => sessionStorage.removeItem("tt-intro"));
    await d.page.reload({ waitUntil: "domcontentloaded" });
    await d.wait(3600);

    await d.card("Step 1", "Sign in", "Open the link we send you. Add it to your home screen to use it like an app.");
    await d.caption("Sign in with the <b>mobile number</b> we have for your company, and your password.", 3400);
    await d.focus(d.page.getByRole("button", { name: "Sign in" }), "Forgot your password? No problem, you can reset it yourself.", { hold: 2600 });

    await d.card("Step 2", "Forgot your password?", "Get a code by text message and choose a new password. No need to call anyone.");
    await d.click(d.page.getByRole("link", { name: "Forgot your password?" }), { after: 1400 });
    await d.idle();
    await d.caption("Type your <b>mobile number</b> and tap <b>Text me a code</b>.", 2600);
    await d.type('input[name="phone"]', "98110 00005", { delay: 90 });
    await d.click(d.page.getByRole("button", { name: "Text me a code" }), { after: 1600 });
    const code = await prep.resetCode(VENDOR_E164);
    await d.caption("A text message arrives with a <b>6-digit code</b>. It works for 10 minutes.", 3000);
    await d.type('input[name="code"]', code || "000000", { delay: 160 });
    await d.caption("Choose a new password (at least 8 characters), twice.", 2400);
    await d.type('input[name="next"]', NEW_PASSWORD, { delay: 60 });
    await d.type('input[name="confirm"]', NEW_PASSWORD, { delay: 60 });
    await d.click(d.page.getByRole("button", { name: "Save new password" }), { after: 2200 });
    await d.caption("Done! For safety, you're signed out on your other phones.", 3000);
    await d.click(d.page.getByRole("link", { name: /Sign in with your new password/ }), { after: 1400 });
    await d.idle();
    await d.type('input[name="login"]', "98110 00005", { delay: 70 });
    await d.type('input[name="password"]', NEW_PASSWORD, { delay: 60 });
    await d.click('button[type="submit"]', { after: 300 });
    await d.page.waitForURL(/\/vendor/, { timeout: 20000 });
    await d.idle();
    await d.wait(1200);

    await d.card("Step 3", "What needs you now", "The top of your home screen always shows what to do next.");
    await d.focus(d.page.getByText(/needs you/i).first(), "Here: <b>1 thing needs you</b>. We'd like a quote for a new job.", { hold: 3300 });
    await d.focus(d.page.getByText(/Upcoming jobs/).first(), "Below it are <b>all your upcoming jobs</b>, with the place, date and time.", { hold: 3000 });
    await d.focus(tabs(d), "The <b>tab bar</b> at the bottom: Jobs, Messages, Alerts and your Profile.", { hold: 4000 });

    await d.card("Step 4", "Send a quote", "Add each item and its rate. GST is worked out for you.");
    await d.click(d.page.getByRole("link", { name: /Send your quote/ }), { after: 1500 });
    await d.idle();
    await d.caption("The job shows <b>when and where</b> it is, and who your manager is.");
    await d.scroll(260);
    await d.caption("Fill in the first line: what you'll supply, how many, and the rate.", 3000);
    await d.type('input[name="d-0"]', "LED uplighters with operator", { delay: 45 });
    await d.type('input[name="q-0"]', "12");
    await d.type('input[name="u-0"]', "pcs");
    await d.type('input[name="r-0"]', "1500");
    await d.caption("Need another item? Tap <b>+ Add a line</b>.", 2400);
    await d.click(d.page.getByRole("button", { name: "+ Add a line" }));
    await d.type('input[name="d-1"]', "Generator, 25 kVA", { delay: 45 });
    await d.type('input[name="r-1"]', "6000");
    await d.focus('dd[aria-live="polite"]', "The <b>total with GST</b> updates as you type.", { hold: 3600 });
    await d.click(d.page.getByRole("button", { name: "Send quote" }), { after: 2500 });
    await d.caption("Sent! The team sees it straight away and a host approves it.", 3800);
    await d.scrollTop();
    await d.wait(1200);
  });

  await prep.restorePassword(VENDOR_E164);
  await prep.approveAndOrder();

  // Scene 2: accept the work order, proof, work done
  await demo.segment({ device: "phone", login: VENDOR, options: phoneOptions }, async (d) => {
    await d.start("/vendor", { card: ["Step 5", "Accept the work order", "Once your quote is approved, you get a numbered work order to accept."] });
    await d.focus(d.page.getByText(/needs you/i).first(), "Your quote was approved. The home screen now asks you to <b>accept the work order</b>.", { hold: 3000 });
    await d.click(d.page.locator("a", { hasText: prep.SCOPE }).first(), { after: 1500 });
    await d.idle();
    await d.caption("Check the work order: the amount, the payment terms and the dates.");
    const accept = d.page.getByRole("button", { name: /Accept work order WO-/ });
    await d.point(accept, { hold: 1500 });
    await d.caption("Happy with it? Tap <b>Accept</b>. You're booked!", 2600);
    await d.click(accept, { after: 2500 });

    await d.card("Step 6", "On the day: proof and done", "Tell us when you start, send photos of the setup, and mark the work done.");
    await d.caption("When your team starts at the venue, tap <b>We've started</b>.");
    await d.click(d.page.getByRole("button", { name: "We've started" }), { after: 2500 });
    await d.caption("Now send <b>proof of work</b>: tap <b>Take photo</b> and snap the setup.");
    await d.upload(d.page.getByRole("button", { name: "Take photo" }), media.photo, 'input[type="file"][accept="image/*"]');
    await d.page.getByRole("button", { name: /Send 1 as proof/ }).waitFor({ timeout: 30000 }).catch(() => {});
    await d.caption("Add a short note so the team knows what they're looking at.", 2800);
    await d.type(d.page.locator('input[placeholder="Stage drapes done, left side"]'), "Uplighters on the fort wall", { delay: 45 });
    await d.click(d.page.getByRole("button", { name: /Send 1 as proof/ }), { after: 2500 });
    await d.caption("Sent. The time and place are saved with the photo, and the team checks it.", 3800);
    await d.caption("All finished? Write a line about it and tap <b>Work is done</b>.", 3000);
    await d.type(d.page.locator('input[placeholder="All lights tested"]'), "All 12 uplighters tested", { delay: 45 });
    await d.click(d.page.getByRole("button", { name: "Work is done" }), { after: 2500 });
    await d.page.getByText("The team is checking your work").waitFor({ timeout: 15000 }).catch(() => {});
    await d.caption("Now the team checks your work and signs it off.", 3400);
  });

  await prep.signOff();
  await prep.messageVendor("Lovely work at Nahargarh! Please send your invoice when you're ready.");

  // Scene 3: invoice, payments, messages, alerts, profile
  await demo.segment({ device: "phone", login: VENDOR, options: phoneOptions }, async (d) => {
    await d.start("/vendor", { card: ["Step 7", "Invoices and payments", "Send your invoice from the job, and see what has been paid."] });
    await d.click(d.page.locator("a", { hasText: prep.SCOPE }).first(), { after: 1500 });
    await d.idle();
    await d.focus(d.page.getByText(/Signed off/).first(), "The team has <b>signed off</b> your work. Thank you!", { hold: 3000 });
    const invoices = d.page.locator("section", { has: d.page.getByRole("heading", { name: /^Invoices/ }) });
    await d.point(invoices, { hold: 600, hl: false });
    await d.caption("To get paid, send your <b>invoice</b> here: its number and the amount before GST.");
    await d.type('input[name="invoiceNumber"]', "RL/1187", { delay: 80 });
    await d.type('input[name="taxable"]', "24000");
    await d.caption("Attach the invoice: a PDF, or simply a clear photo of the paper.", 3000);
    const attach = invoices.getByRole("button", { name: /photo|PDF|Choose|Attach/i });
    await d.upload(attach, media.invoice, 'input[aria-label="The invoice (PDF or a clear photo)"]');
    await d.page.getByText(/attached/).first().waitFor({ timeout: 20000 }).catch(() => {});
    await d.click(d.page.getByRole("button", { name: "Send invoice" }), { after: 2500 });
    await d.caption("The accountant checks it against the work order. You'll see its status here.", 3800);

    await openTab(d, "Jobs");
    await d.focus(d.page.getByText(/Paid to you so far/).first(), "Back on <b>Jobs</b>, <b>Payments</b> shows what has been paid to you so far.", { hold: 3800 });

    await d.card("Step 8", "Messages", "Talk to your manager about a job. No more lost WhatsApp threads.");
    await openTab(d, "Messages");
    await d.caption("Each job has its own conversation with the team.");
    await d.click(d.page.locator("main a").filter({ hasText: /Roshni Lights/ }).first(), { after: 1500 });
    await d.idle();
    await d.caption("Priya wrote to you. Type a reply and send it.", 2600);
    const box = d.page.locator("main textarea, main input[type=text]").last();
    await d.type(box, "Thank you! Invoice RL/1187 is sent.", { delay: 50 });
    const send = d.page.getByRole("button", { name: /Send/ }).last();
    if (!(await d.click(send, { after: 1500 }))) await box.press("Enter");
    await d.wait(1500);

    await d.card("Step 9", "Alerts", "New jobs, approvals and payments come to you as alerts.");
    await openTab(d, "Alerts");
    await d.caption("Every alert says what happened. Tap one to open that job.");
    await d.scroll(200);
    await d.wait(800);

    await d.card("Step 10", "Your profile and bank details", "Keep your contact, GST and bank details up to date.");
    await openTab(d, "Profile");
    await d.caption("Your company, contact person, address, <b>GSTIN</b> and PAN.");
    await d.scroll(320);
    await d.caption("Changed bank? Tap <b>Change bank details</b>.", 2400);
    await d.click(d.page.getByRole("button", { name: /bank details/ }), { after: 1200 });
    await d.type('input[name="accountName"]', "Roshni Lights", { delay: 45 });
    await d.type('input[name="accountNumber"]', "38120045679012", { delay: 60 });
    await d.type('input[name="ifsc"]', "SBIN0031234", { delay: 60 });
    await d.click(d.page.getByRole("button", { name: "Save bank details" }), { after: 2200 });
    await d.caption("For your safety, the office <b>calls you to confirm</b> before any payment goes to the new account.", 5200);
    await d.scrollTop();
    await d.page.evaluate(() => window.__demo.card("Thank you", "That's all!", "Questions? Message your manager in the app, or call the Taamara Taamara office."));
    d.marks.push({ t: Date.now(), title: "Thank you", kicker: "" });
    await d.wait(5000);
  });

  await demo.close();
})();
