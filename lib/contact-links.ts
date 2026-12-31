// Links written in free text (contact notes, task descriptions), so a screen can
// show them as buttons. The text itself stays the only place they are stored.

export type TextLinkKind = "whatsapp" | "linkedin" | "email" | "website";

export type TextLink = { kind: TextLinkKind; url: string; label: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function trimUrl(raw: string): string {
  let url = raw.replace(/[.,;:!?]+$/, "");
  // "(https://example.com)" ends in a bracket the address does not own.
  while (url.endsWith(")") && !url.includes("(")) {
    url = url.slice(0, -1).replace(/[.,;:!?]+$/, "");
  }
  return url;
}

function describe(parsed: URL): Pick<TextLink, "kind" | "label"> {
  const host = parsed.hostname.replace(/^www\./, "");
  if (hostMatches(host, "wa.me") || hostMatches(host, "whatsapp.com")) {
    return { kind: "whatsapp", label: "WhatsApp" };
  }
  if (hostMatches(host, "linkedin.com")) {
    if (parsed.pathname.startsWith("/company/")) return { kind: "linkedin", label: "LinkedIn page" };
    if (parsed.pathname.startsWith("/messaging")) return { kind: "linkedin", label: "LinkedIn messages" };
    return { kind: "linkedin", label: "LinkedIn" };
  }
  if (host === "mail.google.com") return { kind: "email", label: "Gmail" };
  return { kind: "website", label: host };
}

/** Web links in the text, in order, each address once. Only http and https. */
export function linksInText(text: string | null | undefined): TextLink[] {
  if (!text) return [];
  const links = new Map<string, TextLink>();
  for (const [raw] of text.matchAll(URL_PATTERN)) {
    const url = trimUrl(raw);
    if (links.has(url) || !URL.canParse(url)) continue;
    links.set(url, { url, ...describe(new URL(url)) });
  }
  return numberRepeats([...links.values()]);
}

/** Two people in one task both read "LinkedIn": number them so each is clear. */
function numberRepeats(links: TextLink[]): TextLink[] {
  const total = new Map<string, number>();
  for (const { label } of links) total.set(label, (total.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return links.map((link) => {
    if ((total.get(link.label) ?? 0) < 2) return link;
    const position = (seen.get(link.label) ?? 0) + 1;
    seen.set(link.label, position);
    return { ...link, label: `${link.label} ${position}` };
  });
}
