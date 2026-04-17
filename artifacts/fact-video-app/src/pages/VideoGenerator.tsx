import { useState, useRef, useCallback } from "react";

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
        className={`relative border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all duration-200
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
        <div className="text-3xl mb-1">{icon}</div>
        {file ? (
          <p className="text-sm font-semibold text-[hsl(45,100%,51%)] truncate px-2">
            {file.name}
          </p>
        ) : (
          <p className="text-sm text-[hsl(215,20%,55%)]">Tap to select or drag & drop</p>
        )}
      </div>
      <p className="text-xs text-[hsl(215,20%,42%)] mt-1.5">{hint}</p>
    </div>
  );
}

export default function VideoGenerator() {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [fact, setFact] = useState("");
  const [factBy, setFactBy] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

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

    // Animate progress while waiting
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

      const data = await res.json() as { downloadUrl?: string };
      if (!data.downloadUrl) throw new Error("No download URL received.");

      setVideoUrl(data.downloadUrl);
      setStatus("done");
    } catch (err) {
      clearInterval(interval);
      setProgress(0);
      showError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  };

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setStatus("error");
  };

  const isLoading = status === "loading";

  return (
    <div className="min-h-screen bg-[hsl(222,47%,6%)] flex flex-col items-center px-4 py-8">
      {/* Header */}
      <div className="text-center mb-8 w-full max-w-md">
        <h1 className="text-3xl font-extrabold tracking-tight">
          <span className="text-[hsl(0,85%,60%)]">Viral</span>{" "}
          <span className="text-white">Fact</span>{" "}
          <span className="text-[hsl(45,100%,51%)]">Video</span>
        </h1>
        <p className="text-[hsl(215,20%,55%)] text-sm mt-2">
          Upload an image + audio, add your fact, download a ready-to-post short video
        </p>
      </div>

      {/* Main card */}
      <div className="w-full max-w-md bg-[hsl(222,47%,9%)] border border-[hsl(217,33%,18%)] rounded-2xl p-6 shadow-xl">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Uploads row */}
          <div className="grid grid-cols-2 gap-3">
            <UploadZone
              accept=".jpg,.jpeg,.png"
              fieldName="image"
              label="Background Image"
              icon="🖼️"
              hint="JPG or PNG · portrait preferred"
              file={imageFile}
              onFile={setImageFile}
            />
            <UploadZone
              accept=".mp3,audio/mpeg"
              fieldName="audio"
              label="Background Music"
              icon="🎵"
              hint="MP3 · max 30 sec used"
              file={audioFile}
              onFile={setAudioFile}
            />
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
              Title (top text)
            </label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder='e.g. DID YOU KNOW?'
              maxLength={80}
              className="w-full bg-[hsl(222,47%,6%)] border border-[hsl(217,33%,18%)] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[hsl(215,20%,38%)] outline-none focus:border-[hsl(0,85%,60%)] transition-colors"
            />
            <p className="text-xs text-[hsl(215,20%,42%)] mt-1">Shows at top with red background</p>
          </div>

          {/* Fact */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
              Fact <span className="text-[hsl(215,20%,40%)] normal-case">(main content)</span>
            </label>
            <textarea
              value={fact}
              onChange={e => setFact(e.target.value)}
              placeholder="Type your interesting fact here..."
              maxLength={300}
              rows={4}
              className="w-full bg-[hsl(222,47%,6%)] border border-[hsl(217,33%,18%)] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[hsl(215,20%,38%)] outline-none focus:border-[hsl(0,85%,60%)] transition-colors resize-none"
            />
            <p className="text-xs text-[hsl(215,20%,42%)] mt-1">
              <span className={fact.length > 240 ? "text-[hsl(0,85%,60%)]" : ""}>{fact.length}</span>/300 · Shows in center with yellow background
            </p>
          </div>

          {/* Fact By */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-2">
              Fact By <span className="text-[hsl(215,20%,40%)] normal-case">(optional)</span>
            </label>
            <input
              type="text"
              value={factBy}
              onChange={e => setFactBy(e.target.value)}
              placeholder='e.g. NASA, Wikipedia, @youraccount'
              maxLength={60}
              className="w-full bg-[hsl(222,47%,6%)] border border-[hsl(217,33%,18%)] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[hsl(215,20%,38%)] outline-none focus:border-[hsl(0,85%,60%)] transition-colors"
            />
            <p className="text-xs text-[hsl(215,20%,42%)] mt-1">Shows at bottom in small white text</p>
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
          <div className="mt-4">
            <div className="h-1 bg-[hsl(217,33%,14%)] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[hsl(0,85%,60%)] to-[hsl(45,100%,51%)] rounded-full transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-[hsl(215,20%,50%)] mt-2 text-center">
              Processing with FFmpeg — this usually takes 20–60 seconds…
            </p>
          </div>
        )}

        {/* Error */}
        {status === "error" && errorMsg && (
          <div className="mt-4 bg-[hsl(0,40%,8%)] border border-[hsl(0,60%,25%)] rounded-xl px-4 py-3 text-sm text-[hsl(0,85%,75%)]">
            ⚠️ {errorMsg}
          </div>
        )}
      </div>

      {/* Video preview + download */}
      {status === "done" && videoUrl && (
        <div className="w-full max-w-md mt-6 space-y-3">
          <div className="bg-[hsl(222,47%,9%)] border border-[hsl(217,33%,18%)] rounded-2xl p-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-[hsl(215,20%,55%)] mb-3">
              Preview
            </p>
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

      {/* Format info */}
      <p className="text-xs text-[hsl(215,20%,30%)] mt-8 text-center">
        Output: 1080×1920 vertical MP4 · 9:16 ratio · AAC audio · H.264 video
      </p>
    </div>
  );
}
