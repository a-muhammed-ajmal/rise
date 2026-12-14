import { describe, expect, it } from "vitest";
import {
  AVATAR_MIME_EXTENSIONS,
  MAX_AVATAR_BYTES,
  avatarUploadErrorMessage,
  fitWithin,
  isOwnAvatarPath,
} from "../avatar";

describe("avatar rules", () => {
  it("accepts the four image types the bucket allows", () => {
    expect(Object.keys(AVATAR_MIME_EXTENSIONS).sort()).toEqual([
      "image/gif",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
    expect(AVATAR_MIME_EXTENSIONS["image/jpeg"]).toBe("jpg");
  });

  it("caps photos at the bucket's 5 MB limit", () => {
    expect(MAX_AVATAR_BYTES).toBe(5242880);
  });
});

describe("avatarUploadErrorMessage", () => {
  it("names a missing bucket", () => {
    expect(avatarUploadErrorMessage("Bucket not found")).toContain(
      "create the 'avatars' bucket",
    );
  });

  it("names missing upload permission", () => {
    expect(
      avatarUploadErrorMessage("new row violates row-level security policy"),
    ).toContain("add the 'avatars' Storage policies");
    expect(avatarUploadErrorMessage("Unauthorized")).toContain(
      "Storage policies",
    );
  });

  it("explains a file that is too big or the wrong type", () => {
    expect(
      avatarUploadErrorMessage("The object exceeded the maximum allowed size"),
    ).toBe("Profile photos must be 5 MB or smaller");
    expect(
      avatarUploadErrorMessage("mime type image/bmp is not supported"),
    ).toBe("Use a JPG, PNG, WebP, or GIF image");
  });

  it("falls back to a plain retry message", () => {
    expect(avatarUploadErrorMessage("fetch failed")).toBe(
      "Photo upload failed. Please try again",
    );
  });
});

describe("fitWithin", () => {
  it("shrinks the longest side to the max, keeping the ratio", () => {
    expect(fitWithin(4000, 3000, 512)).toEqual({ width: 512, height: 384 });
    expect(fitWithin(3000, 4000, 512)).toEqual({ width: 384, height: 512 });
  });

  it("never scales a small image up", () => {
    expect(fitWithin(200, 100, 512)).toEqual({ width: 200, height: 100 });
  });

  it("keeps a very thin image at least 1 px wide", () => {
    expect(fitWithin(10000, 1, 512)).toEqual({ width: 512, height: 1 });
  });
});

describe("isOwnAvatarPath", () => {
  const USER = "11111111-2222-3333-4444-555555555555";
  const UUID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

  it("accepts the user's own avatar object", () => {
    expect(isOwnAvatarPath(`${USER}/avatar-${UUID}.jpg`, USER)).toBe(true);
    expect(isOwnAvatarPath(`${USER}/avatar-${UUID}.webp`, USER)).toBe(true);
  });

  it("rejects another user's photo", () => {
    expect(
      isOwnAvatarPath(`99999999-2222-3333-4444-555555555555/avatar-${UUID}.jpg`, USER),
    ).toBe(false);
  });

  it("rejects traversal, other names and non-strings", () => {
    expect(isOwnAvatarPath(`${USER}/../other/avatar-${UUID}.jpg`, USER)).toBe(false);
    expect(isOwnAvatarPath(`${USER}/notes.pdf`, USER)).toBe(false);
    expect(isOwnAvatarPath(`${USER}/avatar-${UUID}.svg`, USER)).toBe(false);
    expect(isOwnAvatarPath(null, USER)).toBe(false);
    expect(isOwnAvatarPath(`/avatar-${UUID}.jpg`, "")).toBe(false);
  });
});
