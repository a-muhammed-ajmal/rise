import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";

import {
  emptyBin,
  loadRecycleBin,
  purgeFromBin,
  restoreFromBin,
  type BinItem,
} from "@/lib/data/recycle-bin";
import { RecycleBinView } from "./recycle-bin-view";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn(() => ({})) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/data/recycle-bin", async (original) => ({
  ...(await original<typeof import("@/lib/data/recycle-bin")>()),
  loadRecycleBin: vi.fn(),
  restoreFromBin: vi.fn(),
  purgeFromBin: vi.fn(),
  emptyBin: vi.fn(),
}));

const item = (over: Partial<BinItem>): BinItem => ({
  entity: "task",
  id: "t1",
  label: "Call the bank",
  deletedAt: "2026-11-18T10:00:00Z",
  ...over,
});
const goal = item({ entity: "goal", id: "g1", label: "Launch" });

function renderBin(items: BinItem[]) {
  vi.mocked(loadRecycleBin).mockResolvedValue({ items, truncated: [] });
  return render(
    <RecycleBinView initial={{ data: { items, truncated: [] }, loadedAt: Date.now() }} />,
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("RecycleBinView", () => {
  it("says so when nothing was deleted", () => {
    renderBin([]);
    expect(screen.getByText("Nothing here")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /empty bin/i })).toBeNull();
  });

  it("finds an item by its name or its kind", () => {
    renderBin([item({}), goal]);
    const find = screen.getByLabelText("Find a deleted item");

    fireEvent.change(find, { target: { value: "bank" } });
    expect(screen.getByText("Call the bank")).toBeTruthy();
    expect(screen.queryByText("Launch")).toBeNull();

    fireEvent.change(find, { target: { value: "goal" } });
    expect(screen.queryByText("Call the bank")).toBeNull();
    expect(screen.getByText("Launch")).toBeTruthy();
  });

  it("restores an item and reloads the list", async () => {
    vi.mocked(restoreFromBin).mockResolvedValue("restored");
    renderBin([item({}), goal]);
    vi.mocked(loadRecycleBin).mockResolvedValue({ items: [goal], truncated: [] });

    fireEvent.click(screen.getByRole("button", { name: "Restore Call the bank" }));

    await waitFor(() => expect(screen.queryByText("Call the bank")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith('Restored "Call the bank"');
  });

  it("explains a restore that would clash with a live name", async () => {
    vi.mocked(restoreFromBin).mockResolvedValue("name_taken");
    renderBin([item({ entity: "payment_method", label: "Cash" })]);

    fireEvent.click(screen.getByRole("button", { name: "Restore Cash" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("already exists")),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("never reports a failed restore as done", async () => {
    vi.mocked(restoreFromBin).mockRejectedValue(new Error("offline"));
    renderBin([item({})]);

    fireEvent.click(screen.getByRole("button", { name: "Restore Call the bank" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("Call the bank")).toBeTruthy();
  });

  it("asks before it destroys anything, and names what goes with it", async () => {
    vi.mocked(purgeFromBin).mockResolvedValue(true);
    renderBin([goal]);

    fireEvent.click(screen.getByRole("button", { name: "Delete Launch for good" }));
    expect(screen.getByText(/milestones go with it/)).toBeTruthy();
    expect(purgeFromBin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(purgeFromBin).toHaveBeenCalledTimes(1));
    expect(vi.mocked(purgeFromBin).mock.calls[0][1]).toEqual(goal);
  });

  it("empties the bin only after a second confirmation", async () => {
    vi.mocked(emptyBin).mockResolvedValue(2);
    renderBin([item({}), goal]);

    fireEvent.click(screen.getByRole("button", { name: /empty bin/i }));
    expect(emptyBin).not.toHaveBeenCalled();

    const confirm = screen.getAllByRole("button", { name: "Empty bin" }).at(-1);
    if (confirm) fireEvent.click(confirm);
    await waitFor(() => expect(emptyBin).toHaveBeenCalledTimes(1));
  });
});
