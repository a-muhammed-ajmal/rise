"use client";

import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

// Elements are styled with the app's tokens so replies read like the rest of
// RISE: semibold at most, navy/gold brand colours, tinted table headers.
const components: Components = {
  p: ({ node: _node, className, ...props }) => (
    <p className={cn("leading-relaxed", className)} {...props} />
  ),
  h1: ({ node: _node, ...props }) => (
    <h3 className="text-base font-semibold tracking-tight pt-1" {...props} />
  ),
  h2: ({ node: _node, ...props }) => (
    <h3 className="text-base font-semibold tracking-tight pt-1" {...props} />
  ),
  h3: ({ node: _node, ...props }) => (
    <h4 className="text-sm font-semibold uppercase tracking-wide text-brand-text pt-1" {...props} />
  ),
  h4: ({ node: _node, ...props }) => (
    <h4 className="text-sm font-semibold pt-1" {...props} />
  ),
  strong: ({ node: _node, ...props }) => (
    <strong className="font-semibold" {...props} />
  ),
  ul: ({ node: _node, ...props }) => (
    <ul className="list-disc pl-5 space-y-1 marker:text-muted-foreground" {...props} />
  ),
  ol: ({ node: _node, ...props }) => (
    <ol className="list-decimal pl-5 space-y-1 marker:text-muted-foreground" {...props} />
  ),
  hr: ({ node: _node, ...props }) => (
    <hr className="border-border my-1" {...props} />
  ),
  blockquote: ({ node: _node, ...props }) => (
    <blockquote
      className="border-l-[3px] border-[var(--brand-accent)] pl-3 text-muted-foreground"
      {...props}
    />
  ),
  a: ({ node: _node, ...props }) => (
    <a
      className="text-brand-text underline underline-offset-2 break-all"
      target="_blank"
      rel="noopener noreferrer"
      {...props}
    />
  ),
  code: ({ node: _node, className, ...props }) => (
    <code
      className={cn(
        "rounded-md bg-muted px-1.5 py-0.5 text-[0.85em] font-mono",
        className,
      )}
      {...props}
    />
  ),
  pre: ({ node: _node, ...props }) => (
    <pre
      className="overflow-x-auto rounded-xl bg-muted p-3 text-xs [&_code]:bg-transparent [&_code]:p-0"
      {...props}
    />
  ),
  // Wide tables scroll sideways inside the bubble instead of stretching it.
  table: ({ node: _node, ...props }) => (
    <div className="-mx-1 overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-max border-collapse text-[13px]" {...props} />
    </div>
  ),
  thead: ({ node: _node, ...props }) => (
    <thead className="bg-brand-tint" {...props} />
  ),
  th: ({ node: _node, ...props }) => (
    <th
      className="px-3 py-2 text-left text-xs font-semibold text-brand-text whitespace-nowrap"
      {...props}
    />
  ),
  td: ({ node: _node, ...props }) => (
    <td className="px-3 py-2 border-t border-border tabular-nums" {...props} />
  ),
};

export function MarkdownMessage({ content }: { content: string }) {
  return (
    <div className="space-y-2.5 text-[15px] break-words">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
        {content}
      </Markdown>
    </div>
  );
}
