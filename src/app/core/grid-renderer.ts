import { hexToRgb, luminance } from './color';
import { Pattern, symbolFor } from './pattern';

export type ViewMode = 'colors' | 'symbols' | 'both';

export interface Overlay {
  image: CanvasImageSource;
  /** Position de l'image en points de grille. */
  rect: { x: number; y: number; w: number; h: number };
  opacity: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 80;

/**
 * Rendu de la grille sur un <canvas>, hors détection de changements d'Angular.
 * Les couleurs vivent dans un canvas hors écran de W×H pixels (1 pixel = 1 case),
 * affiché à l'échelle sans lissage ; lignes et symboles seulement sur la zone visible.
 */
export class GridRenderer {
  private canvas?: HTMLCanvasElement;
  private ctx?: CanvasRenderingContext2D;
  private resizeObs?: ResizeObserver;
  private off = document.createElement('canvas');
  private offCtx = this.off.getContext('2d')!;
  private img?: ImageData;
  private frame = 0;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;

  pattern: Pattern | null = null;
  fabric = '#ffffff';
  mode: ViewMode = 'colors';
  overlay: Overlay | null = null;
  showGrid = true;

  /** Taille d'une case en px CSS, et position écran de la case (0, 0). */
  scale = 10;
  ox = 0;
  oy = 0;
  private fitted = false;

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas);
    this.resize();
  }

  detach(): void {
    this.resizeObs?.disconnect();
    cancelAnimationFrame(this.frame);
    this.canvas = this.ctx = undefined;
  }

  private resize(): void {
    const c = this.canvas;
    if (!c) return;
    const r = c.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.cssW = r.width;
    this.cssH = r.height;
    c.width = Math.max(1, Math.round(r.width * this.dpr));
    c.height = Math.max(1, Math.round(r.height * this.dpr));
    if (!this.fitted && this.pattern) this.fit();
    this.drawNow();
  }

  /** Remplace la grille affichée. Recadre si les dimensions changent. */
  setPattern(p: Pattern | null, refit = false): void {
    const dimsChanged = !this.pattern || !p || p.w !== this.pattern.w || p.h !== this.pattern.h;
    this.pattern = p;
    if (p) {
      if (dimsChanged) {
        this.off.width = p.w;
        this.off.height = p.h;
        this.img = this.offCtx.createImageData(p.w, p.h);
      }
      this.updateRegion(0, 0, p.w - 1, p.h - 1);
      if (refit || !this.fitted) this.fit();
    }
    this.draw();
  }

  /** Met à jour les pixels d'un rectangle de cases (bornes incluses) dans le canvas hors écran. */
  updateRegion(x0: number, y0: number, x1: number, y1: number): void {
    const p = this.pattern;
    const img = this.img;
    if (!p || !img) return;
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(p.w - 1, x1);
    y1 = Math.min(p.h - 1, y1);
    if (x1 < x0 || y1 < y0) return;
    const d = img.data;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const v = p.cells[y * p.w + x];
        const o = (y * p.w + x) * 4;
        if (v < 0) {
          d[o + 3] = 0;
        } else {
          const rgb = p.pal[v].rgb;
          d[o] = rgb[0];
          d[o + 1] = rgb[1];
          d[o + 2] = rgb[2];
          d[o + 3] = 255;
        }
      }
    }
    this.offCtx.putImageData(img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    this.draw();
  }

  // ---------- Vue ----------

  fit(): void {
    const p = this.pattern;
    if (!p || !this.cssW || !this.cssH) return;
    const margin = 24;
    this.scale = clamp(
      Math.min((this.cssW - margin * 2) / p.w, (this.cssH - margin * 2) / p.h),
      MIN_SCALE,
      MAX_SCALE,
    );
    this.ox = (this.cssW - p.w * this.scale) / 2;
    this.oy = (this.cssH - p.h * this.scale) / 2;
    this.fitted = true;
    this.draw();
  }

  /** Zoom centré sur un point écran (px CSS relatifs au canvas). */
  zoomAt(factor: number, sx: number, sy: number): void {
    const ns = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE);
    const k = ns / this.scale;
    this.ox = sx - (sx - this.ox) * k;
    this.oy = sy - (sy - this.oy) * k;
    this.scale = ns;
    this.draw();
  }

  panBy(dx: number, dy: number): void {
    this.ox += dx;
    this.oy += dy;
    this.draw();
  }

  /** Coordonnées de case (fractionnaires) d'un point écran relatif au canvas. */
  toCell(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.ox) / this.scale, y: (sy - this.oy) / this.scale };
  }

  // ---------- Dessin ----------

  /** Demande un rendu, au plus un par frame. */
  draw(): void {
    if (this.frame || !this.ctx) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.drawNow();
    });
  }

  private drawNow(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas!.width, this.canvas!.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const p = this.pattern;
    if (!p) return;
    const s = this.scale;
    const W = p.w * s;
    const H = p.h * s;

    ctx.fillStyle = this.fabric;
    ctx.fillRect(this.ox, this.oy, W, H);

    if (this.mode !== 'symbols') {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.off, this.ox, this.oy, W, H);
    }

    const ov = this.overlay;
    if (ov && ov.opacity > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.ox, this.oy, W, H);
      ctx.clip();
      ctx.globalAlpha = ov.opacity;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(ov.image, this.ox + ov.rect.x * s, this.oy + ov.rect.y * s, ov.rect.w * s, ov.rect.h * s);
      ctx.restore();
    }

    // Zone visible, en cases
    const vx0 = Math.max(0, Math.floor(-this.ox / s));
    const vy0 = Math.max(0, Math.floor(-this.oy / s));
    const vx1 = Math.min(p.w, Math.ceil((this.cssW - this.ox) / s));
    const vy1 = Math.min(p.h, Math.ceil((this.cssH - this.oy) / s));

    const fabricLight = isLight(this.fabric);
    const ink = fabricLight ? '0,0,0' : '255,255,255';

    if (s >= 8 && this.mode !== 'colors') this.drawSymbols(ctx, p, vx0, vy0, vx1, vy1, fabricLight);

    if (this.showGrid && vx1 > vx0 && vy1 > vy0) {
      if (s >= 4) {
        ctx.strokeStyle = `rgba(${ink},0.22)`;
        ctx.lineWidth = 1;
        this.strokeLines(ctx, vx0, vy0, vx1, vy1, 1);
      }
      ctx.strokeStyle = `rgba(${ink},0.6)`;
      ctx.lineWidth = s >= 4 ? 1.5 : 1;
      this.strokeLines(ctx, vx0, vy0, vx1, vy1, 10);
    }

    ctx.strokeStyle = `rgba(${ink},0.8)`;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(this.ox, this.oy, W, H);
  }

  private strokeLines(
    ctx: CanvasRenderingContext2D,
    vx0: number, vy0: number, vx1: number, vy1: number,
    step: number,
  ): void {
    const s = this.scale;
    const top = this.oy + vy0 * s;
    const bottom = this.oy + vy1 * s;
    const left = this.ox + vx0 * s;
    const right = this.ox + vx1 * s;
    ctx.beginPath();
    for (let x = Math.ceil(vx0 / step) * step; x <= vx1; x += step) {
      if (step === 1 && x % 10 === 0) continue;
      const px = Math.round(this.ox + x * s) + 0.5;
      ctx.moveTo(px, top);
      ctx.lineTo(px, bottom);
    }
    for (let y = Math.ceil(vy0 / step) * step; y <= vy1; y += step) {
      if (step === 1 && y % 10 === 0) continue;
      const py = Math.round(this.oy + y * s) + 0.5;
      ctx.moveTo(left, py);
      ctx.lineTo(right, py);
    }
    ctx.stroke();
  }

  private drawSymbols(
    ctx: CanvasRenderingContext2D, p: Pattern,
    vx0: number, vy0: number, vx1: number, vy1: number,
    fabricLight: boolean,
  ): void {
    const s = this.scale;
    ctx.font = `${Math.round(s * 0.72)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const dark = '#111';
    const light = '#fff';
    let current = '';
    for (let y = vy0; y < vy1; y++) {
      const cy = this.oy + (y + 0.5) * s;
      for (let x = vx0; x < vx1; x++) {
        const v = p.cells[y * p.w + x];
        if (v < 0) continue;
        // En mode symboles seuls, le fond est le tissu ; sinon la couleur de la case.
        const onLight = this.mode === 'symbols' ? fabricLight : p.pal[v].light;
        const color = onLight ? dark : light;
        if (color !== current) {
          ctx.fillStyle = current = color;
        }
        ctx.fillText(symbolFor(v), this.ox + (x + 0.5) * s, cy);
      }
    }
  }
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function isLight(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  return luminance(r, g, b) > 0.35;
}
