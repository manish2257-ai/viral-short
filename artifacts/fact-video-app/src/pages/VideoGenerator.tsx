import { useState, useRef, useCallback } from "react";

// ─── Upload Zone ────────────────────────────────────────────────────────────

interface UploadZoneProps {
  accept: string;
  fieldName: string;
  label: string;
  icon: string;
  hint: string;
  onFile: (file: File | null) => void;
  file: File | null;
}

function UploadZone({ accept, fieldName, label, icon, hint, onFile, file }: UploadZoneProps) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    onFile(e.target.files?.[0] ?? null);
  }, [onFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) onFile(dropped);
  }, [onFile]);

  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
        {label}
      </label>
      <div
        className={`relative border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all duration-200
          ${dragging ? "border-[hsl(0,85%,60%)] bg-[hsl(0,40%,8%)]" : file ? "border-[hsl(45,100%,51%)]" : "border-[hsl(217,33%,20%)] hover:border-[hsl(0,85%,60%)] hover:bg-[hsl(0,30%,7%)]"}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          type="file"
          name={fieldName}
          accept={accept}
          className="hidden"
          onChange={handleChange}
        />
        <div className="text-2xl mb-1">{icon}</div>
        {file ? (
          <p className="text-xs font-semibold text-[hsl(45,100%,51%)] truncate px-1">
            {file.name}
          </p>
        ) : (
          <p className="text-xs text-[hsl(215,20%,55%)]">Tap to select<br />or drag & drop</p>
        )}
      </div>
      <p className="text-xs text-[hsl(215,20%,42%)] mt-1">{hint}</p>
    </div>
  );
}

// ─── Position Control ────────────────────────────────────────────────────────

interface PositionControlProps {
  label: string;
  xValue: number;
  yValue: number;
  onX: (v: number) => void;
  onY: (v: number) => void;
  collapsed: boolean;
  onToggle: () => void;
  accentColor: string;
}

function PositionControl({ label, xValue, yValue, onX, onY, collapsed, onToggle, accentColor }: PositionControlProps) {
  const step = 50;
  const min = -2000;
  const max = 2000;

  const clamp = (v: number) => Math.min(max, Math.max(min, v));

  const DPad = ({ value, onChange, axis }: { value: number; onChange: (v: number) => void; axis: "x" | "y" }) => (
    <div className="flex items-center gap-1">
      <span className="text-xs text-[hsl(215,20%,45%)] w-3">{axis.toUpperCase()}</span>
      <button
        type="button"
        onClick={() => onChange(clamp(value - step))}
        className="w-7 h-7 rounded-lg bg-[hsl(217,33%,14%)] hover:bg-[hsl(217,33%,20%)] text-white text-sm font-bold transition-colors flex items-center justify-center"
      >
        {axis === "x" ? "◀" : "▲"}
      </button>
      <span className="text-xs text-white w-12 text-center font-mono bg-[hsl(222,47%,6%)] rounded px-1 py-0.5">
        {value > 0 ? `+${value}` : value}
      </span>
      <button
        type="button"
        onClick={() => onChange(clamp(value + step))}
        className="w-7 h-7 rounded-lg bg-[hsl(217,33%,14%)] hover:bg-[hsl(217,33%,20%)] text-white text-sm font-bold transition-colors flex items-center justify-center"
      >
        {axis === "x" ? "▶" : "▼"}
      </button>
      <button
        type="button"
        onClick={() => onChange(0)}
        className="w-7 h-7 rounded-lg bg-[hsl(217,33%,10%)] hover:bg-[hsl(217,33%,16%)] text-[hsl(215,20%,50%)] text-xs transition-colors flex items-center justify-center"
        title="Reset"
      >
        ⌀
      </button>
    </div>
  );

  const hasOffset = xValue !== 0 || yValue !== 0;

  return (
    <div className="rounded-xl border border-[hsl(217,33%,16%)] overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-[hsl(217,33%,10%)] transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: accentColor }}>
            {label}
          </span>
          {hasOffset && (
            <span className="text-xs text-[hsl(215,20%,50%)] font-mono">
              ({xValue > 0 ? `+${xValue}` : xValue},{yValue > 0 ? `+${yValue}` : yValue})
            </span>
          )}
        </div>
        <span className="text-[hsl(215,20%,45%)] text-xs">{collapsed ? "▸ Position" : "▾ Hide"}</span>
      </button>

      {!collapsed && (
        <div className="px-3.5 pb-3.5 space-y-2 bg-[hsl(222,47%,7%)]">
          <DPad value={xValue} onChange={onX} axis="x" />
          <DPad value={yValue} onChange={onY} axis="y" />
          <p className="text-xs text-[hsl(215,20%,38%)]">
            X: left(-) / right(+) · Y: up(-) / down(+) · range ±2000
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

export default function VideoGenerator() {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [fact, setFact] = useState("");
  const [factBy, setFactBy] = useState("");
  const [customDuration, setCustomDuration] = useState<number>(0); // 0 = auto

  // Position offsets (pixels)
  const [titleX, setTitleX] = useState(0);
  const [titleY, setTitleY] = useState(0);
  const [factX, setFactX] = useState(0);
  const [factY, setFactY] = useState(0);
  const [factByX, setFactByX] = useState(0);
  const [factByY, setFactByY] = useState(0);

  // Which position panel is open
  const [openPanel, setOpenPanel] = useState<"title" | "fact" | "factBy" | null>(null);

  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [progress, setProgress] = useState(0);

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setStatus("error");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!imageFile) return showError("Please select a background image.");
    if (!audioFile) return showError("Please select a background music file.");
    if (!title.trim()) return showError("Please enter a title.");
    if (!fact.trim()) return showError("Please enter a fact.");

    setStatus("loading");
    setProgress(10);
    setVideoUrl(null);

    const interval = setInterval(() => {
      setProgress(p => Math.min(p + Math.random() * 7, 88));
    }, 1500);

    try {
      const formData = new FormData();
      formData.append("image", imageFile);
      formData.append("audio", audioFile);
      formData.append("title", title);
      formData.append("fact", fact);
      formData.append("factBy", factBy);
      formData.append("titleX", String(titleX));
      formData.append("titleY", String(titleY));
      formData.append("factX", String(factX));
      formData.append("factY", String(factY));
      formData.append("factByX", String(factByX));
      formData.append("factByY", String(factByY));
      formData.append("duration", String(customDuration));

      const res = await fetch("/api/generate-video", {
        method: "POST",
        body: formData,
      });

      clearInterval(interval);
      setProgress(100);

      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error ?? `Server error ${res.status}`);
      }

      const data = await res.json() as { downloadUrl?: string; duration?: number };
      if (!data.downloadUrl) throw new Error("No download URL received.");

      setVideoUrl(data.downloadUrl);
      setVideoDuration(data.duration ?? 0);
      setStatus("done");
    } catch (err) {
      clearInterval(interval);
      setProgress(0);
      showError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  };

  const isLoading = status === "loading";

  const togglePanel = (panel: "title" | "fact" | "factBy") => {
    setOpenPanel(prev => prev === panel ? null : panel);
  };

  return (
    <div className="min-h-screen bg-[hsl(222,47%,6%)] flex flex-col items-center px-4 py-8">
      {/* Header */}
      <div className="text-center mb-7 w-full max-w-md">
        <h1 className="text-3xl font-extrabold tracking-tight">
          <span className="text-[hsl(0,85%,60%)]">Viral</span>{" "}
          <span className="text-white">Fact</span>{" "}
          <span className="text-[hsl(45,100%,51%)]">Video</span>
        </h1>
        <p className="text-[hsl(215,20%,50%)] text-sm mt-2">
          Upload image + audio · Add text · Download your short video
        </p>
      </div>

      {/* Main card */}
      <div className="w-full max-w-md bg-[hsl(222,47%,9%)] border border-[hsl(217,33%,18%)] rounded-2xl p-5 shadow-xl space-y-5">
        <form onSubmit={handleSubmit} className="space-y-5">

          {/* File uploads */}
          <div className="grid grid-cols-2 gap-3">
            <UploadZone
              accept=".jpg,.jpeg,.png"
              fieldName="image"
              label="Background Image"
              icon="🖼️"
              hint="JPG / PNG · portrait preferred"
              file={imageFile}
              onFile={setImageFile}
            />
            <UploadZone
              accept=".mp3,.aac,.wav,.ogg,.m4a,.flac,.wma,.opus,audio/*"
              fieldName="audio"
              label="Background Music"
              icon="🎵"
              hint="MP3/AAC/WAV/OGG · auto-loops"
              file={audioFile}
              onFile={setAudioFile}
            />
          </div>

          {/* Duration override */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
              Duration{" "}
              <span className="text-[hsl(215,20%,40%)] normal-case">
                ({customDuration === 0 ? "auto from audio" : `${customDuration}s`})
              </span>
            </label>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={60}
                step={1}
                value={customDuration}
                onChange={e => setCustomDuration(Number(e.target.value))}
                className="flex-1 accent-[hsl(0,85%,60%)]"
              />
              <span className="text-sm font-mono text-white w-16 text-center bg-[hsl(222,47%,6%)] rounded-lg px-2 py-1 border border-[hsl(217,33%,18%)]">
                {customDuration === 0 ? "Auto" : `${customDuration}s`}
              </span>
            </div>
            <p className="text-xs text-[hsl(215,20%,38%)] mt-1">
              Set 0 for auto (matches audio length). Audio loops if shorter than duration.
            </p>
          </div>

          {/* Divider */}
          <div className="border-t border-[hsl(217,33%,14%)]" />

          {/* Title input + position */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
              Title <span className="text-[hsl(215,20%,40%)] normal-case">(top · red background)</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. DID YOU KNOW?"
              maxLength={80}
              className="w-full bg-[hsl(222,47%,6%)] border border-[hsl(217,33%,18%)] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[hsl(215,20%,38%)] outline-none focus:border-[hsl(0,85%,60%)] transition-colors"
            />
            <PositionControl
              label="Title Position"
              xValue={titleX}
              yValue={titleY}
              onX={setTitleX}
              onY={setTitleY}
              collapsed={openPanel !== "title"}
              onToggle={() => togglePanel("title")}
              accentColor="hsl(0,85%,65%)"
            />
          </div>

          {/* Fact input + position */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
              Fact{" "}
              <span className="text-[hsl(215,20%,40%)] normal-case">(center · yellow background)</span>
            </label>
            <textarea
              value={fact}
              onChange={e => setFact(e.target.value)}
              placeholder="Type your interesting fact here..."
              maxLength={300}
              rows={3}
              className="w-full bg-[hsl(222,47%,6%)] border border-[hsl(217,33%,18%)] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[hsl(215,20%,38%)] outline-none focus:border-[hsl(45,100%,51%)] transition-colors resize-none"
            />
            <p className="text-xs text-[hsl(215,20%,42%)]">
              <span className={fact.length > 240 ? "text-[hsl(0,85%,60%)]" : ""}>{fact.length}</span>/300
            </p>
            <PositionControl
              label="Fact Position"
              xValue={factX}
              yValue={factY}
              onX={setFactX}
              onY={setFactY}
              collapsed={openPanel !== "fact"}
              onToggle={() => togglePanel("fact")}
              accentColor="hsl(45,100%,55%)"
            />
          </div>

          {/* Fact By input + position */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
              Fact By{" "}
              <span className="text-[hsl(215,20%,40%)] normal-case">(bottom · optional)</span>
            </label>
            <input
              type="text"
              value={factBy}
              onChange={e => setFactBy(e.target.value)}
              placeholder="e.g. NASA, Wikipedia, @youraccount"
              maxLength={60}
              className="w-full bg-[hsl(222,47%,6%)] border border-[hsl(217,33%,18%)] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[hsl(215,20%,38%)] outline-none focus:border-[hsl(120,60%,50%)] transition-colors"
            />
            <PositionControl
              label="Fact By Position"
              xValue={factByX}
              yValue={factByY}
              onX={setFactByX}
              onY={setFactByY}
              collapsed={openPanel !== "factBy"}
              onToggle={() => togglePanel("factBy")}
              accentColor="hsl(120,60%,55%)"
            />
          </div>

          {/* Submit button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 rounded-xl font-bold text-base text-white transition-all duration-200
              bg-gradient-to-r from-[hsl(0,85%,50%)] to-[hsl(0,75%,40%)]
              hover:from-[hsl(0,85%,55%)] hover:to-[hsl(0,75%,45%)]
              hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[hsl(0,85%,40%)]/30
              disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Generating Video…
              </span>
            ) : (
              "🎬 Create Video"
            )}
          </button>
        </form>

        {/* Progress bar */}
        {isLoading && (
          <div>
            <div className="h-1 bg-[hsl(217,33%,14%)] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[hsl(0,85%,60%)] to-[hsl(45,100%,51%)] rounded-full transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-[hsl(215,20%,50%)] mt-2 text-center">
              Processing with FFmpeg — usually takes 20–60 seconds…
            </p>
          </div>
        )}

        {/* Error */}
        {status === "error" && errorMsg && (
          <div className="bg-[hsl(0,40%,8%)] border border-[hsl(0,60%,25%)] rounded-xl px-4 py-3 text-sm text-[hsl(0,85%,75%)]">
            ⚠️ {errorMsg}
          </div>
        )}
      </div>

      {/* Video preview + download */}
      {status === "done" && videoUrl && (
        <div className="w-full max-w-md mt-5 space-y-3">
          <div className="bg-[hsl(222,47%,9%)] border border-[hsl(217,33%,18%)] rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)]">
                Preview
              </p>
              {videoDuration > 0 && (
                <span className="text-xs text-[hsl(45,100%,51%)] font-mono bg-[hsl(45,50%,10%)] px-2 py-0.5 rounded-full">
                  {videoDuration.toFixed(1)}s
                </span>
              )}
            </div>
            <video
              src={videoUrl}
              controls
              autoPlay
              playsInline
              className="w-full rounded-xl border border-[hsl(217,33%,20%)] bg-black"
              style={{ maxHeight: "60vh" }}
            />
          </div>
          <a
            href={videoUrl}
            download="viral-fact-video.mp4"
            className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl font-bold text-base
              bg-gradient-to-r from-[hsl(45,100%,51%)] to-[hsl(45,90%,40%)]
              text-[hsl(0,0%,5%)] transition-all duration-200
              hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[hsl(45,100%,40%)]/30"
          >
            ⬇️ Download MP4
          </a>
          <button
            onClick={() => { setStatus("idle"); setVideoUrl(null); setProgress(0); }}
            className="w-full py-2.5 rounded-xl font-semibold text-sm text-[hsl(215,20%,55%)] border border-[hsl(217,33%,18%)] hover:border-[hsl(0,85%,60%)] transition-colors"
          >
            Create Another
          </button>
        </div>
      )}

      <p className="text-xs text-[hsl(215,20%,30%)] mt-8 text-center">
        Output: 1080×1920 · H.264 · AAC audio
      </p>
    </div>
  );
}
