import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PageSync } from "./page-sync";

const { refresh, useLiveRefresh } = vi.hoisted(() => ({
  refresh: vi.fn(),
  useLiveRefresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/hooks/use-live-refresh", () => ({ useLiveRefresh }));

beforeEach(() => vi.clearAllMocks());

describe("PageSync", () => {
  it("shows nothing and reloads nothing when the page has just loaded", () => {
    const { container } = render(<PageSync tables={["habits", "goals"]} loadedAt={Date.now()} failed={[]} />);
    expect(container.innerHTML).toBe("");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reloads once when the page comes from the router cache", () => {
    const { rerender } = render(<PageSync tables={["habits", "goals"]} loadedAt={Date.now() - 60_000} failed={[]} />);
    rerender(<PageSync tables={["habits", "goals"]} loadedAt={Date.now() - 50_000} failed={[]} />);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("names what could not be loaded and tries again", () => {
    render(<PageSync tables={["habits", "goals"]} loadedAt={Date.now()} failed={["Habits", "Goals"]} />);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load: Habits, Goals.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("listens to the tables the page shows", () => {
    render(<PageSync tables={["habits", "goals"]} loadedAt={Date.now()} failed={[]} />);
    expect(useLiveRefresh.mock.calls[0][0]).toEqual(["habits", "goals"]);
  });
});
