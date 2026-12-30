import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { CheckSquare } from "lucide-react";

import { StatCard } from "./stat-card";

describe("StatCard", () => {
  afterEach(cleanup);

  const tiles = [
    { href: "/productivity", label: "Tasks", value: "1/5", accent: "tasks" },
    { href: "/wellness", label: "Habits", value: "0/14", accent: "wellness" },
    { href: "/productivity", label: "All tasks", value: "11", accent: "goals" },
  ] as const;

  it("shows only the label and the figure, and links to the module page", () => {
    render(<StatCard {...tiles[1]} icon={CheckSquare} />);
    const link = screen.getByRole("link");
    expect(link.textContent).toBe("Habits0/14");
    expect(link.getAttribute("href")).toBe("/wellness");
  });

  it("gives every tile the same shape and its own colour", () => {
    const classes = tiles.map((tile) => {
      const { container, unmount } = render(<StatCard {...tile} icon={CheckSquare} />);
      const all = [...container.querySelectorAll("a, span")].map((el) => el.className);
      unmount();
      return all;
    });
    const shape = (list: string[]) => list.map((c) => c.replace(/tone-\w+/, "tone"));
    expect(shape(classes[1])).toEqual(shape(classes[0]));
    expect(shape(classes[2])).toEqual(shape(classes[0]));
    expect(new Set(classes.map((c) => c[0])).size).toBe(3);
  });
});
