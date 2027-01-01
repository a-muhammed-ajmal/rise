"use client";

import { useEffect, useState } from "react";
import { FileText, Loader2, Music } from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import type { ChatAttachment } from "@/lib/types/database";
import { formatBytes } from "./attachment-chip";

const LINK_SECONDS = 3600;

/** A temporary link to a file in the private bucket. */
function useSignedUrl(path: string): string | null {
  const [signed, setSigned] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    let current = true;
    void createClient()
      .storage.from("chat-attachments")
      .createSignedUrl(path, LINK_SECONDS)
      .then(({ data }) => {
        if (current && data) setSigned({ path, url: data.signedUrl });
      });
    return () => {
      current = false;
    };
  }, [path]);
  return signed?.path === path ? signed.url : null;
}

/** The files sent with a message: pictures, recordings and documents. */
export function MessageAttachments({ attachments }: { attachments: readonly ChatAttachment[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {attachments.map((attachment) => {
        if (attachment.category === "image") return <Picture key={attachment.id} file={attachment} />;
        if (attachment.category === "audio") return <Recording key={attachment.id} file={attachment} />;
        return <Document key={attachment.id} file={attachment} />;
      })}
    </div>
  );
}

function Picture({ file }: { file: ChatAttachment }) {
  const url = useSignedUrl(file.storage_path);
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={file.filename} className="max-h-[200px] max-w-[200px] object-cover" />
      ) : (
        <div className="flex size-16 items-center justify-center rounded-lg bg-muted">
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

function Document({ file }: { file: ChatAttachment }) {
  const url = useSignedUrl(file.storage_path);
  return (
    <a
      href={url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 rounded-lg border-[1.5px] border-border bg-card px-3 py-2 text-xs shadow-card transition-colors hover:border-[var(--border-brand)]"
    >
      <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="max-w-[140px] truncate">{file.filename}</span>
      <span className="shrink-0 text-muted-foreground">{formatBytes(file.size_bytes)}</span>
    </a>
  );
}

function Recording({ file }: { file: ChatAttachment }) {
  const url = useSignedUrl(file.storage_path);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-center gap-2 rounded-lg border-[1.5px] border-border bg-card px-3 py-2 text-xs shadow-card">
        <Music className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
        {url ? (
          <audio controls className="h-8 flex-1" title={file.filename}>
            <source src={url} type={file.mime_type} />
          </audio>
        ) : (
          <span className="text-muted-foreground">{file.filename}</span>
        )}
      </div>
      {file.transcript && (
        <div className="px-3">
          <button
            type="button"
            aria-expanded={transcriptOpen}
            onClick={() => setTranscriptOpen((open) => !open)}
            className="text-xs text-brand-text hover:underline"
          >
            {transcriptOpen ? "Hide transcript" : "Show transcript"}
          </button>
          {transcriptOpen && (
            <p className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">{file.transcript}</p>
          )}
        </div>
      )}
    </div>
  );
}
