// Shared helpers for the demo videos (docs/demo/README.md).
// Records the real app with Playwright, with a visible cursor, click highlights, step captions and
// chapter title cards drawn in an overlay. Each "segment" is one browser context (one person on one
// device) recorded to its own WebM; scripts/demo/stitch.cjs joins them into an MP4 with chapters.
require("dotenv/config");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { BASE, resetLoginLimits } = require("../../tests/e2e/lib.cjs");

const PASSWORD = "Taamara@2026";
const DESKTOP = { width: 1440, height: 900 };
const IPAD = { width: 820, height: 1180 };
const PHONE = { width: 393, height: 852 };

// Runs inside every page: draws the cursor, click ripples, the highlight box, captions and cards.
// State that must survive a full page load (caption, cursor position) lives in sessionStorage.
function overlayScript(opts) {
  if (window.__demo) return;
  const small = opts.small;
  const css = `
#demo-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:"Space Grotesk",Geist,system-ui,sans-serif}
#demo-cursor{position:fixed;left:0;top:0;width:${small ? 26 : 28}px;height:${small ? 26 : 28}px;opacity:0;transition:opacity .3s;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
.demo-ripple{position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:3px solid #861A41;background:rgba(134,26,65,.18);animation:demo-rip .7s ease-out forwards}
@keyframes demo-rip{to{transform:scale(4.2);opacity:0}}
#demo-hl{position:fixed;border:3px solid #861A41;border-radius:12px;box-shadow:0 0 0 6px rgba(134,26,65,.18),0 0 24px rgba(134,26,65,.35);opacity:0;transition:opacity .3s, left .3s, top .3s, width .3s, height .3s, box-shadow .5s}
#demo-hl.spot{box-shadow:0 0 0 6px rgba(134,26,65,.22),0 0 30px rgba(134,26,65,.4),0 0 0 200vmax rgba(22,14,24,.34)}
#demo-tag{position:fixed;left:14px;bottom:14px;display:flex;align-items:center;gap:8px;background:rgba(255,252,246,.94);color:#2B1020;border:1px solid #E6DCCB;border-radius:999px;padding:6px 14px 6px 8px;font-size:14px;font-weight:600;box-shadow:0 6px 18px rgba(43,16,32,.12);opacity:0;transform:translateY(8px);transition:opacity .4s, transform .4s}
#demo-tag.on{opacity:1;transform:none}
#demo-tag i{font-style:normal;display:grid;place-items:center;min-width:24px;height:24px;border-radius:999px;background:#861A41;color:#FFFCF6;font-size:12.5px;padding:0 6px}
#demo-cap{position:fixed;left:50%;bottom:${small ? 84 : 34}px;transform:translate(-50%,12px);max-width:${small ? 92 : 74}%;width:max-content;box-sizing:border-box;background:rgba(43,16,32,.93);color:#FFFCF6;padding:${small ? "10px 14px" : "14px 26px"};border-radius:${small ? 14 : 18}px;font-size:${small ? 15 : 23}px;line-height:1.35;font-weight:500;text-align:center;opacity:0;transition:opacity .35s, transform .35s;box-shadow:0 10px 30px rgba(0,0,0,.25)}
#demo-cap.on{opacity:1;transform:translate(-50%,0)}
#demo-cap b{color:#F3C644;font-weight:600}
#demo-card{position:fixed;inset:0;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${small ? 12 : 18}px;background:radial-gradient(circle at 50% 38%,#FFFCF6 0,#F6F0E3 60%,#EFE3CC 100%);color:#2B1020;opacity:0;transition:opacity .5s;text-align:center;padding:0 8%}
#demo-card.on{opacity:1}
#demo-card>*:not(.petals){position:relative;opacity:0}
#demo-card.on>*:not(.petals){animation:demo-rise .7s cubic-bezier(.2,.8,.2,1) forwards}
#demo-card.on>:nth-child(3){animation-delay:.12s}#demo-card.on>:nth-child(4){animation-delay:.22s}#demo-card.on>:nth-child(5){animation-delay:.3s}#demo-card.on>:nth-child(6){animation-delay:.4s}#demo-card.on>:nth-child(7){animation-delay:.48s}
#demo-card.on>img{animation:demo-bloom 1s cubic-bezier(.2,.9,.25,1.25) forwards}
@keyframes demo-rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes demo-bloom{from{opacity:0;transform:scale(.5) rotate(-14deg)}to{opacity:1;transform:none}}
#demo-card .petals{position:absolute;inset:0;pointer-events:none}
#demo-card .petals span{position:absolute;bottom:-60px;width:var(--s);height:var(--s);border-radius:60% 0 60% 0;background:var(--c);opacity:.55;filter:blur(.5px);animation:demo-drift var(--d) linear infinite;animation-delay:var(--w)}
@keyframes demo-drift{from{transform:translate(0,0) rotate(0)}to{transform:translate(var(--x),-120vh) rotate(320deg)}}
#demo-card .prog{width:${small ? 160 : 260}px;height:4px;border-radius:2px;background:#E6DCCB;overflow:hidden}
#demo-card .prog b{display:block;height:100%;background:#861A41;border-radius:2px;transition:width 1.2s .5s cubic-bezier(.2,.8,.2,1);width:var(--from)}
#demo-card.on .prog b{width:var(--to)}
#demo-card img{width:${small ? 76 : 104}px;height:${small ? 76 : 104}px;border-radius:24px;box-shadow:0 14px 34px -10px rgba(134,26,65,.45)}
#demo-card .k{font-size:${small ? 13 : 17}px;letter-spacing:.18em;text-transform:uppercase;color:#861A41;font-weight:600}
#demo-card .h{font-size:${small ? 32 : 58}px;font-weight:700;line-height:1.1;max-width:1100px}
#demo-card .s{font-size:${small ? 17 : 25}px;color:#6B5560;max-width:900px;line-height:1.4}
#demo-card .bar{width:${small ? 70 : 120}px;height:5px;border-radius:3px;background:linear-gradient(90deg,#DD619A,#E8963A,#F3C644,#85A646,#38BDF8,#8B5CF6)}
`;
  const cursorSvg = small ? `<svg viewBox="0 0 26 26" width="100%" height="100%"><circle cx="13" cy="13" r="11" fill="rgba(134,26,65,.35)" stroke="#fff" stroke-width="2.5"/></svg>` : `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#2B1020" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  let layer, cursor, cap, card, hl, tag;
  const COLOURS = ["#DD619A", "#E8963A", "#F3C644", "#85A646", "#38BDF8", "#8B5CF6", "#E2A1BB"];
  const petals = () =>
    Array.from({ length: 16 }, (_, i) => `<span style="left:${(i * 61) % 100}%;--s:${12 + (i * 7) % 20}px;--c:${COLOURS[i % COLOURS.length]};--d:${9 + (i % 5) * 2.2}s;--w:-${(i * 1.7) % 9}s;--x:${((i % 2) * 2 - 1) * (30 + (i * 13) % 90)}px"></span>`).join("");
  const at = (x, y) => (small ? `translate(${x - 13}px,${y - 13}px)` : `translate(${x - 3}px,${y - 2}px)`);
  const ss = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch {} };
  const ensure = () => {
    if (!document.body) return false;
    if (layer && layer.isConnected) return true;
    layer = document.createElement("div");
    layer.id = "demo-layer";
    layer.innerHTML = `<style>${css}</style><div id="demo-hl"></div><div id="demo-cap"></div><div id="demo-card"></div><div id="demo-tag"></div><div id="demo-cursor">${cursorSvg}</div>`;
    document.body.appendChild(layer);
    cursor = layer.querySelector("#demo-cursor");
    cap = layer.querySelector("#demo-cap");
    card = layer.querySelector("#demo-card");
    hl = layer.querySelector("#demo-hl");
    tag = layer.querySelector("#demo-tag");
    const t = ss("demo-tag");
    if (t && !small) { tag.innerHTML = t; tag.classList.add("on"); }
    const pos = (ss("demo-pos") || "").split(",");
    if (pos.length === 2) { cursor.style.transform = at(+pos[0], +pos[1]); cursor.style.opacity = 1; }
    const text = ss("demo-cap");
    if (text) { cap.innerHTML = text; cap.classList.add("on"); }
    return true;
  };
  setInterval(ensure, 300);
  document.addEventListener("DOMContentLoaded", ensure);
  addEventListener("mousemove", (e) => {
    if (!ensure()) return;
    cursor.style.transform = at(e.clientX, e.clientY);
    cursor.style.opacity = 1;
    ss("demo-pos", `${e.clientX},${e.clientY}`);
  }, true);
  addEventListener("mousedown", (e) => {
    if (!ensure()) return;
    const r = document.createElement("div");
    r.className = "demo-ripple";
    r.style.left = e.clientX + "px";
    r.style.top = e.clientY + "px";
    layer.appendChild(r);
    setTimeout(() => r.remove(), 800);
  }, true);
  window.__demo = {
    caption(html) {
      ensure();
      if (!html) { cap.classList.remove("on"); ss("demo-cap", null); return; }
      ss("demo-cap", html);
      cap.classList.remove("on");
      setTimeout(() => { cap.innerHTML = html; cap.classList.add("on"); }, cap.textContent ? 180 : 0);
    },
    card(kicker, heading, sub, n, total) {
      ensure();
      if (heading === null) {
        card.classList.remove("on");
        if (tag.innerHTML && !small) tag.classList.add("on");
        return;
      }
      const prog = n && total ? `<div class="prog" style="--from:${((n - 1) / total) * 100}%;--to:${(n / total) * 100}%"><b></b></div>` : `<div class="bar"></div>`;
      card.classList.remove("on");
      void card.offsetWidth;
      card.innerHTML = `<div class="petals">${petals()}</div><img src="/icons/icon-192.png" alt=""><div class="k">${kicker || ""}</div><div class="h">${heading}</div>${prog}<div class="s">${sub || ""}</div>`;
      card.classList.add("on");
      tag.classList.remove("on");
      if (n) { tag.innerHTML = `<i>${n}</i>${heading}`; ss("demo-tag", tag.innerHTML); }
    },
    hl(x, y, w, h, spot) {
      ensure();
      if (x === null) { hl.style.opacity = 0; hl.classList.remove("spot"); return; }
      Object.assign(hl.style, { left: x - 6 + "px", top: y - 6 + "px", width: w + 12 + "px", height: h + 12 + "px", opacity: 1 });
      hl.classList.toggle("spot", !!spot);
    },
    cursor(show) { ensure(); cursor.style.opacity = show ? 1 : 0; },
    // While the camera is zoomed in, keep the caption inside the zoomed area and at its usual size.
    place(x, bottom, scale, maxWidth) {
      ensure();
      if (x === null) {
        Object.assign(cap.style, { left: "", bottom: "", maxWidth: "", transform: "", transformOrigin: "" });
        return;
      }
      Object.assign(cap.style, { left: x + "px", bottom: bottom + "px", maxWidth: maxWidth + "px", transformOrigin: "50% 100%", transform: `translate(-50%,0) scale(${1 / scale})` });
    },
  };
  ensure();
}

/** One demo video: an ordered list of recorded segments, plus chapter marks. */
class Demo {
  constructor(name, { workDir, small = false, frame = "desktop", speed = 1, chapters = 0, music = true } = {}) {
    this.speed = speed;
    this.chapters = chapters;
    this.music = music;
    this.name = name;
    this.workDir = workDir || path.join(require("os").tmpdir(), `demo-${name}`);
    fs.rmSync(this.workDir, { recursive: true, force: true });
    fs.mkdirSync(this.workDir, { recursive: true });
    this.segments = [];
    this.frame = frame;
    this.small = small;
  }

  async open() {
    this.browser = await chromium.launch();
  }

  async close() {
    await this.browser.close();
    fs.writeFileSync(path.join(this.workDir, "segments.json"), JSON.stringify({ name: this.name, frame: this.frame, speed: this.speed, music: this.music, segments: this.segments }, null, 2));
    console.log(`${this.segments.length} segments in ${this.workDir}`);
  }

  /** Signs in without recording and returns the cookies, so recordings start on the page itself. */
  async session(login) {
    await resetLoginLimits();
    const ctx = await this.browser.newContext({ viewport: DESKTOP });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/login`);
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
    const state = await ctx.storageState();
    await ctx.close();
    return state;
  }

  /**
   * Records one segment. device: "desktop" | "ipad" | "phone". login: a demo sign-in, or null to
   * start signed out. fn receives the helpers (see Director).
   */
  async segment({ device = "desktop", login = null, intro = false, options = {} }, fn) {
    const viewport = device === "phone" ? PHONE : device === "ipad" ? IPAD : DESKTOP;
    // Playwright records CSS pixels whatever the device scale, so phones are enlarged when stitched.
    const scale = 1;
    const storageState = login ? await this.session(login) : undefined;
    const dir = path.join(this.workDir, `seg-${String(this.segments.length).padStart(2, "0")}`);
    const ctx = await this.browser.newContext({
      viewport,
      deviceScaleFactor: scale,
      storageState,
      recordVideo: { dir, size: { width: viewport.width * scale, height: viewport.height * scale } },
      locale: "en-IN",
      timezoneId: "Asia/Kolkata",
      ...options,
    });
    const small = device === "phone" || this.small;
    await ctx.addInitScript(overlayScript, { small });
    if (intro) await ctx.addInitScript(() => (window.__ttForceIntro = true));
    const page = await ctx.newPage();
    const t0 = Date.now();
    const d = new Director(page, viewport, small, { chapters: this.chapters, zoom: device !== "phone" });
    let err = null;
    try {
      await fn(d);
    } catch (e) {
      err = e;
      console.error(`segment ${this.segments.length} (${device}) failed: ${e.message.split("\n")[0]}`);
    }
    await page.waitForTimeout(400);
    const video = page.video();
    await ctx.close();
    const file = await video.path();
    const trim = d.startedAt ? (d.startedAt - t0) / 1000 : 0;
    const marks = d.marks.map((m) => ({ ...m, at: (m.t - d.startedAt) / 1000 }));
    const zooms = d.zooms.map((z) => ({ ...z, from: (z.from - d.startedAt) / 1000, to: (z.to - d.startedAt) / 1000 }));
    this.segments.push({ file, device, trim, marks, zooms, viewport, error: err ? err.message.split("\n")[0] : null });
    for (const w of d.warnings) console.warn(`  ! ${w}`);
  }
}

