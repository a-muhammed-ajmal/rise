import { Globe, Link2, Mail, MessageCircle, type LucideIcon } from "lucide-react";
import { linksInText, type TextLinkKind } from "@/lib/contact-links";

const ICONS: Record<TextLinkKind, LucideIcon> = {
  whatsapp: MessageCircle,
  linkedin: Link2,
  email: Mail,
  website: Globe,
};

/** The web links written in a text, as buttons that open in a new tab. */
export function TextLinks({ text }: { text: string | null | undefined }) {
  const links = linksInText(text);
  if (links.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Links">
      {links.map(({ kind, label, url }) => {
        const Icon = ICONS[kind];
        return (
          <li key={url} className="min-w-0 max-w-full">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title={url}
              className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium text-brand-text outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25 md:min-h-9"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
