import { describe, expect, it } from "vitest";
import { conversationTitle } from "../conversation-title";

describe("conversationTitle", () => {
  it("uses the first user message and collapses whitespace", () => {
    expect(
      conversationTitle([
        { role: "assistant", content: "Hi" },
        { role: "user", content: "  Log   lunch\nAED 30 " },
      ]),
    ).toBe("Log lunch AED 30");
  });

  it("truncates long titles", () => {
    const title = conversationTitle([{ role: "user", content: "x".repeat(200) }]);
    expect(title).toHaveLength(60);
    expect(title?.endsWith("…")).toBe(true);
  });

  it("labels a text-less message that carries an attachment", () => {
    expect(
      conversationTitle([{ role: "user", content: "", attachments: [{}] }]),
    ).toBe("Attachment");
  });

  it("returns null for empty, unreadable or assistant-only conversations", () => {
    expect(conversationTitle([])).toBeNull();
    expect(conversationTitle("nope")).toBeNull();
    expect(conversationTitle(null)).toBeNull();
    expect(conversationTitle([{ role: "assistant", content: "Hello" }])).toBeNull();
    expect(conversationTitle([{ bad: true }, { role: "user", content: "  " }])).toBeNull();
  });
});
