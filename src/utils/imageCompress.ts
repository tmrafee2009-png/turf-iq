/**
 * Compresses and resizes an image file client-side using Canvas so low-end
 * Android devices and slow connections upload compact WebP/JPEG assets.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 256,
  quality = 0.8,
): Promise<{ blob: Blob; dataUrl: string }> {
  const imageBitmapOrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });

  const width = imageBitmapOrImg.naturalWidth || imageBitmapOrImg.width;
  const height = imageBitmapOrImg.naturalHeight || imageBitmapOrImg.height;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  ctx.drawImage(imageBitmapOrImg, 0, 0, targetW, targetH);

  const mimeType = 'image/webp';
  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob(
      (b) => {
        if (b) {
          resolve(b);
        } else {
          canvas.toBlob((fallback) => resolve(fallback ?? new Blob()), 'image/jpeg', quality);
        }
      },
      mimeType,
      quality,
    );
  });

  const dataUrl = canvas.toDataURL(blob.type || 'image/jpeg', quality);
  return { blob, dataUrl };
}
