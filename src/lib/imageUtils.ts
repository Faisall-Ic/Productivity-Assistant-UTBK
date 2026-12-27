/**
 * Compress an uploaded or pasted question photo in-browser using Canvas
 * so Gemini Vision calls are fast, tiny (<150 KB), and require ZERO Firebase Storage costs.
 */
export async function compressQuestionImage(
  file: File | Blob,
  maxDimension = 1080,
  quality = 0.8
): Promise<{ base64: string; mimeType: string; previewUrl: string; kb: number }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Format gambar tidak didukung.'));
    image.src = dataUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung Canvas kompresi.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const mimeType = 'image/jpeg';
  const compressedUrl = canvas.toDataURL(mimeType, quality);
  const base64 = compressedUrl.split(',')[1] ?? '';
  const kb = Math.round((base64.length * 3) / 4 / 1024);

  return { base64, mimeType, previewUrl: compressedUrl, kb };
}
