"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export type AudioRecorderProps = {
  onRecordingComplete: (blob: Blob, mimeType: string) => void;
  onCancel: () => void;
};

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// Safari before 18.4 records only MP4. Undefined lets the browser choose.
function pickMimeType(): string | undefined {
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
}

export function AudioRecorder({ onRecordingComplete, onCancel }: AudioRecorderProps) {
  const [elapsed, setElapsed] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const complete = useEffectEvent(onRecordingComplete);
  const giveUp = useEffectEvent(onCancel);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        if (!cancelled) {
          toast.error("Microphone access denied. Please allow microphone permissions and try again.");
          giveUp();
        }
        return;
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const recorder = new MediaRecorder(stream, { mimeType: pickMimeType() });
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        // Closing the recorder, or leaving the page, throws the recording away.
        if (cancelled) return;
        const type = recorder.mimeType || "audio/webm";
        complete(new Blob(chunksRef.current, { type }), type);
      };

      recorder.start(100); // collect chunks every 100ms

      timerRef.current = setInterval(() => {
        setElapsed((prev) => prev + 1);
      }, 1000);
    }

    void start();

    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function handleStop() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }

  function handleCancel() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (mediaRecorderRef.current?.state === "recording") {
      // Remove the onstop handler so onRecordingComplete is not called
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onCancel();
  }

  return (
    <div
      className="flex items-center gap-3 rounded-3xl border-[1.5px] border-border bg-card p-1.5 pl-4 shadow-card"
      role="status"
      aria-label={`Recording ${formatElapsed(elapsed)}`}
    >
      {/* Recording indicator — destructive tint so it reads as "live" */}
      <span className="relative flex h-3 w-3 shrink-0" aria-hidden>
        <span className="absolute inset-0 animate-ping rounded-full bg-destructive/50" />
        <span className="relative h-3 w-3 rounded-full bg-destructive" />
      </span>

      {/* Elapsed timer */}
      <span className="font-mono text-sm tabular-nums text-foreground">
        {formatElapsed(elapsed)}
      </span>

      {/* Animated level bars */}
      <span className="flex h-6 flex-1 items-center gap-[3px]" aria-hidden>
        {Array.from({ length: 18 }, (_, i) => (
          <span
            key={i}
            className="w-[3px] flex-1 max-w-[3px] animate-pulse rounded-full bg-brand"
            style={{
              height: `${30 + ((i * 37) % 70)}%`,
              animationDelay: `${(i % 6) * 120}ms`,
            }}
          />
        ))}
      </span>

      {/* Cancel */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Cancel recording"
        onClick={handleCancel}
        className="h-11 w-11 shrink-0 rounded-full text-muted-foreground"
      >
        <X className="w-4 h-4" />
      </Button>

      {/* Stop */}
      <Button
        type="button"
        size="icon"
        aria-label="Stop recording"
        onClick={handleStop}
        className="h-11 w-11 shrink-0 rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
        <Square className="w-4 h-4 fill-current" />
      </Button>
    </div>
  );
}
