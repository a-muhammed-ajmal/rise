import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const toastError = vi.hoisted(() => vi.fn());
let search = "";

vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { useLinkedRecord, useLinkParam } from "../use-link-param";

function visit(path: string) {
  window.history.replaceState(null, "", path);
  search = window.location.search;
}

beforeEach(() => {
  toastError.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("useLinkParam", () => {
  it("runs once with the value and takes it out of the address", () => {
    visit("/crm?add=contact&keep=1#top");
    const onValue = vi.fn();
    const { rerender } = renderHook(() => useLinkParam("add", onValue));
    rerender();
    expect(onValue).toHaveBeenCalledExactlyOnceWith("contact");
    expect(window.location.search + window.location.hash).toBe("?keep=1#top");
  });

  it("does nothing without the parameter", () => {
    visit("/crm");
    const onValue = vi.fn();
    renderHook(() => useLinkParam("add", onValue));
    expect(onValue).not.toHaveBeenCalled();
  });

  it("runs again when a second link arrives while the page is open", () => {
    visit("/crm?contact=a");
    const onValue = vi.fn();
    const { rerender } = renderHook(() => useLinkParam("contact", onValue));
    visit("/crm");
    rerender();
    visit("/crm?contact=a");
    rerender();
    expect(onValue).toHaveBeenCalledTimes(2);
  });
});

describe("useLinkedRecord", () => {
  const open = vi.fn();
  type Found = { data: { id: string } | null; error: { message: string } | null };
  const link = (find: Parameters<typeof useLinkedRecord<Found>>[1]) => {
    open.mockReset();
    visit("/crm?contact=c-1");
    renderHook(() => useLinkedRecord("contact", find, open));
  };

  it("opens the record it finds", async () => {
    const find = vi.fn(async (_db: unknown, id: string) => ({ data: { id }, error: null }));
    link(find);
    await waitFor(() => expect(open).toHaveBeenCalledWith({ id: "c-1" }));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("says when the record no longer exists", async () => {
    link(async () => ({ data: null, error: null }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("That contact no longer exists"));
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ["answers with an error", async () => ({ data: null, error: { message: "down" } })],
    ["throws", async () => Promise.reject(new Error("offline"))],
  ])("says it could not open when the query %s", async (_name, find) => {
    link(find);
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Couldn't open the contact. Please try again."),
    );
  });
});
