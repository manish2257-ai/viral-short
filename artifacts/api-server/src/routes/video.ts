import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import type { Request, Response } from "express";

const execAsync = promisify(exec);

const router = Router();

// Resolve paths relative to the artifact root (process.cwd() = artifacts/api-server)
const uploadsDir = path.resolve(process.cwd(), "uploads");
const publicDir = path.resolve(process.cwd(), "public");

// Ensure directories exist
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

// Configure multer for disk storage
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter: (_req, file, cb) => {
    const imageTypes = /jpeg|jpg|png/;
    const audioTypes = /mp3|mpeg/;
    const ext = path.extname(file.originalname).toLowerCase().replace(".", "");
    if (
      file.fieldname === "image" &&
      imageTypes.test(file.mimetype) &&
      imageTypes.test(ext)
    ) {
      cb(null, true);
    } else if (
      file.fieldname === "audio" &&
      (audioTypes.test(file.mimetype) || file.mimetype === "audio/mpeg")
    ) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file type for ${file.fieldname}`));
    }
  },
});

// Escape text for FFmpeg drawtext filter
function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/:/g, "\\:")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/%/g, "\\%");
}

// Word-wrap text to fit within character count per line
function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + (current ? " " : "") + word).length <= maxCharsPerLine) {
      current += (current ? " " : "") + word;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Safely parse a number from a request body field, with min/max clamping
function parseIntField(value: unknown, fallback: number, min: number, max: number): number {
  const n = parseInt(String(value ?? fallback), 10);
  if (isNaN(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

// POST /api/generate-video
router.post(
  "/generate-video",
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "audio", maxCount: 1 },
  ]),
  async (req: Request, res: Response) => {
    const files = req.files as Record<string, Express.Multer.File[]>;
    const imageFile = files?.["image"]?.[0];
    const audioFile = files?.["audio"]?.[0];

    if (!imageFile || !audioFile) {
      return res.status(400).json({ error: "Image and audio files are required." });
    }

    const body = req.body as Record<string, string>;
    const title = (body["title"] ?? "").trim();
    const fact = (body["fact"] ?? "").trim();
    const factBy = (body["factBy"] ?? "").trim();

    if (!title || !fact) {
      return res.status(400).json({ error: "Title and fact text are required." });
    }

    // Position offsets (pixels, clamped to ±500)
    const titleX  = parseIntField(body["titleX"],   0, -500, 500);
    const titleY  = parseIntField(body["titleY"],   0, -500, 500);
    const factX   = parseIntField(body["factX"],    0, -500, 500);
    const factY   = parseIntField(body["factY"],    0, -500, 500);
    const factByX = parseIntField(body["factByX"],  0, -500, 500);
    const factByY = parseIntField(body["factByY"],  0, -500, 500);

    // Custom duration override (optional, 5–60 sec)
    const customDuration = parseIntField(body["duration"], 0, 5, 60);

    const outputFilename = `video-${Date.now()}.mp4`;
    const outputPath = path.join(uploadsDir, outputFilename);

    // ── Get audio duration via ffprobe ──────────────────────────────────────
    let audioDuration = 10;
    try {
      const { stdout } = await execAsync(
        `ffprobe -v error -show_entries format=duration -of csv=p=0 "${audioFile.path}"`
      );
      const parsed = parseFloat(stdout.trim());
      if (!isNaN(parsed) && parsed > 0) audioDuration = parsed;
    } catch {
      // keep fallback
    }

    // Final duration: use custom if provided, else use audio length (min 5 sec, max 60 sec)
    const duration = customDuration > 0
      ? customDuration
      : Math.min(Math.max(audioDuration, 5), 60);

    // ── Build drawtext filters ───────────────────────────────────────────────
    // Video dimensions: 1080x1920 (9:16)

    // TITLE — top, white bold, red box
    const titleLines = wrapText(title.toUpperCase(), 28);
    const titleFontSize = 72;
    const titleLineHeight = titleFontSize + 14;
    const titleBaseY = 80 + titleY;
    const titleFilters = titleLines
      .map((line, i) => {
        const y = Math.max(10, titleBaseY + i * titleLineHeight);
        const xExpr = `(w-text_w)/2+${titleX}`;
        const text = escapeDrawtext(line);
        return (
          `drawtext=fontsize=${titleFontSize}:fontcolor=white:font=Sans:` +
          `text='${text}':x=${xExpr}:y=${y}:` +
          `box=1:boxcolor=red@0.85:boxborderw=18:` +
          `shadowcolor=black:shadowx=3:shadowy=3:` +
          `alpha='if(lt(t,0.3),t/0.3,1)'`
        );
      })
      .join(",");

    // FACT — center, black text, yellow box
    const factLines = wrapText(fact, 30);
    const factFontSize = 58;
    const factLineHeight = factFontSize + 12;
    const totalFactHeight = factLines.length * factLineHeight;
    const factFilters = factLines
      .map((line, i) => {
        const yExpr = `(h/2-${Math.floor(totalFactHeight / 2)}+${factY}+${i * factLineHeight})`;
        const xExpr = `(w-text_w)/2+${factX}`;
        const text = escapeDrawtext(line);
        return (
          `drawtext=fontsize=${factFontSize}:fontcolor=black:font=Sans:` +
          `text='${text}':x=${xExpr}:y=${yExpr}:` +
          `box=1:boxcolor=yellow@0.90:boxborderw=20:` +
          `shadowcolor=white@0.5:shadowx=2:shadowy=2:` +
          `alpha='if(lt(t,0.5),t/0.5,1)'`
        );
      })
      .join(",");

    // FACT BY — bottom, white small text
    const factByText = factBy ? `— ${factBy}` : "";
    const factByFilter = factByText
      ? `drawtext=fontsize=42:fontcolor=white:font=Sans:` +
        `text='${escapeDrawtext(factByText)}':x=(w-text_w)/2+${factByX}:y=h-120+${factByY}:` +
        `box=1:boxcolor=black@0.50:boxborderw=12:` +
        `alpha='if(lt(t,0.7),t/0.7,1)'`
      : "";

    // Combine video filters
    const vfParts = [
      `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`,
      titleFilters,
      factFilters,
      factByFilter,
    ].filter(Boolean);
    const vfChain = vfParts.join(",");

    // ── Build FFmpeg command ─────────────────────────────────────────────────
    // Audio looping strategy: use filter_complex aloop so short clips repeat
    // to fill the full duration, then trim to exact duration.
    const ffmpegCmd = [
      `ffmpeg -y`,
      // Image input — loop indefinitely, stopped by output -t
      `-loop 1 -i "${imageFile.path}"`,
      // Audio input
      `-i "${audioFile.path}"`,
      // Loop audio with filter_complex and trim to target duration
      `-filter_complex "[1:a]aloop=loop=-1:size=2147483647,atrim=duration=${duration}[a];[0:v]${vfChain}[v]"`,
      `-map "[v]" -map "[a]"`,
      `-c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p`,
      `-c:a aac -b:a 128k -ar 44100`,
      `-t ${duration}`,
      `-movflags +faststart`,
      `"${outputPath}"`,
    ].join(" ");

    try {
      await execAsync(ffmpegCmd, { maxBuffer: 10 * 1024 * 1024 });
    } catch (err) {
      fs.unlink(imageFile.path, () => {});
      fs.unlink(audioFile.path, () => {});
      const message = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `FFmpeg failed: ${message.slice(0, 600)}` });
    }

    // Clean up input files
    fs.unlink(imageFile.path, () => {});
    fs.unlink(audioFile.path, () => {});

    const downloadUrl = `/api/download/${outputFilename}`;
    return res.json({ success: true, downloadUrl, duration });
  }
);

// GET /api/download/:filename — serve the generated video
router.get("/download/:filename", (req: Request, res: Response): void => {
  const rawFilename = req.params["filename"];
  const filename = Array.isArray(rawFilename) ? rawFilename[0] : rawFilename;

  if (!filename) {
    res.status(400).json({ error: "Missing filename." });
    return;
  }

  // Sanitize: only allow alphanumeric, dash, underscore, dot
  if (!/^[\w\-.]+\.mp4$/.test(filename)) {
    res.status(400).json({ error: "Invalid filename." });
    return;
  }

  const filePath = path.join(uploadsDir, filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: "Video not found." });
    return;
  }

  // Send and delete after download
  res.download(filePath, "viral-fact-video.mp4", (err) => {
    if (!err) {
      setTimeout(() => fs.unlink(filePath, () => {}), 5000);
    }
  });
});

export default router;
