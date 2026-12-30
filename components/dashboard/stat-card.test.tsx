import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { CheckSquare } from "lucide-react";

vi.mock("next/link", () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: ({ href, children, className }: any) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { StatCard } from "./stat-card";

describe("StatCard", () => {
  afterEach(cleanup);

  const tiles = [
    { href: "/productivity", label: "Tasks", value: "4", caption: "Due today", accent: "tasks" },
    { href: "/wellness", label: "Habits", value: "0/14", caption: "Done today", accent: "wellness" },
    { href: "/finance", label: "Net worth", value: "4,899.51", caption: "AED", accent: "finance" },
  ] as const;

  it("renders label, value and caption, and links to the module page", () => {
    render(<StatCard {...tiles[2]} icon={CheckSquare} />);
    expect(screen.getByText("Net worth")).toBeDefined();
    expect(screen.getByText("4,899.51")).toBeDefined();
    expect(screen.getByText("AED").className).toContain("text-muted-foreground");
    expect(screen.getByText("AED").className).toBe(screen.getByText("Net worth").className);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/finance");
  });

  it("gives every tile the same parts in the same styles", () => {
    const shapes = tiles.map((tile) => {
      const { container, unmount } = render(<StatCard {...tile} icon={CheckSquare} />);
      const shape = [
        ...container.querySelectorAll("[data-slot='icon-tile'], p"),
      ].map((el) => el.className.replace(/tone-\w+/, "tone"));
      unmount();
      return shape;
    });
    expect(shapes[0]).toHaveLength(4);
    expect(shapes[1]).toEqual(shapes[0]);
    expect(shapes[2]).toEqual(shapes[0]);
  });

  it("renders a danger caption for alerts", () => {
    render(
      <StatCard {...tiles[0]} icon={CheckSquare} caption="2 overdue" captionTone="danger" />,
    );
    expect(screen.getByText("2 overdue").className).toContain("text-destructive");
  });
});
