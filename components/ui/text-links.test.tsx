import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TextLinks } from "./text-links";

describe("TextLinks", () => {
  afterEach(cleanup);

  it("opens each link in a new tab without passing on the page", () => {
    render(<TextLinks text={"WhatsApp: https://wa.me/971500000000"} />);
    const link = screen.getByRole("link", { name: "WhatsApp" });
    expect(link.getAttribute("href")).toBe("https://wa.me/971500000000");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("shows nothing when the text has no links", () => {
    const { container } = render(<TextLinks text="Call the office" />);
    expect(container.innerHTML).toBe("");
  });
});
