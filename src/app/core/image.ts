import { Lab } from './color';
import { CellSamples, GenParams, K, averageBlocks, dominantBorderLab, imageRect } from './generate';

/** Image de travail : redimensionnée à 1600 px max, transparence gardée. */
export interface SourceImage {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** Couleur dominante sur la bordure (pour « retirer le fond »), null si bordure transparente. */
  borderLab: Lab | null;
}

export const MAX_IMAGE_SIDE = 1600;

/** Charge un fichier image (PNG, JPG, WebP, SVG) dans un canvas de 1600 px max. */
export async function loadImageFile(file: Blob): Promise<SourceImage> {
  const url = URL.createObjectURL(file);
  try {
    return await loadImageUrl(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadImageUrl(src: string): Promise<SourceImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      // Un SVG sans taille intrinsèque donne 0 : on prend une taille par défaut.
      let w = img.naturalWidth || 800;
      let h = img.naturalHeight || 800;
      const s = Math.min(1, MAX_IMAGE_SIDE / Math.max(w, h));
      w = Math.max(1, Math.round(w * s));
      h = Math.max(1, Math.round(h * s));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      resolve({ canvas, width: w, height: h, borderLab: dominantBorderLab(data, w, h) });
    };
    img.onerror = () => reject(new Error('Impossible de lire cette image.'));
    img.src = src;
  });
}

let sampleCanvas: HTMLCanvasElement | null = null;

/**
 * Moyenne de l'image par case : on dessine en cols×K × rows×K puis on moyenne
 * chaque bloc K×K, pondéré par l'alpha (un drawImage direct vers W×H crée de l'aliasing).
 */
export function sampleImage(src: SourceImage, p: GenParams): CellSamples {
  const { cols, rows } = p;
  sampleCanvas ??= document.createElement('canvas');
  const c = sampleCanvas;
  c.width = cols * K;
  c.height = rows * K;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const r = imageRect(src, p);
  ctx.drawImage(src.canvas, r.x * K, r.y * K, r.w * K, r.h * K);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  return averageBlocks(data, cols, rows, K);
}

