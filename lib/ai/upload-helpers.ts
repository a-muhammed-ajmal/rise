import { GoogleGenAI } from "@google/genai";
import { GEMINI_MODEL } from "@/lib/ai/models";
import type {
  ChatAttachment,
  ChatAttachmentCategory,
} from "@/lib/types/database";

// ─── MIME allowlists ───────────────────────────────────────────────────────

const IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const FILE_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

const AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/wav",
  "audio/webm",
  "audio/ogg",
]);

const SIZE_LIMITS: Record<ChatAttachmentCategory, number> = {
  image: 10 * 1024 * 1024, // 10 MB
  file: 20 * 1024 * 1024, // 20 MB
  audio: 50 * 1024 * 1024, // 50 MB
};

// Largest ceiling across every category — used as a cheap pre-read guard before
// the exact per-category limit is known.
export const MAX_UPLOAD_BYTES = Math.max(...Object.values(SIZE_LIMITS));

// ─── Storage path safety ───────────────────────────────────────────────────

// session_id is interpolated into the object key, so it must be a single safe
// path segment — no separators, no traversal.
export function isSafeSessionId(sessionId: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(sessionId);
}

// ─── MIME resolution ───────────────────────────────────────────────────────

// Magic bytes cannot tell an audio-only WebM/Ogg/MP4 container from a video
// one, so `file-type` reports a voice recording as "video/webm". The browser
// knows it recorded audio, so when it says `audio/*` we trust that for these
// containers only. Anything else still goes by the sniffed bytes.
const VIDEO_TO_AUDIO_CONTAINER: Record<string, string> = {
  "video/webm": "audio/webm",
  "video/ogg": "audio/ogg",
  "video/mp4": "audio/mp4",
};

export function resolveUploadMime(
  detected: string | undefined,
  reported: string,
): string | null {
  const reportedBase = reported.split(";")[0].trim().toLowerCase();
  if (detected) {
    const audioAlias = VIDEO_TO_AUDIO_CONTAINER[detected];
    if (audioAlias && reportedBase.startsWith("audio/")) return audioAlias;
    return detected;
  }
  // No magic bytes (plain-text CSV): accept the browser's text/* report.
  return reportedBase.startsWith("text/") ? reportedBase : null;
}

// ─── MIME validation ───────────────────────────────────────────────────────

type ValidationOk = { category: ChatAttachmentCategory };
type ValidationErr = { error: string; status: number };

export function validateMimeAndSize(
  mime: string,
  bytes: number,
): ValidationOk | ValidationErr {
  let category: ChatAttachmentCategory;

  if (IMAGE_MIMES.has(mime)) {
    category = "image";
  } else if (FILE_MIMES.has(mime)) {
    category = "file";
  } else if (AUDIO_MIMES.has(mime)) {
    category = "audio";
  } else {
    return {
      error: `File type "${mime}" is not supported. Allowed: images (jpg/png/webp/heic), documents (pdf/doc/docx/csv/xlsx), audio (mp3/m4a/wav/webm).`,
      status: 415,
    };
  }

  if (bytes > SIZE_LIMITS[category]) {
    const limitMB = SIZE_LIMITS[category] / (1024 * 1024);
    return {
      error: `File too large. Maximum size for ${category}s is ${limitMB} MB.`,
      status: 413,
    };
  }

  return { category };
}

// ─── CSV cell escaping ─────────────────────────────────────────────────────

function escapeCsvCell(text: string): string {
  if (text.includes(",") || text.includes('"') || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

// Spreadsheet cells arrive typed. Dates become ISO (YYYY-MM-DD): this text is
// read by the model, not shown in the UI, so the unambiguous form wins.
function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? "" : cell.toISOString().slice(0, 10);
  }
  return String(cell);
}

// ─── Text extraction ───────────────────────────────────────────────────────

export async function extractText(
  buf: Buffer,
  mime: string,
): Promise<string | undefined> {
  try {
    if (mime === "application/pdf") {
      const pdfParse = (await import("pdf-parse")).default;
      const result = await pdfParse(buf);
      return result.text.trim() || undefined;
    }

    if (
      mime === "application/msword" ||
      mime ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer: buf });
      return result.value.trim() || undefined;
    }

    if (mime === "text/csv" || mime === "application/vnd.ms-excel") {
      return buf.toString("utf-8");
    }

    if (
      mime ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ) {
      // read-excel-file: unzips with fflate, no archiver/unzipper/glob tree.
      const { readSheet } = await import("read-excel-file/node");
      const sheet = await readSheet(buf); // first sheet
      const rows = sheet
        .filter((row) => row.some((cell) => cellText(cell) !== ""))
        .map((row) => row.map((cell) => escapeCsvCell(cellText(cell))).join(","));
      return rows.join("\n") || undefined;
    }
  } catch {
    // Extraction failure is non-fatal — the file is still stored
    return undefined;
  }

  return undefined;
}

// ─── Audio transcription via Gemini ───────────────────────────────────────

export async function transcribeAudio(
  buf: Buffer,
  mime: string,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is required");
  const genai = new GoogleGenAI({ apiKey });
  const audioB64 = buf.toString("base64");

  const result = await genai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: mime, data: audioB64 } },
          {
            text: "Transcribe this audio verbatim. Return only the transcript, no commentary, labels, or timestamps.",
          },
        ],
      },
    ],
  });

  return result.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

// Re-export the type so the route can use it without importing from database.ts
export type { ChatAttachment, ChatAttachmentCategory };