/** The on-screen helpers used by the demo scripts. All waits are real time: the video is real time. */
class Director {
  constructor(page, viewport, small, { chapters = 0, zoom = true } = {}) {
    this.page = page;
    this.chapters = chapters;
    this.canZoom = zoom;
    this.zooms = [];
    this.viewport = viewport;
    this.small = small;
    this.marks = [];
    this.warnings = [];
    this.startedAt = 0;
    this.mouse = { x: viewport.width / 2, y: viewport.height * 0.6 };
  }

  wait(ms) {
    return this.page.waitForTimeout(ms);
  }

  /** Opens the first page of the segment; the video is trimmed to start here. */
  async start(url, { card = null, waitUntil = "networkidle" } = {}) {
    await this.page.goto(BASE + url, { waitUntil });
    if (card) {
      await this.page.evaluate(([k, h, s, n, t]) => window.__demo.card(k, h, s, n, t), [...card.slice(0, 3), ...this.numberOf(card[0])]);
      await this.wait(150);
    }
    this.startedAt = Date.now() - 100;
    if (card) {
      this.marks.push({ t: this.startedAt, title: card[1], kicker: card[0] });
      await this.page.evaluate(([k, h, s, n, t]) => window.__demo.card(k, h, s, n, t), [this.kicker(card[0]), card[1], card[2], ...this.numberOf(card[0])]);
      await this.wait(this.cardTime(card));
      await this.page.evaluate(() => window.__demo.card(null, null));
      await this.wait(600);
    }
  }

