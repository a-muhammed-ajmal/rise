import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shrinkAvatar } from "../avatar-image";

function photo(type = "image/jpeg", bytes = 8 * 1024 * 1024): File {
  return new File([new Uint8Array(bytes)], "IMG_0001", { type });
}

describe("shrinkAvatar", () => {
  const drawImage = vi.fn();
  const fillRect = vi.fn();
  const close = vi.fn();
  let toBlobResult: Blob | null;
  let size: { width: number; height: number };

  beforeEach(() => {
    toBlobResult = new Blob([new Uint8Array(40_000)], { type: "image/jpeg" });
    size = { width: 4032, height: 3024 };
    drawImage.mockClear();
    fillRect.mockClear();
    close.mockClear();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ ...size, close })),
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => ({ drawImage, fillRect, fillStyle: "" }) as never,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      function (callback: BlobCallback) {
        callback(toBlobResult);
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("turns a large camera photo into a small 512 px JPEG", async () => {
    const out = await shrinkAvatar(photo());
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("avatar.jpg");
    expect(out.size).toBe(40_000);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 512, 384);
    expect(fillRect).toHaveBeenCalledWith(0, 0, 512, 384);
    expect(close).toHaveBeenCalled();
  });

  it("converts a format the browser decodes, such as HEIC", async () => {
    const out = await shrinkAvatar(photo("image/heic"));
    expect(out.type).toBe("image/jpeg");
  });

  it("leaves a GIF untouched so animation survives", async () => {
    const gif = photo("image/gif", 1000);
    expect(await shrinkAvatar(gif)).toBe(gif);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("returns the original when the browser cannot decode it", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("decode"));
    const original = photo("image/heic");
    expect(await shrinkAvatar(original)).toBe(original);
  });

  it("returns the original when there is no 2D context", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const original = photo();
    expect(await shrinkAvatar(original)).toBe(original);
    expect(close).toHaveBeenCalled();
  });

  it("returns the original when encoding fails", async () => {
    toBlobResult = null;
    const original = photo();
    expect(await shrinkAvatar(original)).toBe(original);
  });
});
