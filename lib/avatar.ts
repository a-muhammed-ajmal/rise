// Profile photo rules, shared by the Settings upload and mirrored by the
// 'avatars' bucket's own limits (supabase/migrations/20261125090000_avatars_bucket.sql).

/** Accepted image types and the file extension each is saved under. */
export const AVATAR_MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** 5 MB — the bucket's file_size_limit. */
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

/**
 * Plain-words toast for a failed photo upload, from Supabase Storage's error
 * message. Each setup gap gets its own message, so the toast says what to fix
 * instead of always blaming a missing bucket.
 */
export function avatarUploadErrorMessage(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("bucket not found")) {
    return "Photo storage isn't set up: create the 'avatars' bucket in Supabase Storage";
  }
  if (
    m.includes("row-level security") ||
    m.includes("unauthorized") ||
    m.includes("not allowed")
  ) {
    return "Photo storage needs its upload permission: add the 'avatars' Storage policies";
  }
  if (m.includes("maximum allowed size") || m.includes("too large")) {
    return "Profile photos must be 5 MB or smaller";
  }
  if (m.includes("mime type") || m.includes("not supported")) {
    return "Use a JPG, PNG, WebP, or GIF image";
  }
  return "Photo upload failed. Please try again";
}

/** The Storage bucket profile photos live in. */
export const AVATAR_BUCKET = "avatars";

/** Longest side, in pixels, a photo is shrunk to before upload. */
export const AVATAR_MAX_SIDE = 512;

/**
 * Scales width × height down to fit inside a max × max square, keeping the
 * aspect ratio. Never scales up, and never returns a side below 1 px.
 */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

const AVATAR_FILE_NAME = /^avatar-[0-9a-f-]{36}\.(?:jpg|png|webp|gif)$/;

/**
 * True when `path` is a photo this user uploaded: "<user-id>/avatar-<uuid>.<ext>".
 * The server only ever deletes a path that passes this, so a tampered
 * avatar_path in user_metadata cannot point the cleanup at someone else's file.
 */
export function isOwnAvatarPath(path: unknown, userId: string): path is string {
  if (typeof path !== "string" || !userId) return false;
  const prefix = `${userId}/`;
  return (
    path.startsWith(prefix) && AVATAR_FILE_NAME.test(path.slice(prefix.length))
  );
}