  /** "Chapter 5" → [5, total], for the progress bar and the corner tag. */
  numberOf(kicker) {
    const n = +((kicker || "").match(/^(?:Chapter|Step) (\d+)/) || [])[1];
    return n && this.chapters ? [n, this.chapters] : [0, 0];
  }

  kicker(k) {
    const [n, t] = this.numberOf(k);
    return n ? `${k} of ${t}` : k;
  }

  cardTime(card) {
    return 1900 + ((card[2] || "").length + card[1].length) * 22;
  }

  /** A chapter title card in the middle of a segment. */
  async card(kicker, heading, sub = "", ms) {
    await this.caption(null);
    await this.page.evaluate(([k, h, s, n, t]) => window.__demo.card(k, h, s, n, t), [this.kicker(kicker), heading, sub, ...this.numberOf(kicker)]);
    this.marks.push({ t: Date.now(), title: heading, kicker });
    await this.wait(ms || this.cardTime([kicker, heading, sub]));
    await this.page.evaluate(() => window.__demo.card(null, null));
    await this.wait(600);
  }

  /** A step caption at the bottom of the screen; waits long enough to read it. */
  async caption(html, ms) {
    await this.page.evaluate((h) => window.__demo.caption(h), html).catch(() => {});
    if (html) await this.wait(ms ?? Math.min(5500, 1300 + html.replace(/<[^>]+>/g, "").length * 46));
  }

