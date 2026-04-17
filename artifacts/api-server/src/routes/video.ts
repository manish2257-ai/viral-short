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

// Word-wrap text to fit within a pixel width
// Returns array of lines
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

    const { title = "", fact = "", factBy = "" } = req.body as {
      title?: string;
      fact?: string;
      factBy?: string;
    };

    if (!title || !fact) {
      return res.status(400).json({ error: "Title and fact text are required." });
    }

    const outputFilename = `video-${Date.now()}.mp4`;
    const outputPath = path.join(uploadsDir, outputFilename);

    // Get audio duration to set video length (clamped to 5–30 sec)
    let duration = 10;
    try {
      const { stdout } = await execAsync(
        `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${audioFile.path}"`
      );
      const parsed = parseFloat(stdout.trim());
      if (!isNaN(parsed)) duration = Math.min(Math.max(parsed, 5), 30);
    } catch {
      // fallback to 10 seconds
    }

    // Build drawtext filter chain
    // Video dimensions: 1080x1920 (9:16)
    const W = 1080;

    // ── TITLE: top, white bold text, red background box ──
    const titleLines = wrapText(title.toUpperCase(), 28);
    const titleFontSize = 72;
    const titleLineHeight = titleFontSize + 14;
    const titleTopPad = 80;
    const titleFilters = titleLines
      .map((line, i) => {
        const y = titleTopPad + i * titleLineHeight;
        const text = escapeDrawtext(line);
        return (
          `drawtext=fontsize=${titleFontSize}:fontcolor=white:font=Sans:` +
          `fontfile=:/NotoSans-Bold.ttf:` +
          `text='${text}':x=(w-text_w)/2:y=${y}:` +
          `box=1:boxcolor=red@0.85:boxborderw=18:` +
          `shadowcolor=black:shadowx=3:shadowy=3:` +
          `alpha='if(lt(t,0.3),t/0.3,1)'`
        );
      })
      .join(",");

    // ── FACT: center, black text, yellow background box ──
    const factLines = wrapText(fact, 30);
    const factFontSize = 58;
    const factLineHeight = factFontSize + 12;
    // Center vertically — offset slightly above center
    const totalFactHeight = factLines.length * factLineHeight;
    const factStartY = `(h/2-${Math.floor(totalFactHeight / 2)})`;
    const factFilters = factLines
      .map((line, i) => {
        const y = `(${factStartY}+${i * factLineHeight})`;
        const text = escapeDrawtext(line);
        return (
          `drawtext=fontsize=${factFontSize}:fontcolor=black:font=Sans:` +
          `text='${text}':x=(w-text_w)/2:y=${y}:` +
          `box=1:boxcolor=yellow@0.90:boxborderw=20:` +
          `shadowcolor=white@0.5:shadowx=2:shadowy=2:` +
          `alpha='if(lt(t,0.5),t/0.5,1)'`
        );
      })
      .join(",");

    // ── FACT BY: bottom, white small text ──
    const factByText = factBy ? `— ${factBy}` : "";
    const factByFilter = factByText
      ? `drawtext=fontsize=42:fontcolor=white:font=Sans:` +
        `text='${escapeDrawtext(factByText)}':x=(w-text_w)/2:y=h-120:` +
        `box=1:boxcolor=black@0.50:boxborderw=12:` +
        `alpha='if(lt(t,0.7),t/0.7,1)'`
      : "";

    // Combine all filters
    const vfParts = [
      // Scale and pad image to 1080x1920 with black bars if needed
      `scale=${W}:1920:force_original_aspect_ratio=increase,crop=${W}:1920`,
      titleFilters,
      factFilters,
      factByFilter,
    ].filter(Boolean);
    const vfChain = vfParts.join(",");

    // Build FFmpeg command
    // -loop 1: loop the image
    // -stream_loop -1: loop the audio
    // -shortest: stop when shortest stream ends (we'll force duration)
    const ffmpegPath = "ffmpeg";
    const ffmpegCmd = [
      ffmpegPath,
      `-y`,
      `-loop 1 -t ${duration} -i "${imageFile.path}"`,
      `-stream_loop -1 -i "${audioFile.path}"`,
      `-vf "${vfChain}"`,
      `-c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p`,
      `-c:a aac -b:a 128k -ar 44100`,
      `-t ${duration}`,
      `-movflags +faststart`,
      `"${outputPath}"`,
    ].join(" ");

    try {
      await execAsync(ffmpegCmd, { maxBuffer: 10 * 1024 * 1024 });
    } catch (err) {
      // Clean up temp files
      fs.unlink(imageFile.path, () => {});
      fs.unlink(audioFile.path, () => {});
      const message = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `FFmpeg failed: ${message.slice(0, 500)}` });
    }

    // Clean up input files
    fs.unlink(imageFile.path, () => {});
    fs.unlink(audioFile.path, () => {});

    // Return the download URL
    const downloadUrl = `/api/download/${outputFilename}`;
    return res.json({ success: true, downloadUrl });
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
