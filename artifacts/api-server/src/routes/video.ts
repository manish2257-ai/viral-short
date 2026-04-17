import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Request, Response } from "express";

// execFile avoids shell interpretation — args are passed directly to the process
const execFileAsync = promisify(execFile);

const router = Router();

// Resolve paths relative to the artifact root (process.cwd() = artifacts/api-server)
const uploadsDir = path.resolve(process.cwd(), "uploads");
const publicDir  = path.resolve(process.cwd(), "public");
const fontsDir   = path.resolve(process.cwd(), "fonts");

// Custom fontconfig so FFmpeg finds our Noto fonts
const fontConfigFile = path.join(fontsDir, "fonts.conf");
const fontEnv = {
  ...process.env,
  FONTCONFIG_FILE: fontConfigFile,
  FONTCONFIG_PATH: fontsDir,
};

// ── Font selection by Unicode script ─────────────────────────────────────────
// Pick the most appropriate font file for the characters in the text.
// Returns a fontfile= argument value OR empty string to fall back to font=Sans.
function pickFontFile(text: string): string {
  const arabicRange  = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const devanagari   = /[\u0900-\u097F]/;
  const cjk          = /[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/;
  const notosans     = path.join(fontsDir, "NotoSans.ttf");
  const arabic       = path.join(fontsDir, "NotoSansArabic.ttf");
  const deva         = path.join(fontsDir, "NotoSansDevanagari.ttf");
  const cjkFont      = path.join(fontsDir, "NotoSansCJK.otf");

  if (arabicRange.test(text) && fs.existsSync(arabic)) return arabic;
  if (devanagari.test(text)  && fs.existsSync(deva))   return deva;
  if (cjk.test(text)         && fs.existsSync(cjkFont)) return cjkFont;
  if (fs.existsSync(notosans)) return notosans;
  return ""; // fall back to font=Sans (DejaVu)
}

if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(publicDir))  fs.mkdirSync(publicDir,  { recursive: true });

// ── Multer ───────────────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename:    (_req, file,  cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase().slice(1);
    const mime = file.mimetype.toLowerCase();
    // Accept images by extension
    const isImage = /^(jpeg|jpg|png)$/.test(ext);
    // Accept any audio/video container — FFmpeg handles validation
    const isAudio = !isImage; // anything that's not an image is treated as potential audio
    if (file.fieldname === "image" && isImage) return cb(null, true);
    if (file.fieldname === "audio" && isAudio) return cb(null, true);
    cb(new Error(`Invalid file type for field "${file.fieldname}" (got ext=${ext}, mime=${mime})`));
  },
});

// ── Text escaping for FFmpeg drawtext (UNQUOTED mode) ────────────────────────
// Single-quote wrapping cannot be used: inside FFmpeg single-quoted values,
// backslash has NO special meaning, so \'  just closes the quote early.
// In unquoted mode \X = literal X — we escape every char with filtergraph meaning:
//   \  →  \\  (escape prefix)
//   '  →  \'  (would open a quoted section)
//   %  →  %%  (drawtext format-string)
//   :  →  \:  (option separator)
//   ,  →  \,  (filter-chain separator)
//   [  →  \[  (filter-label delimiter)
//   ]  →  \]  (filter-label delimiter)
function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/'/g,  "\\'")
    .replace(/%/g,  "%%")
    .replace(/:/g,  "\\:")
    .replace(/,/g,  "\\,")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
}

// Word-wrap: returns array of lines
function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Parse integer from body with clamp
function parseIntField(v: unknown, fallback: number, min: number, max: number): number {
  const n = parseInt(String(v ?? fallback), 10);
  return isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
}

