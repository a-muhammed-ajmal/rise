// @vitest-environment node
//
// Server route: needs the Node/undici File and FormData (see the upload route test).
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFileTypeFromBuffer = vi.hoisted(() => vi.fn());
const mockEnsureBucket = vi.hoisted(() => vi.fn());
const mockGetServiceRoleClient = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  getServiceRoleClient: mockGetServiceRoleClient,
}));
vi.mock("@/lib/avatar-storage", () => ({ ensureAvatarBucket: mockEnsureBucket }));
vi.mock("file-type", () => ({ fileTypeFromBuffer: mockFileTypeFromBuffer }));

import { POST } from "../route";
import { createClient } from "@/lib/supabase/server";
import { __resetRateLimits } from "@/lib/rate-limit";

const USER_ID = "11111111-2222-3333-4444-555555555555";
const OLD_PATH = `${USER_ID}/avatar-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.png`;
const PUBLIC_URL = "https://example.supabase.co/storage/v1/object/public/avatars/x.jpg";

type SetupOptions = {
  user?: { id: string; user_metadata?: Record<string, unknown> } | null;
  uploadError?: { message: string } | null;
  updateError?: { message: string } | null;
  removeError?: { message: string } | null;
  admin?: boolean;
};

function setup(options: SetupOptions = {}) {
  const {
    user = { id: USER_ID, user_metadata: { avatar_path: OLD_PATH } },
    uploadError = null,
    updateError = null,
    removeError = null,
    admin = true,
  } = options;

  const updateUser = vi.fn().mockResolvedValue({ error: updateError });
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user } }),
      updateUser,
    },
  } as never);

  const upload = vi.fn().mockResolvedValue({ error: uploadError });
  const remove = vi.fn().mockResolvedValue({ error: removeError });
  const getPublicUrl = vi.fn(() => ({ data: { publicUrl: PUBLIC_URL } }));
  const from = vi.fn(() => ({ upload, remove, getPublicUrl }));
  mockGetServiceRoleClient.mockReturnValue(admin ? { storage: { from } } : null);

  return { updateUser, upload, remove, from };
}

function request(file: File | null): Request {
  const form = new FormData();
  if (file) form.append("file", file);
  return new Request("https://rise.test/api/profile/avatar", {
    method: "POST",
    body: form,
  });
}

function jpeg(bytes = 2048): File {
  return new File([new Uint8Array(bytes)], "avatar.jpg", { type: "image/jpeg" });
}

describe("POST /api/profile/avatar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetRateLimits();
    mockFileTypeFromBuffer.mockResolvedValue({ mime: "image/jpeg" });
    mockEnsureBucket.mockResolvedValue(undefined);
  });

  it("rejects an unauthenticated caller", async () => {
    setup({ user: null });
    const res = await POST(request(jpeg()));
    expect(res.status).toBe(401);
  });

  it("rate-limits repeated uploads", async () => {
    setup();
    for (let i = 0; i < 10; i++) {
      expect((await POST(request(jpeg()))).status).toBe(200);
    }
    expect((await POST(request(jpeg()))).status).toBe(429);
  });

  it("rejects a body that is not form data", async () => {
    setup();
    const res = await POST(
      new Request("https://rise.test/api/profile/avatar", {
        method: "POST",
        body: "nope",
        headers: { "content-type": "text/plain" },
      }),
    );
    expect(res.status).toBe(400);
  });

  it("rejects a missing file", async () => {
    setup();
    expect((await POST(request(null))).status).toBe(400);
  });

  it("rejects a photo over 5 MB", async () => {
    const { upload } = setup();
    const res = await POST(request(jpeg(5 * 1024 * 1024 + 1)));
    expect(res.status).toBe(413);
    expect(await res.text()).toContain("5 MB");
    expect(upload).not.toHaveBeenCalled();
  });

  it("checks the real bytes, not the claimed type", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({ mime: "application/pdf" });
    const { upload } = setup();
    const res = await POST(request(jpeg()));
    expect(res.status).toBe(415);
    expect(upload).not.toHaveBeenCalled();
  });

  it("rejects bytes with no recognisable type", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(undefined);
    setup();
    expect((await POST(request(jpeg()))).status).toBe(415);
  });

  it("returns 503 when the service key is not configured", async () => {
    setup({ admin: false });
    expect((await POST(request(jpeg()))).status).toBe(503);
  });

  it("returns 503 when the bucket cannot be set up", async () => {
    mockEnsureBucket.mockRejectedValue(new Error("lookup failed"));
    const { upload } = setup();
    expect((await POST(request(jpeg()))).status).toBe(503);
    expect(upload).not.toHaveBeenCalled();
  });

  it("uploads under the user's own folder, saves the URL and removes the old photo", async () => {
    const { upload, updateUser, remove, from } = setup();
    const res = await POST(request(jpeg()));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: PUBLIC_URL });
    expect(mockEnsureBucket).toHaveBeenCalled();
    expect(from).toHaveBeenCalledWith("avatars");

    const [path, , options] = upload.mock.calls[0];
    expect(path).toMatch(new RegExp(`^${USER_ID}/avatar-[0-9a-f-]{36}\\.jpg$`));
    expect(options).toEqual({ contentType: "image/jpeg", upsert: false });

    expect(updateUser).toHaveBeenCalledWith({
      data: { avatar_url: PUBLIC_URL, avatar_path: path },
    });
    expect(remove).toHaveBeenCalledWith([OLD_PATH]);
  });

  it("saves PNGs with a .png name", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({ mime: "image/png" });
    const { upload } = setup();
    await POST(request(jpeg()));
    expect(upload.mock.calls[0][0]).toMatch(/\.png$/);
    expect(upload.mock.calls[0][2]).toEqual({ contentType: "image/png", upsert: false });
  });

  it("never deletes a path outside the user's folder", async () => {
    const { remove } = setup({
      user: {
        id: USER_ID,
        user_metadata: {
          avatar_path: "99999999-2222-3333-4444-555555555555/avatar-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.png",
        },
      },
    });
    expect((await POST(request(jpeg()))).status).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });

  it("skips cleanup on a first photo", async () => {
    const { remove } = setup({ user: { id: USER_ID } });
    expect((await POST(request(jpeg()))).status).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });

  it("still succeeds when old-photo cleanup fails", async () => {
    setup({ removeError: { message: "gone" } });
    expect((await POST(request(jpeg()))).status).toBe(200);
  });

  it("explains a failed upload in plain words", async () => {
    const { updateUser } = setup({ uploadError: { message: "The object exceeded the maximum allowed size" } });
    const res = await POST(request(jpeg()));
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Profile photos must be 5 MB or smaller");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("removes the new photo when the profile cannot be saved", async () => {
    const { remove, upload } = setup({ updateError: { message: "jwt expired" } });
    const res = await POST(request(jpeg()));
    expect(res.status).toBe(500);
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
    expect(remove).not.toHaveBeenCalledWith([OLD_PATH]);
  });
});
