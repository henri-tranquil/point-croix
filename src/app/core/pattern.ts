import { Dmc, dmcByCode, nearestDmc } from './dmc';
import { hexToRgb, rgbToLab } from './color';

/** cells[y*w+x] = index dans pal, -1 = vide (tissu non brodé). */
export interface Pattern {
  w: number;
  h: number;
  cells: Int16Array;
  pal: Dmc[];
}

export const EMPTY = -1;

/** Symboles compatibles WinAnsi (polices standard de jsPDF), sans O/0 ni I/1/l. */
export const SYMS = Array.from(
  '+×#%&@=?$*<>/^~ABCDEFGHJKLMNPRSTUVWXYZ23456789abdefghknqrstuy÷§£¥µøþð',
);

export function symbolFor(i: number): string {
  return SYMS[i % SYMS.length];
}

export function createPattern(w: number, h: number, pal: Dmc[] = []): Pattern {
  return { w, h, cells: new Int16Array(w * h).fill(EMPTY), pal };
}

export function clonePattern(p: Pattern): Pattern {
  return { w: p.w, h: p.h, cells: p.cells.slice(), pal: p.pal.slice() };
}

/** Nombre de points par index de palette. */
export function countStitches(p: Pattern): number[] {
  const counts = new Array<number>(p.pal.length).fill(0);
  for (const v of p.cells) if (v >= 0) counts[v]++;
  return counts;
}

/** Taille finie en cm selon le comptage de la toile. */
export function finishedCm(points: number, ct: number): number {
  return (points / ct) * 2.54;
}

// ---------- RLE ----------

export function encodeRle(cells: ArrayLike<number>): string {
  const out: string[] = [];
  let i = 0;
  while (i < cells.length) {
    const v = cells[i];
    let n = 1;
    while (i + n < cells.length && cells[i + n] === v) n++;
    out.push(n > 1 ? `${v}x${n}` : `${v}`);
    i += n;
  }
  return out.join(',');
}

export function decodeRle(s: string, length: number): Int16Array {
  const cells = new Int16Array(length).fill(EMPTY);
  if (!s) return cells;
  let i = 0;
  for (const tok of s.split(',')) {
    const [v, n] = tok.split('x');
    const value = parseInt(v, 10);
    const rep = n === undefined ? 1 : parseInt(n, 10);
    if (!Number.isFinite(value) || !Number.isFinite(rep) || rep < 0) {
      throw new Error(`Segment RLE invalide : « ${tok} »`);
    }
    for (let k = 0; k < rep && i < length; k++) cells[i++] = value;
  }
  return cells;
}

// ---------- Format projet ----------

export interface ProjectFile {
  format: 'grille-point-de-croix';
  version: 1;
  title: string;
  w: number;
  h: number;
  palette: string[];
  cells: string;
  fabric: string;
  ct: number;
  image?: { src: string; params: Record<string, unknown> };
}

export interface LoadedProject {
  title: string;
  pattern: Pattern;
  fabric: string;
  ct: number;
  image?: ProjectFile['image'];
  /** Messages à afficher (codes DMC inconnus remplacés…). */
  warnings: string[];
}

export function serializeProject(
  p: Pattern,
  opts: { title: string; fabric: string; ct: number; image?: ProjectFile['image'] },
): ProjectFile {
  const file: ProjectFile = {
    format: 'grille-point-de-croix',
    version: 1,
    title: opts.title,
    w: p.w,
    h: p.h,
    palette: p.pal.map((d) => d.code),
    cells: encodeRle(p.cells),
    fabric: opts.fabric,
    ct: opts.ct,
  };
  if (opts.image) file.image = opts.image;
  return file;
}

export function parseProject(data: unknown): LoadedProject {
  const f = data as Partial<ProjectFile> & { palette?: unknown[] };
  if (!f || f.format !== 'grille-point-de-croix') {
    throw new Error("Ce fichier n'est pas un projet de grille point de croix.");
  }
  const w = Number(f.w);
  const h = Number(f.h);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w * h > 4_000_000) {
    throw new Error('Dimensions de grille invalides.');
  }
  const warnings: string[] = [];
  const pal: Dmc[] = (f.palette ?? []).map((raw) => {
    const code = String(raw);
    const d = dmcByCode(code);
    if (d) return d;
    // Code inconnu : on tente une couleur hexadécimale, sinon le blanc.
    const rgb = /^#?[0-9a-f]{6}$/i.test(code) ? hexToRgb(code) : ([255, 255, 255] as const);
    const near = nearestDmc(rgbToLab(rgb[0], rgb[1], rgb[2]));
    warnings.push(`Code DMC inconnu « ${code} » remplacé par ${near.code} (${near.name}).`);
    return near;
  });
  const cells = decodeRle(String(f.cells ?? ''), w * h);
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] < EMPTY || cells[i] >= pal.length) cells[i] = EMPTY;
  }
  return {
    title: String(f.title ?? ''),
    pattern: { w, h, cells, pal },
    fabric: typeof f.fabric === 'string' && /^#[0-9a-f]{6}$/i.test(f.fabric) ? f.fabric : '#ffffff',
    ct: [11, 14, 16, 18].includes(Number(f.ct)) ? Number(f.ct) : 14,
    image: f.image,
    warnings,
  };
}
