// Joins the recorded segments of one demo into an H.264 MP4 with chapter marks and soft music.
// Usage: node scripts/demo/stitch.cjs <work-dir> <out.mp4>
//   Desktop video (frame "desktop"): 1440×900. The camera glides in on what each caption is about
//   (the zooms recorded by Director.focus); phone and iPad segments sit in a drawn device frame.
//   Phone video (frame "phone"): 786×1704 portrait, the phone recording enlarged two times.
//   Music: a calm chord pad with soft bells, made here with ffmpeg (no outside recordings), quiet
//   under the captions. Set DEMO_MUSIC=0 for none.
// Also writes <out>.chapters.json and <out>.chapters.txt (YouTube-style "0:00 Title" lines).
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const sharp = require("sharp");

const [workDir, out] = process.argv.slice(2);
if (!workDir || !out) {
  console.error("Usage: node scripts/demo/stitch.cjs <work-dir> <out.mp4>");
  process.exit(1);
}
const { name, frame, segments, speed = 1, music = true } = JSON.parse(fs.readFileSync(path.join(workDir, "segments.json"), "utf8"));
const canvas = frame === "phone" ? { w: 786, h: 1704 } : { w: 1440, h: 900 };
const FPS = 30;

const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
const duration = (file) =>
  parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString());

/** A smooth camera move for each recorded zoom: ease in over RAMP seconds, hold, ease out. */
function zoomFilter(zooms, vw, vh) {
  if (!zooms?.length) return null;
  const RAMP = 0.75;
  const T = `(in/${FPS})`;
  const ease = (r) => `((1-cos(PI*clip(${r},0,1)))/2)`;
  const E = zooms.map((z) => `${ease(`(${T}-${z.from.toFixed(2)})/${RAMP}`)}*${ease(`(${(z.to + 0.2).toFixed(2)}-${T})/${RAMP}`)}`);
  const zoom = `1+${zooms.map((z, i) => `${(z.scale - 1).toFixed(3)}*${E[i]}`).join("+")}`;
  const cx = `${vw / 2}+${zooms.map((z, i) => `${z.cx - vw / 2}*${E[i]}`).join("+")}`;
  const cy = `${vh / 2}+${zooms.map((z, i) => `${z.cy - vh / 2}*${E[i]}`).join("+")}`;
  const x = `max(0,min(iw-iw/zoom,(${cx})-iw/zoom/2))`;
  const y = `max(0,min(ih-ih/zoom,(${cy})-ih/zoom/2))`;
  return `zoompan=z='${zoom}':x='${x}':y='${y}':d=1:s=${vw}x${vh}:fps=${FPS}`;
}

/** The cream page and a device frame (as two PNGs) for phone and iPad segments in the desktop video. */
async function deviceArt(device) {
  const { w: W, h: H } = canvas;
  const screen = device === "phone" ? { w: 370, h: 802, r: 34, bez: 14 } : { w: 584, h: 840, r: 26, bez: 16 };
  const x = (W - screen.w) / 2, y = (H - screen.h) / 2, b = screen.bez;
  const bg = path.join(workDir, `bg-${device}.png`);
  const ring = path.join(workDir, `ring-${device}.png`);
  const rr = (X, Y, w, h, r) => `M${X + r},${Y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${h - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z`;
  const petals = Array.from({ length: 14 }, (_, i) => {
    const px = (i * 173) % W, py = (i * 241) % H, s = 18 + (i % 5) * 9;
    const c = ["#DD619A", "#E8963A", "#F3C644", "#85A646", "#38BDF8", "#8B5CF6"][i % 6];
    return `<ellipse cx="${px}" cy="${py}" rx="${s}" ry="${s * 0.55}" fill="${c}" opacity=".14" transform="rotate(${i * 37} ${px} ${py})"/>`;
  }).join("");
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><radialGradient id="g" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#FFFCF6"/><stop offset="1" stop-color="#EFE3CC"/></radialGradient>
    <filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="22"/></filter></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>${petals}
    <path d="${rr(x - b, y - b + 22, screen.w + 2 * b, screen.h + 2 * b, screen.r + b)}" fill="#2B1020" opacity=".35" filter="url(#s)"/>
  </svg>`)).png().toFile(bg);
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <path fill-rule="evenodd" fill="#1E1418" d="${rr(x - b, y - b, screen.w + 2 * b, screen.h + 2 * b, screen.r + b)} ${rr(x, y, screen.w, screen.h, screen.r)}"/>
    <path fill="none" stroke="#4A3540" stroke-width="2" d="${rr(x - b + 1, y - b + 1, screen.w + 2 * b - 2, screen.h + 2 * b - 2, screen.r + b - 1)}"/>
  </svg>`)).png().toFile(ring);
  return { bg, ring, screen };
}

