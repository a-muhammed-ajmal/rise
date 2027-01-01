import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { shrinkPhoto } = vi.hoisted(() => ({ shrinkPhoto: vi.fn() }));
vi.mock("@/lib/avatar-image", () => ({ shrinkPhoto }));

import { useChatAttachments } from "../use-chat-attachments";

const fetchMock = vi.fn();
const revoke = vi.fn();
const text = new File(["hello"], "note.txt", { type: "text/plain" });
const photo = new File(["jpeg"], "receipt.jpg", { type: "image/jpeg" });
const uploaded = {
  storage_path: "u/s/note.txt",
  filename: "note.txt",
  mime_type: "text/plain",
  size_bytes: 5,
  category: "file",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = revoke;
  shrinkPhoto.mockImplementation((file: File) => Promise.resolve(file));
  fetchMock.mockImplementation(() => Promise.resolve(Response.json(uploaded)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function add(...files: File[]) {
  const hook = renderHook(() => useChatAttachments());
  act(() => hook.result.current.add(files));
  await waitFor(() => expect(hook.result.current.uploading).toBe(false));
  return hook;
}

describe("useChatAttachments", () => {
  it("uploads a file as soon as it is added", async () => {
    const { result } = await add(text);
    expect(fetchMock).toHaveBeenCalledWith("/api/ai/upload", expect.objectContaining({ method: "POST" }));
    expect(result.current.ready).toMatchObject([{ storage_path: "u/s/note.txt" }]);
    expect(shrinkPhoto).not.toHaveBeenCalled();
  });

  it("shrinks a photo first and frees its preview when it is removed", async () => {
    const { result } = await add(photo);
    expect(shrinkPhoto).toHaveBeenCalledWith(photo, 2048, "receipt.jpg");
    act(() => result.current.remove(result.current.attachments[0].id));
    expect(result.current.attachments).toEqual([]);
    expect(revoke).toHaveBeenCalledWith("blob:preview");
  });

  it("refuses a file the server could never accept", async () => {
    const { result } = await add(new File([new Uint8Array(4 * 1024 * 1024 + 1)], "big.pdf"));
    expect(result.current.attachments[0].errorMessage).toBe("Too large. Files can be up to 4 MB.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["the server's own short reason", () => new Response("Unsupported file type", { status: 415 }), "Unsupported file type"],
    ["a plain message for an error page", () => new Response("<html>".repeat(50), { status: 500 }), "Upload failed. Please try again."],
    ["a plain message for an unexpected answer", () => Response.json({ ok: true }), "Upload failed. Please try again."],
  ])("shows %s", async (_name, answer, message) => {
    fetchMock.mockImplementation(() => Promise.resolve(answer()));
    const { result } = await add(text);
    expect(result.current.attachments[0]).toMatchObject({ status: "error", errorMessage: message });
    expect(result.current.ready).toEqual([]);
  });

  it("reports a lost connection", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    const { result } = await add(text);
    expect(result.current.attachments[0].errorMessage).toBe("Upload failed. Please try again.");
  });

  it("frees every preview after sending and on leaving the page", async () => {
    const { result, unmount } = await add(photo, text);
    act(() => result.current.clear());
    expect(result.current.attachments).toEqual([]);
    expect(revoke).toHaveBeenCalledTimes(1);
    act(() => result.current.add([photo]));
    unmount();
    expect(revoke).toHaveBeenCalledTimes(2);
  });
});
