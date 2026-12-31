/**
 * Compresses large mobile camera photos (JPG/PNG/WebP) client-side before upload
 * so R2 uploads and Gemini bill extraction run 5–10x faster while keeping receipt text crisp.
 * PDFs, HEIC/HEIF, and already-small images pass through untouched.
 */
const MAX_DIMENSION_PX = 1600;
const JPEG_QUALITY = 0.82;
const SKIP_UNDER_BYTES = 350 * 1024; // Don't re-encode small images

export async function compressBillImage(file: File): Promise<File> {
  if (typeof window === "undefined") return file;

  const compressible =
    file.type === "image/jpeg" ||
    file.type === "image/png" ||
    file.type === "image/webp";

  if (!compressible || file.size <= SKIP_UNDER_BYTES) {
    return file;
  }

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = dataUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return file;

    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(w, h));
    const targetW = Math.round(w * scale);
    const targetH = Math.round(h * scale);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "bill";
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    // Graceful fallback: never block upload if browser canvas fails
    return file;
  }
}