  /** Shows a caption without waiting (for captions that sit over a following action). */
  async say(html) {
    await this.page.evaluate((h) => window.__demo.caption(h), html).catch(() => {});
  }

  loc(target) {
    return typeof target === "string" ? this.page.locator(target).first() : target.first();
  }

  async moveTo(x, y, steps) {
    const dist = Math.hypot(x - this.mouse.x, y - this.mouse.y);
    await this.page.mouse.move(x, y, { steps: steps ?? Math.max(12, Math.min(45, Math.round(dist / 18))) });
    this.mouse = { x, y };
  }

  /** Glides the cursor to an element and outlines it. Returns false if it isn't on the page. */
  async point(target, { hl = true, hold = 500, timeout = 6000, spot = false } = {}) {
    const el = this.loc(target);
    try {
      await el.waitFor({ state: "visible", timeout });
      // Centre it, so nothing fixed (header, tab bar, caption) sits on top of it.
      const moved = await el.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const off = r.top < 90 || r.bottom > innerHeight - 150;
        if (off) e.scrollIntoView({ block: "center", behavior: "smooth" });
        return off;
      });
      await this.wait(moved ? 900 : 250);
      const b = await el.boundingBox();
      if (!b) return false;
      if (hl) await this.page.evaluate(([r, sp]) => window.__demo.hl(r.x, r.y, r.width, r.height, sp), [b, spot]);
      this.lastBox = b;
      await this.moveTo(b.x + Math.min(b.width / 2, 60 + b.width / 4), b.y + b.height / 2);
      await this.wait(hold);
      return true;
    } catch (e) {
      this.warnings.push(`not found: ${String(target)} (${e.message.split("\n")[0]})`);
      return false;
    }
  }

  /**
   * The "look here" step: dims the rest of the screen around an element, shows a caption, and asks
   * the stitcher to glide the camera in on it (desktop and iPad).
   */
  async focus(target, html, { hold = 0, zoom = true } = {}) {
    if (html) await this.say(html);
    const shown = await this.point(target, { hold: 300, spot: true });
    const read = Math.max(hold, 1100 + (html || "").replace(/<[^>]+>/g, "").length * 44);
    if (shown && zoom && this.canZoom && this.lastBox) {
      const b = this.lastBox;
      const { width: W, height: H } = this.viewport;
      const scale = Math.max(1, Math.min(1.45, (0.7 * W) / (b.width + 40), (0.62 * H) / (b.height + 40)));
      if (scale >= 1.12) {
        // The same window the stitcher will crop to (scripts/demo/stitch.cjs, zoomFilter).
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        const wx = Math.max(0, Math.min(W - W / scale, cx - W / scale / 2));
        const wy = Math.max(0, Math.min(H - H / scale, cy - H / scale / 2));
        await this.page.evaluate(([x, bottom, sc, mw]) => window.__demo.place(x, bottom, sc, mw), [wx + W / scale / 2, H - (wy + H / scale) + 26 / scale, scale, (W * 0.74)]);
        const from = Date.now();
        await this.wait(read);
        this.zooms.push({ from, to: Date.now(), scale: +scale.toFixed(3), cx: Math.round(cx), cy: Math.round(cy) });
        await this.unhl();
        await this.wait(900);
        await this.page.evaluate(() => window.__demo.place(null)).catch(() => {});
        return;
      }
    }
    await this.wait(read);
    await this.unhl();
  }

  async unhl() {
    await this.page.evaluate(() => window.__demo.hl(null)).catch(() => {});
  }

  /** Points at an element, then clicks it. */
  async click(target, { after = 900, hold = 450, force = false } = {}) {
    if (!(await this.point(target, { hold }))) return false;
    await this.unhl();
    try {
      await this.page.mouse.down();
      await this.page.mouse.up();
    } catch {
      await this.loc(target).click({ force });
    }
    await this.wait(after);
    return true;
  }

  /** Clicks a field and types into it at a human pace. */
  async type(target, text, { delay = 55, clear = true } = {}) {
    if (!(await this.click(target, { after: 200 }))) return false;
    const el = this.loc(target);
    if (clear) await el.fill("");
    await el.pressSequentially(text, { delay });
    await this.wait(350);
    return true;
  }

  /** Clicks a button that opens the file picker and picks a file, as a person would. */
  async upload(target, file, inputSelector) {
    const chooser = this.page.waitForEvent("filechooser", { timeout: 6000 }).catch(() => null);
    const clicked = await this.click(target, { after: 100 });
    const fc = clicked ? await chooser : null;
    if (fc) await fc.setFiles(file);
    else if (inputSelector) await this.page.locator(inputSelector).first().setInputFiles(file);
    await this.wait(1200);
  }

  async select(target, option) {
    if (!(await this.point(target))) return false;
    await this.unhl();
    await this.loc(target).selectOption(option);
    await this.wait(700);
    return true;
  }

  /** Scrolls the page smoothly by px (negative scrolls up). */
  async scroll(px, { ms = 1400 } = {}) {
    const steps = Math.max(6, Math.round(Math.abs(px) / 40));
    for (let i = 0; i < steps; i++) {
      await this.page.mouse.wheel(0, px / steps);
      await this.wait(ms / steps);
    }
    await this.wait(400);
  }

  async scrollTop() {
    await this.page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    await this.wait(800);
  }

  /** Goes to a page by URL (used when the click path isn't the point of the step). */
  async go(url) {
    await this.page.goto(BASE + url, { waitUntil: "networkidle" }).catch(() => {});
    await this.wait(700);
  }

  async idle() {
    await this.page.waitForLoadState("networkidle").catch(() => {});
  }

  /** Runs a step and keeps going if it fails, so one changed label doesn't spoil a whole take. */
  async step(label, fn) {
    try {
      await fn();
    } catch (e) {
      this.warnings.push(`${label}: ${e.message.split("\n")[0]}`);
      await this.unhl();
    }
  }
}

module.exports = { Demo, BASE, DESKTOP, IPAD, PHONE, PASSWORD };
