"use client";

import { useRef, useState } from "react";
import { Loader2, Mic, Paperclip, Send, Square } from "lucide-react";

import { AttachmentChip } from "@/components/assistant/attachment-chip";
import { AudioRecorder } from "@/components/assistant/audio-recorder";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChatState } from "@/lib/assistant/chat-store";
import { useChatAttachments } from "@/lib/hooks/use-chat-attachments";
import type { ChatAttachment } from "@/lib/types/database";
import { cn } from "@/lib/utils";

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.webp,.heic,.pdf,.doc,.docx,.csv,.xlsx";

const TOOL_CLASS =
  "size-11 shrink-0 rounded-full text-muted-foreground hover:text-foreground";

/** The message box: text, files and voice. Typing goes on while RISE answers. */
export function ChatComposer({
  activity,
  onSend,
  onStop,
}: {
  activity: ChatState["activity"];
  /** Answers false when the message was not taken, so the text stays. */
  onSend: (text: string, attachments: ChatAttachment[]) => boolean;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const files = useChatAttachments();
  const fileInput = useRef<HTMLInputElement>(null);

  const busy = activity !== "idle";
  const canSend =
    !busy && !files.uploading && (text.trim() !== "" || files.ready.length > 0);

  function send() {
    if (!canSend || !onSend(text, files.ready)) return;
    setText("");
    files.clear();
  }

  function addRecording(blob: Blob, type: string) {
    setRecording(false);
    const extension = type.includes("mp4") ? "m4a" : "webm";
    files.add([
      new File([blob], `recording-${Date.now()}.${extension}`, { type }),
    ]);
  }

  return (
    <div
      className={cn(
        "border-t border-border px-3 pt-2 pb-3 transition-all md:border-t-0 md:p-4",
        busy && "ai-input-active",
      )}
    >
      {recording && (
        <div className="mb-2">
          <AudioRecorder
            onRecordingComplete={addRecording}
            onCancel={() => setRecording(false)}
          />
        </div>
      )}

      {files.attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {files.attachments.map(
            ({ id, file, status, errorMessage, previewUrl }) => (
              <AttachmentChip
                key={id}
                id={id}
                filename={file.name}
                size_bytes={file.size}
                category={
                  file.type.startsWith("image/")
                    ? "image"
                    : file.type.startsWith("audio/")
                      ? "audio"
                      : "file"
                }
                mime_type={file.type}
                status={status}
                errorMessage={errorMessage}
                previewUrl={previewUrl}
                onRemove={files.remove}
              />
            ),
          )}
        </div>
      )}

      <div className="flex items-end gap-1 rounded-3xl border border-input bg-card p-1.5 shadow-card transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/15">
        <input
          ref={fileInput}
          type="file"
          className="hidden"
          aria-label="Attach files"
          accept={ACCEPTED_TYPES}
          multiple
          onChange={(event) => {
            if (event.target.files) files.add(event.target.files);
            event.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Attach file"
          onClick={() => fileInput.current?.click()}
          className={TOOL_CLASS}
        >
          <Paperclip className="size-5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={recording ? "Cancel recording" : "Record audio"}
          onClick={() => setRecording((current) => !current)}
          className={cn(
            TOOL_CLASS,
            recording &&
              "bg-destructive/10 text-destructive hover:text-destructive",
          )}
        >
          <Mic className="size-5" />
        </Button>

        <Textarea
          aria-label="Message"
          placeholder="Ask RISE anything…"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter also confirms a word in Arabic and other keyboards that compose.
            if (
              event.key !== "Enter" ||
              event.shiftKey ||
              event.nativeEvent.isComposing
            )
              return;
            event.preventDefault();
            send();
          }}
          rows={1}
          className="max-h-[120px] min-h-[44px] min-w-0 flex-1 resize-none border-0 bg-transparent px-2 shadow-none focus-visible:border-0 focus-visible:ring-0"
        />

        {activity === "answering" ? (
          <Button
            type="button"
            onClick={onStop}
            size="icon"
            aria-label="Stop generating"
            className="size-11 shrink-0 rounded-full"
          >
            <Square className="size-4 fill-current" />
          </Button>
        ) : (
          <Button
            type="button"
            onClick={send}
            disabled={!canSend}
            size="icon"
            aria-label="Send message"
            className="size-11 shrink-0 rounded-full"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
          </Button>
        )}
      </div>
      <p className="mt-2 hidden text-center text-xs text-muted-foreground md:block">
        Press Enter to send · Shift+Enter for new line
      </p>
    </div>
  );
}
