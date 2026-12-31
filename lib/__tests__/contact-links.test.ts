import { describe, expect, it } from "vitest";
import { linksInText } from "@/lib/contact-links";

describe("linksInText", () => {
  it("returns nothing for empty text or text without links", () => {
    expect(linksInText(null)).toEqual([]);
    expect(linksInText(undefined)).toEqual([]);
    expect(linksInText("")).toEqual([]);
    expect(linksInText("Call the office")).toEqual([]);
  });

  it("names WhatsApp, LinkedIn, Gmail and website links, in order", () => {
    const text = [
      "LinkedIn: https://ae.linkedin.com/in/someone-123",
      "WhatsApp: https://wa.me/971500000000",
      "Website: https://www.example.com/about-us/",
      "Email: https://mail.google.com/mail/#all/abc",
    ].join("\n");
    expect(linksInText(text)).toEqual([
      { kind: "linkedin", label: "LinkedIn", url: "https://ae.linkedin.com/in/someone-123" },
      { kind: "whatsapp", label: "WhatsApp", url: "https://wa.me/971500000000" },
      { kind: "website", label: "example.com", url: "https://www.example.com/about-us/" },
      { kind: "email", label: "Gmail", url: "https://mail.google.com/mail/#all/abc" },
    ]);
  });

  it("tells a company page and the inbox from a profile", () => {
    const labels = linksInText(
      "https://www.linkedin.com/company/acme https://www.linkedin.com/messaging/",
    ).map((link) => link.label);
    expect(labels).toEqual(["LinkedIn page", "LinkedIn messages"]);
  });

  it("does not trust a look-alike host", () => {
    expect(linksInText("https://linkedin.com.example.org/in/x")[0]).toMatchObject({
      kind: "website",
      label: "linkedin.com.example.org",
    });
    expect(linksInText("https://notwa.me/1")[0].kind).toBe("website");
  });

  it("leaves out the punctuation around a link but keeps brackets inside it", () => {
    expect(linksInText("See (https://example.com/a).")[0].url).toBe("https://example.com/a");
    expect(linksInText("https://example.com/a_(b)")[0].url).toBe("https://example.com/a_(b)");
  });

  it("lists a repeated address once and numbers repeated names", () => {
    const text =
      "https://www.linkedin.com/in/a https://www.linkedin.com/in/b https://www.linkedin.com/in/a";
    expect(linksInText(text).map((link) => link.label)).toEqual(["LinkedIn 1", "LinkedIn 2"]);
  });

  it("ignores other schemes and broken addresses", () => {
    expect(linksInText("javascript:alert(1) ftp://example.com https://[bad")).toEqual([]);
  });
});
