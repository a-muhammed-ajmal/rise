import { AVATAR_MAX_SIDE, fitWithin } from "@/lib/avatar";

/** A profile photo: longest side 512 px, well under 100 KB. */
export function shrinkAvatar(file: File): Promise<File> {
  return shrinkPhoto(file, AVATAR_MAX_SIDE, "avatar.jpg");
}

/**
 * Shrinks a photo in the browser before upload and re-encodes it as JPEG. A
 * phone camera photo is often over the upload limit. This also turns any format
 * the browser can decode (HEIC on iPhone Safari, for one) into one every
 * service accepts, and drops the place the photo was taken from the file.
 *
 * GIFs pass through untouched, so an animated one stays animated. When the
 * browser cannot decode the file, the original is returned and the server's
 * own type and size checks decide.
 */
export async function shrinkPhoto(
  file: File,
  maxSide: number,
  name: string,
): Promise<File> {
  if (file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(
      bitmap.width,
      bitmap.height,
      maxSide,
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
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}
