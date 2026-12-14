import { AVATAR_MAX_SIDE, fitWithin } from "@/lib/avatar";

/**
 * Shrinks a profile photo in the browser before upload: longest side 512 px,
 * re-encoded as JPEG. A phone camera photo is often over the 5 MB limit; after
 * this it is well under 100 KB. It also turns any format the browser can
 * decode (HEIC on iPhone Safari, for one) into a JPEG the bucket accepts.
 *
 * GIFs pass through untouched, so an animated one stays animated. When the
 * browser cannot decode the file, the original is returned and the server's
 * own type and size checks decide.
 */
export async function shrinkAvatar(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(
      bitmap.width,
      bitmap.height,
      AVATAR_MAX_SIDE,
    );
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    // JPEG has no transparency: paint white first, or clear pixels turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9),
    );
    if (!blob) return file;
    return new File([blob], "avatar.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
