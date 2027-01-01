"use client";

import { useEffect, useRef, useState } from "react";
import { UploadedFileSchema } from "@/lib/assistant/messages";
import { shrinkPhoto } from "@/lib/avatar-image";
import type { ChatAttachment } from "@/lib/types/database";

export type PendingAttachment = {
  id: string;
  file: File;
  status: "uploading" | "done" | "error";
  errorMessage?: string;
  previewUrl?: string;
  result?: ChatAttachment;
};

/** Vercel refuses a request over 4.5 MB before the upload route can answer. */
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;
/** Large enough to read a receipt or a screenshot. */
const PHOTO_MAX_SIDE = 2048;

const TOO_LARGE = "Too large. Files can be up to 4 MB.";
const UPLOAD_FAILED = "Upload failed. Please try again.";
/** The route answers in one short line. Anything longer is a server's error page. */
const MAX_ERROR_LENGTH = 200;

/** Files waiting to go out with the next message. Each uploads as soon as it is added. */
export function useChatAttachments() {
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [sessionId] = useState(() => crypto.randomUUID());

  const latest = useRef(attachments);
  useEffect(() => {
    latest.current = attachments;
  }, [attachments]);
  useEffect(() => () => latest.current.forEach(releasePreview), []);

  async function upload({ id, file }: PendingAttachment) {
    const settle = (changes: Partial<PendingAttachment>) =>
      setAttachments((current) =>
        current.map((attachment) => (attachment.id === id ? { ...attachment, ...changes } : attachment)),
      );
    try {
      const sent = file.type.startsWith("image/")
        ? await shrinkPhoto(file, PHOTO_MAX_SIDE, file.name)
        : file;
      if (sent.size > MAX_REQUEST_BYTES) {
        settle({ status: "error", errorMessage: TOO_LARGE });
        return;
      }
      const body = new FormData();
      body.append("file", sent);
      body.append("session_id", sessionId);
      const response = await fetch("/api/ai/upload", { method: "POST", body });
      if (!response.ok) {
        const reason = (await response.text()).trim();
        settle({
          status: "error",
          errorMessage: reason && reason.length <= MAX_ERROR_LENGTH ? reason : UPLOAD_FAILED,
        });
        return;
      }
      const uploaded = UploadedFileSchema.safeParse(await response.json());
      settle(
        uploaded.success
          ? { status: "done", result: { ...uploaded.data, id } }
          : { status: "error", errorMessage: UPLOAD_FAILED },
      );
    } catch {
      settle({ status: "error", errorMessage: UPLOAD_FAILED });
    }
  }

  function add(files: Iterable<File>) {
    const added = Array.from(files, (file): PendingAttachment => ({
      id: crypto.randomUUID(),
      file,
      status: "uploading",
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
    }));
    setAttachments((current) => [...current, ...added]);
    for (const attachment of added) void upload(attachment);
  }

  function remove(id: string) {
    attachments.filter((attachment) => attachment.id === id).forEach(releasePreview);
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }

  function clear() {
    attachments.forEach(releasePreview);
    setAttachments([]);
  }

  return {
    attachments,
    /** Uploaded and ready to send. */
    ready: attachments.flatMap(({ result }) => (result ? [result] : [])),
    uploading: attachments.some(({ status }) => status === "uploading"),
    add,
    remove,
    clear,
  };
}

function releasePreview({ previewUrl }: PendingAttachment) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
}