/** A calm pad in D (D, A, Bm, G) with soft bell notes on the chord, as a WAV of the given length. */
function makeMusic(seconds, file) {
  const chords = [
    [146.83, 185.0, 220.0, 293.66],
    [110.0, 164.81, 220.0, 277.18],
    [123.47, 185.0, 246.94, 293.66],
    [98.0, 146.83, 196.0, 246.94],
  ];
  const parts = chords.map((c, i) => {
    const f = path.join(workDir, `chord-${i}.wav`);
    const pad = c.map((hz) => `sin(2*PI*${hz}*t)+0.25*sin(2*PI*${hz * 2}*t)`).join("+");
    // Bells: one chord tone an octave up every 1.5 seconds, ringing out.
    const bell = c.map((hz, k) => `if(eq(mod(floor(t/1.5),4),${k}),sin(2*PI*${hz * 2}*t)*exp(-2.6*mod(t,1.5)),0)`).join("+");
    ff(["-f", "lavfi", "-i", `aevalsrc='0.045*(${pad})*(0.85+0.15*sin(2*PI*0.2*t))+0.06*(${bell})':s=44100:d=7.5`, "-af", "afade=t=in:d=1.6,afade=t=out:st=5.9:d=1.6", f]);
    return f;
  });
  const loop = path.join(workDir, "loop.wav");
  ff([...parts.flatMap((p) => ["-i", p]), "-filter_complex", "[0][1]acrossfade=d=1.5[a];[a][2]acrossfade=d=1.5[b];[b][3]acrossfade=d=1.5[c]", "-map", "[c]", loop]);
  ff(["-stream_loop", "-1", "-i", loop, "-t", seconds.toFixed(2), "-af", `lowpass=f=2600,aecho=0.8:0.7:120|260:0.3|0.18,afade=t=in:d=3,afade=t=out:st=${Math.max(0, seconds - 4).toFixed(2)}:d=4,volume=1.4`, "-ac", "2", file]);
}

(async () => {
  const parts = [];
  const chapters = [];
  let clock = 0;
  for (const [i, seg] of segments.entries()) {
    const part = path.join(workDir, `part-${String(i).padStart(2, "0")}.mp4`);
    const vp = seg.viewport || { width: 1440, height: 900 };
    const zoom = zoomFilter(seg.zooms, vp.width, vp.height);
    // Camera moves on the raw recording, then the per-video speed-up, then the frame.
    const head = [`fps=${FPS}`, zoom, `setpts=PTS/${speed}`].filter(Boolean).join(",");
    const enc = ["-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p", "-r", String(FPS), "-an", part];
    if (frame === "phone") {
      ff(["-ss", seg.trim.toFixed(3), "-i", seg.file, "-vf", `${head},scale=${canvas.w}:${canvas.h}:flags=lanczos,setsar=1`, ...enc]);
    } else if (seg.device === "desktop") {
      ff(["-ss", seg.trim.toFixed(3), "-i", seg.file, "-vf", `${head},scale=${canvas.w}:${canvas.h}:flags=lanczos,setsar=1`, ...enc]);
    } else {
      const art = await deviceArt(seg.device);
      ff([
        "-ss", seg.trim.toFixed(3), "-i", seg.file, "-loop", "1", "-i", art.bg, "-loop", "1", "-i", art.ring,
        "-filter_complex",
        `[0:v]${head},scale=${art.screen.w}:${art.screen.h}:flags=lanczos,setsar=1[v];[1:v][v]overlay=(W-w)/2:(H-h)/2:shortest=1[t];[t][2:v]overlay=0:0:shortest=1,format=yuv420p`,
        ...enc,
      ]);
    }
    for (const m of seg.marks) chapters.push({ title: m.title, kicker: m.kicker, start: clock + Math.max(0, m.at) / speed });
    clock += duration(part);
    parts.push(part);
  }

  const list = path.join(workDir, "parts.txt");
  fs.writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
  const meta = path.join(workDir, "chapters.ffmeta");
  const ms = (s) => Math.round(s * 1000);
  fs.writeFileSync(
    meta,
    ";FFMETADATA1\ntitle=Taamara Taamara · " + name + "\n" +
      chapters
        .map((c, i) => `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${ms(c.start)}\nEND=${ms(i + 1 < chapters.length ? chapters[i + 1].start : clock)}\ntitle=${c.title}\n`)
        .join(""),
  );
  const video = path.join(workDir, "video.mp4");
  ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", video]);
  if (music && process.env.DEMO_MUSIC !== "0") {
    const wav = path.join(workDir, "music.wav");
    makeMusic(clock, wav);
    ff(["-i", video, "-i", wav, "-i", meta, "-map", "0:v", "-map", "1:a", "-map_metadata", "2", "-map_chapters", "2", "-c:v", "copy", "-c:a", "aac", "-b:a", "80k", "-shortest", "-movflags", "+faststart", out]);
  } else {
    ff(["-i", video, "-i", meta, "-map", "0:v", "-map_metadata", "1", "-map_chapters", "1", "-c", "copy", "-movflags", "+faststart", out]);
  }

  const stamp = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  fs.writeFileSync(out.replace(/\.mp4$/, ".chapters.json"), JSON.stringify(chapters.map((c) => ({ ...c, start: +c.start.toFixed(1), stamp: stamp(c.start) })), null, 2));
  fs.writeFileSync(out.replace(/\.mp4$/, ".chapters.txt"), chapters.map((c) => `${stamp(c.start)} ${c.title}`).join("\n") + "\n");
  const size = fs.statSync(out).size / 1e6;
  console.log(`${out}: ${stamp(clock)} long, ${size.toFixed(1)} MB, ${chapters.length} chapters`);
})();
