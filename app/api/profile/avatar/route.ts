import { createClient } from "@/lib/supabase/server";
import { getServiceRoleClient } from "@/lib/supabase/admin";
import { fileTypeFromBuffer } from "file-type";
import { randomUUID } from "crypto";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  AVATAR_BUCKET,
  AVATAR_MIME_EXTENSIONS,
  MAX_AVATAR_BYTES,
  avatarUploadErrorMessage,
  isOwnAvatarPath,
} from "@/lib/avatar";
import { ensureAvatarBucket } from "@/lib/avatar-storage";

export const runtime = "nodejs";

// Profile photo upload (Settings → Profile).
//
// The photo is written with the service-role key, so it works without the
// 'avatars' Storage policies and creates the bucket if it is missing
// (lib/avatar-storage.ts). Because that client bypasses RLS, everything it
// touches is scoped here by hand: the object key is built from the verified
// user id, and the old photo is only removed when its path is that user's own.
export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const rl = await checkRateLimit(`avatar:${user.id}`, {
    limit: 10,
    windowMs: 60_000,
  });
  if (!rl.ok) return rateLimitResponse(rl.retryAfterSec);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return new Response("Invalid form data", { status: 400 });
  }
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return new Response("Missing file field", { status: 400 });
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return new Response("Profile photos must be 5 MB or smaller", {
      status: 413,
    });
  }

  // The type comes from the bytes, not from what the browser claimed.
  const buf = Buffer.from(await file.arrayBuffer());
  const detected = await fileTypeFromBuffer(buf);
  const mime = detected?.mime ?? "";
  const extension = AVATAR_MIME_EXTENSIONS[mime];
  if (!extension) {
    return new Response("Use a JPG, PNG, WebP, or GIF image", { status: 415 });
  }

  const admin = getServiceRoleClient();
  if (!admin) {
    console.error("[profile/avatar] missing Supabase service configuration");
    return new Response("Photo storage is not configured", { status: 503 });
  }

  try {
    await ensureAvatarBucket(admin);
  } catch (error) {
    console.error("[profile/avatar] bucket setup failed:", error);
    return new Response(
      "Photo storage isn't available right now. Please try again",
      {
        status: 503,
      },
    );
  }

  const storage = admin.storage.from(AVATAR_BUCKET);
  const path = `${user.id}/avatar-${randomUUID()}.${extension}`;
  const { error: uploadError } = await storage.upload(path, buf, {
    contentType: mime,
    upsert: false,
  });
  if (uploadError) {
    console.error("[profile/avatar] upload failed:", uploadError.message);
    return new Response(avatarUploadErrorMessage(uploadError.message), {
      status: 500,
    });
  }

  const url = storage.getPublicUrl(path).data.publicUrl;
  const oldPath: unknown = user.user_metadata?.avatar_path;

  const { error: metadataError } = await supabase.auth.updateUser({
    data: { avatar_url: url, avatar_path: path },
  });
  if (metadataError) {
    console.error(
      "[profile/avatar] metadata save failed:",
      metadataError.message,
    );
    await storage.remove([path]);
    return new Response("Could not save the new photo", { status: 500 });
  }

  if (isOwnAvatarPath(oldPath, user.id) && oldPath !== path) {
    const { error: cleanupError } = await storage.remove([oldPath]);
    if (cleanupError) {
      console.error(
        "[profile/avatar] old photo cleanup failed:",
        cleanupError.message,
      );
    }
  }

  return Response.json({ url });
}
