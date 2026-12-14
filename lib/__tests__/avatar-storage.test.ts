import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AVATAR_BUCKET_OPTIONS,
  __resetAvatarBucket,
  ensureAvatarBucket,
} from "../avatar-storage";

type Result = { data: unknown; error: { message: string } | null };

function makeAdmin(get: Result, create: Result = ok(), update: Result = ok()) {
  const storage = {
    getBucket: vi.fn().mockResolvedValue(get),
    createBucket: vi.fn().mockResolvedValue(create),
    updateBucket: vi.fn().mockResolvedValue(update),
  };
  return { admin: { storage } as never, storage };
}

function ok(data: unknown = {}): Result {
  return { data, error: null };
}

function fail(message: string): Result {
  return { data: null, error: { message } };
}

const GOOD_BUCKET = {
  id: "avatars",
  public: true,
  file_size_limit: 5242880,
  allowed_mime_types: ["image/png", "image/jpeg", "image/gif", "image/webp"],
};

describe("ensureAvatarBucket", () => {
  beforeEach(() => {
    __resetAvatarBucket();
  });

  it("creates the bucket when it is missing", async () => {
    const { admin, storage } = makeAdmin(fail("Bucket not found"));
    await ensureAvatarBucket(admin);
    expect(storage.createBucket).toHaveBeenCalledWith("avatars", AVATAR_BUCKET_OPTIONS);
    expect(AVATAR_BUCKET_OPTIONS.public).toBe(true);
  });

  it("treats a create race as success", async () => {
    const { admin } = makeAdmin(fail("Bucket not found"), fail("The resource already exists"));
    await expect(ensureAvatarBucket(admin)).resolves.toBeUndefined();
  });

  it("fails on any other create error", async () => {
    const { admin } = makeAdmin(fail("Bucket not found"), fail("permission denied"));
    await expect(ensureAvatarBucket(admin)).rejects.toThrow("create failed");
  });

  it("fails when the lookup itself errors", async () => {
    const { admin, storage } = makeAdmin(fail("connection reset"));
    await expect(ensureAvatarBucket(admin)).rejects.toThrow("lookup failed");
    expect(storage.createBucket).not.toHaveBeenCalled();
  });

  it("leaves a correctly set-up bucket alone", async () => {
    const { admin, storage } = makeAdmin(ok(GOOD_BUCKET));
    await ensureAvatarBucket(admin);
    expect(storage.createBucket).not.toHaveBeenCalled();
    expect(storage.updateBucket).not.toHaveBeenCalled();
  });

  it("makes a private (Dashboard-made) bucket public", async () => {
    const { admin, storage } = makeAdmin(
      ok({ ...GOOD_BUCKET, public: false, file_size_limit: undefined, allowed_mime_types: undefined }),
    );
    await ensureAvatarBucket(admin);
    expect(storage.updateBucket).toHaveBeenCalledWith("avatars", AVATAR_BUCKET_OPTIONS);
  });

  it("fixes the limits when the type list differs", async () => {
    const { admin, storage } = makeAdmin(
      ok({ ...GOOD_BUCKET, allowed_mime_types: ["image/png", "image/jpeg", "image/gif", "image/svg+xml"] }),
    );
    await ensureAvatarBucket(admin);
    expect(storage.updateBucket).toHaveBeenCalledTimes(1);
  });

  it("fails when the update errors", async () => {
    const { admin } = makeAdmin(ok({ ...GOOD_BUCKET, public: false }), ok(), fail("nope"));
    await expect(ensureAvatarBucket(admin)).rejects.toThrow("update failed");
  });

  it("checks once, then reuses the result", async () => {
    const { admin, storage } = makeAdmin(ok(GOOD_BUCKET));
    await ensureAvatarBucket(admin);
    await ensureAvatarBucket(admin);
    expect(storage.getBucket).toHaveBeenCalledTimes(1);
  });

  it("retries after a failure", async () => {
    const { admin, storage } = makeAdmin(fail("connection reset"));
    await expect(ensureAvatarBucket(admin)).rejects.toThrow();
    storage.getBucket.mockResolvedValue(ok(GOOD_BUCKET));
    await expect(ensureAvatarBucket(admin)).resolves.toBeUndefined();
    expect(storage.getBucket).toHaveBeenCalledTimes(2);
  });
});
