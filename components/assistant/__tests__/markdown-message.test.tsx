import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MarkdownMessage } from "../markdown-message";

const REPORT = `### 1. Executive Summary

| Metric | Amount (AED) |
| :--- | :--- |
| **Total Income** | **AED 2,600.00** |
| **Total Expenses** | **AED 2,126.96** |

See [docs](https://example.com) and <script>alert(1)</script>`;

describe("MarkdownMessage", () => {
  afterEach(cleanup);

  it("renders a markdown table as a real table with bold cells", () => {
    render(<MarkdownMessage content={REPORT} />);
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByRole("columnheader", { name: "Metric" })).toBeTruthy();
    expect(screen.getByText("AED 2,600.00").tagName).toBe("STRONG");
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  it("opens links in a new tab and drops raw HTML", () => {
    const { container } = render(<MarkdownMessage content={REPORT} />);
    const link = screen.getByRole("link", { name: "docs" });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(container.querySelector("script")).toBeNull();
  });
});
