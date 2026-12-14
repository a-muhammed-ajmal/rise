import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AVATAR_BUCKET,
  AVATAR_MIME_EXTENSIONS,
  MAX_AVATAR_BYTES,
} from "@/lib/avatar";

// The 'avatars' bucket, set up by the server itself on first use.
//
// Migration 20261125090000_avatars_bucket.sql creates the same bucket, but
// migrations here are applied by hand and Storage policies are a separate
// Dashboard step, so a missed step left every upload failing with "Bucket not
// found" or a row-level security error. Uploads now go through
// /api/profile/avatar with the service-role key: it creates the bucket when it
// is missing, makes it match the migration when it was created by hand (a
// Dashboard bucket is private by default, so its photo URLs would not load),
// and needs no Storage policies at all.

type StorageClient = Pick<SupabaseClient, "storage">;

export const AVATAR_BUCKET_OPTIONS = {
  public: true,
  fileSizeLimit: MAX_AVATAR_BYTES,
  allowedMimeTypes: Object.keys(AVATAR_MIME_EXTENSIONS),
};

let ready: Promise<void> | null = null;

/**
 * Makes sure the avatars bucket exists, is public and has the migration's
 * limits. Runs once per server instance; a failure is retried on the next call.
 */
export function ensureAvatarBucket(admin: StorageClient): Promise<void> {
  ready ??= setUpBucket(admin).catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
}

/** Test hook: forget that the bucket was checked. */
export function __resetAvatarBucket(): void {
  ready = null;
}

function sameTypes(actual: string[] | undefined): boolean {
  const want = [...AVATAR_BUCKET_OPTIONS.allowedMimeTypes].sort();
  const have = [...(actual ?? [])].sort();
  return want.length === have.length && want.every((type, i) => type === have[i]);
}

async function setUpBucket(admin: StorageClient): Promise<void> {
  const { data, error } = await admin.storage.getBucket(AVATAR_BUCKET);

  if (error) {
    if (!/not found/i.test(error.message)) {
      throw new Error(`avatars bucket lookup failed: ${error.message}`);
    }
    const created = await admin.storage.createBucket(
      AVATAR_BUCKET,
      AVATAR_BUCKET_OPTIONS,
    );
    // Another instance may have created it a moment ago.
    if (created.error && !/already exists/i.test(created.error.message)) {
      throw new Error(`avatars bucket create failed: ${created.error.message}`);
    }
    return;
  }

  const matches =
    data.public &&
    data.file_size_limit === MAX_AVATAR_BYTES &&
    sameTypes(data.allowed_mime_types);
  if (matches) return;

  const updated = await admin.storage.updateBucket(
    AVATAR_BUCKET,
    AVATAR_BUCKET_OPTIONS,
  );
  if (updated.error) {
    throw new Error(`avatars bucket update failed: ${updated.error.message}`);
  }
}
