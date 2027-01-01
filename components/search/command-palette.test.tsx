import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { searchEverything } from "@/lib/data/search";
import { CommandPalette } from "./command-palette";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/current-user", () => ({ currentUserId: async () => "u1" }));
vi.mock("@/lib/data/search", async (original) => ({
  ...(await original<typeof import("@/lib/data/search")>()),
  searchEverything: vi.fn(),
}));

const onOpenChange = vi.fn();
function openPalette(type?: string) {
  render(<CommandPalette open onOpenChange={onOpenChange} />);
  const box = screen.getByRole("combobox");
  if (type) fireEvent.change(box, { target: { value: type } });
  return box;
}

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(searchEverything).mockResolvedValue([
    { kind: "task", id: "t1", title: "Call the bank", detail: "Ask about the card", inTitle: true },
    { kind: "contact", id: "c1", title: "Sara", detail: "Bank of Dubai", inTitle: false },
  ]);
});
afterEach(cleanup);

describe("CommandPalette", () => {
  it("offers pages and quick actions before anything is typed", () => {
    openPalette();
    expect(screen.getByRole("option", { name: /Add task/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Recycle bin/ })).toBeTruthy();
    expect(searchEverything).not.toHaveBeenCalled();
  });

  it("opens the first result with Enter", async () => {
    const box = openPalette("bank");
    await screen.findByText("Call the bank");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/productivity?task=t1");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("moves with the arrow keys and wraps around", async () => {
    const box = openPalette("bank");
    await screen.findByText("Call the bank");
    const selected = () => screen.getByRole("option", { selected: true }).textContent;

    expect(selected()).toContain("Call the bank");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(selected()).toContain("Sara");
    fireEvent.keyDown(box, { key: "ArrowUp" });
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect(selected()).toContain("Ask the assistant");
  });

  it("does not run a command while a word is being composed", async () => {
    const box = openPalette("bank");
    await screen.findByText("Call the bank");
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    expect(push).not.toHaveBeenCalled();
  });

  it("searches once for the last thing typed", async () => {
    const box = openPalette("ba");
    fireEvent.change(box, { target: { value: "bank" } });
    await screen.findByText("Call the bank");
    expect(searchEverything).toHaveBeenCalledTimes(1);
    expect(vi.mocked(searchEverything).mock.calls[0][1].text).toBe("bank");
  });

  it("says when nothing matches, and still offers the assistant", async () => {
    vi.mocked(searchEverything).mockResolvedValue([]);
    openPalette("zzzz");
    await screen.findByText("No records match that.");
    expect(screen.getByRole("option", { name: /Ask the assistant/ })).toBeTruthy();
  });

  it("tells a failed search apart from an empty one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(searchEverything).mockRejectedValue(new Error("offline"));
    openPalette("bank");
    await screen.findByText(/Could not search/);
    expect(screen.queryByText("No records match that.")).toBeNull();
  });
});
