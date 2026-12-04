import { LIMITS } from './config';

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать изображение'));
    };
    img.src = url;
  });
}

/** Уменьшает изображение до maxSide по большей стороне и кодирует в JPEG. */
export async function prepareImage(file, maxSide = LIMITS.imageMaxSide, quality = LIMITS.imageQuality) {
  const img = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  // Прозрачные PNG заливаем цветом поверхности: JPEG не хранит альфа-канал.
  ctx.fillStyle = '#1B211B';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('Не удалось обработать изображение');
  return { blob, width, height, mimeType: 'image/jpeg' };
}

export function prepareAvatar(file) {
  return prepareImage(file, 256, 0.86);
}

export async function blobDimensions(blob) {
  const img = await loadImage(blob);
  return { width: img.naturalWidth, height: img.naturalHeight };
}