// ── POST /api/generate-video ─────────────────────────────────────────────────
router.post(
  "/generate-video",
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "audio", maxCount: 1 },
  ]),
  async (req: Request, res: Response) => {
    const files     = req.files as Record<string, Express.Multer.File[]>;
    const imageFile = files?.["image"]?.[0];
    const audioFile = files?.["audio"]?.[0];

    if (!imageFile || !audioFile) {
      return res.status(400).json({ error: "Image and audio files are required." });
    }

    const body    = req.body as Record<string, string>;
    const title   = (body["title"]   ?? "").trim();
    const fact    = (body["fact"]    ?? "").trim();
    const factBy  = (body["factBy"]  ?? "").trim();

    if (!title || !fact) {
      return res.status(400).json({ error: "Title and fact text are required." });
    }

    // Position offsets (px, ±2000)
    const titleX  = parseIntField(body["titleX"],  0, -2000, 2000);
    const titleY  = parseIntField(body["titleY"],  0, -2000, 2000);
    const factX   = parseIntField(body["factX"],   0, -2000, 2000);
    const factY   = parseIntField(body["factY"],   0, -2000, 2000);
    const factByX = parseIntField(body["factByX"], 0, -2000, 2000);
    const factByY = parseIntField(body["factByY"], 0, -2000, 2000);

    // Duration: custom (5–60 s) or auto from audio
    const customDur = parseIntField(body["duration"], 0, 5, 60);

    // ── Detect audio duration via ffprobe ──
    let audioDuration = 10;
    try {
      const { stdout } = await execFileAsync("ffprobe", [
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "csv=p=0",
        audioFile.path,
      ]);
      const parsed = parseFloat(stdout.trim());
      if (!isNaN(parsed) && parsed > 0) audioDuration = parsed;
    } catch {
      // fallback to 10 s
    }

    const duration = customDur > 0
      ? customDur
      : Math.min(Math.max(audioDuration, 5), 60);

    // ── Font selection (script-aware) ─────────────────────────────────────
    // Detect the dominant script in each field and pick the matching font.
    // fontSpec returns either "fontfile=/path" or "font=Sans" for fallback.
    const fontSpec = (text: string) => {
      const f = pickFontFile(text);
      return f ? `fontfile=${escapeDrawtext(f)}` : `font=Sans`;
    };

    // ── Build drawtext filter strings ──────────────────────────────────────
    // TITLE — top, white bold text, red box, fade-in
    const titleLines      = wrapText(title.toUpperCase(), 28);
    const titleFontSize   = 72;
    const titleLineHeight = titleFontSize + 14;
    const titleBaseY      = 80 + titleY;
    const titleFontSpec   = fontSpec(title);

    const titleFilters = titleLines.map((line, i) => {
      const y  = Math.max(10, titleBaseY + i * titleLineHeight);
      const xE = `(w-text_w)/2+${titleX}`;
      return (
        `drawtext=${titleFontSpec}:fontsize=${titleFontSize}:fontcolor=white` +
        `:text=${escapeDrawtext(line)}` +
        `:x=${xE}:y=${y}` +
        `:box=1:boxcolor=red@0.85:boxborderw=18` +
        `:shadowcolor=black:shadowx=3:shadowy=3` +
        `:alpha=min(t/0.3\\,1)`
      );
    }).join(",");

    // FACT — center, black text, yellow box, fade-in
    const factLines      = wrapText(fact, 30);
    const factFontSize   = 58;
    const factLineHeight = factFontSize + 12;
    const totalFactH     = factLines.length * factLineHeight;
    const factFontSpec   = fontSpec(fact);

    const factFilters = factLines.map((line, i) => {
      const yE = `(h/2-${Math.floor(totalFactH / 2)}+${factY}+${i * factLineHeight})`;
      const xE = `(w-text_w)/2+${factX}`;
      return (
        `drawtext=${factFontSpec}:fontsize=${factFontSize}:fontcolor=black` +
        `:text=${escapeDrawtext(line)}` +
        `:x=${xE}:y=${yE}` +
        `:box=1:boxcolor=yellow@0.90:boxborderw=20` +
        `:shadowcolor=white@0.5:shadowx=2:shadowy=2` +
        `:alpha=min(t/0.5\\,1)`
      );
    }).join(",");

    // FACT BY — bottom, white text, dark box, fade-in
    const factByText   = factBy ? `\u2014 ${factBy}` : "";
    const factByFSpec  = factByText ? fontSpec(factByText) : "";
    const factByFilter = factByText
      ? `drawtext=${factByFSpec}:fontsize=42:fontcolor=white` +
        `:text=${escapeDrawtext(factByText)}` +
        `:x=(w-text_w)/2+${factByX}:y=h-120+${factByY}` +
        `:box=1:boxcolor=black@0.50:boxborderw=12` +
        `:alpha=min(t/0.7\\,1)`
      : "";

    // ── Assemble filter_complex ───────────────────────────────────────────
    // Audio: loop indefinitely then trim to exact duration
    const audioFilter = `[1:a]aloop=loop=-1:size=2147483647,atrim=duration=${duration}[a]`;

    // Video: scale/crop image, then chain all drawtext filters
    const vfParts = [
      `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`,
      titleFilters,
      factFilters,
      factByFilter,
    ].filter(Boolean);
    const videoFilter = `[0:v]${vfParts.join(",")}[v]`;

    const filterComplex = `${audioFilter};${videoFilter}`;

    // ── Build FFmpeg args array (no shell — execFile) ─────────────────────
    const outputFilename = `video-${Date.now()}.mp4`;
    const outputPath     = path.join(uploadsDir, outputFilename);

    const ffmpegArgs = [
      "-y",
      "-loop", "1",
      "-i", imageFile.path,
      "-i", audioFile.path,
      "-filter_complex", filterComplex,
      "-map", "[v]",
      "-map", "[a]",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "128k",
      "-ar", "44100",
      "-t", String(duration),
      "-movflags", "+faststart",
      outputPath,
    ];

    try {
      await execFileAsync("ffmpeg", ffmpegArgs, { maxBuffer: 10 * 1024 * 1024, env: fontEnv });
    } catch (err) {
      fs.unlink(imageFile.path, () => {});
      fs.unlink(audioFile.path, () => {});
      // Capture stderr from the error for a useful message
      const msg = (err as NodeJS.ErrnoException & { stderr?: string }).stderr
        ?? (err instanceof Error ? err.message : String(err));
      // Show the last 1500 chars of stderr — FFmpeg puts the actual error at the end
      const tail = msg.length > 1500 ? msg.slice(-1500) : msg;
      return res.status(500).json({ error: `FFmpeg failed: ${tail}` });
    }

    fs.unlink(imageFile.path, () => {});
    fs.unlink(audioFile.path, () => {});

    return res.json({ success: true, downloadUrl: `/api/download/${outputFilename}`, duration });
  }
);

// ── GET /api/download/:filename ───────────────────────────────────────────────
router.get("/download/:filename", (req: Request, res: Response): void => {
  const raw      = req.params["filename"];
  const filename = Array.isArray(raw) ? raw[0] : raw;

  if (!filename || !/^[\w\-.]+\.mp4$/.test(filename)) {
    res.status(400).json({ error: "Invalid filename." });
    return;
  }

  const filePath = path.join(uploadsDir, filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: "Video not found." });
    return;
  }

  res.download(filePath, "viral-fact-video.mp4", (err) => {
    if (!err) setTimeout(() => fs.unlink(filePath, () => {}), 5000);
  });
});

export default router;
