import { Lab, dist2, rgbToLab } from './color';
import { DMC, Dmc, nearestDmc } from './dmc';
import { EMPTY, Pattern } from './pattern';

/** Réglages de génération. */
export interface GenParams {
  cols: number;
  rows: number;
  keepRatio: boolean;
  /** Zoom de l'image par rapport à la grille, en % (100 = l'image tient dans la grille). */
  zoom: number;
  /** Déplacement de l'image, en points. */
  offX: number;
  offY: number;
  maxColors: number;
  /** Une couleur de moins de N points est fusionnée avec la plus proche (0 = désactivé). */
  minStitches: number;
  removeBg: boolean;
  /** Tolérance du retrait de fond, en distance Lab. */
  bgTolerance: number;
}

export const DEFAULT_PARAMS: GenParams = {
  cols: 80,
  rows: 80,
  keepRatio: true,
  zoom: 100,
  offX: 0,
  offY: 0,
  maxColors: 20,
  minStitches: 0,
  removeBg: false,
  bgTolerance: 12,
};

/** Moyenne par case : r, g, b (0-255) et alpha (0-1), 4 valeurs par case. */
export type CellSamples = Float32Array;

export const K = 4;

/** Couleur dominante de la bordure : histogramme sur 4 bits par canal, puis moyenne du bac gagnant. */
export function dominantBorderLab(data: ArrayLike<number>, w: number, h: number): Lab | null {
  const bins = new Map<number, [number, number, number, number]>();
  const add = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 128) return;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const b = bins.get(key) ?? [0, 0, 0, 0];
    b[0] += data[i];
    b[1] += data[i + 1];
    b[2] += data[i + 2];
    b[3]++;
    bins.set(key, b);
  };
  for (let x = 0; x < w; x++) {
    add(x, 0);
    if (h > 1) add(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    add(0, y);
    if (w > 1) add(w - 1, y);
  }
  let best: [number, number, number, number] | null = null;
  for (const b of bins.values()) if (!best || b[3] > best[3]) best = b;
  if (!best) return null;
  return rgbToLab(best[0] / best[3], best[1] / best[3], best[2] / best[3]);
}

/** Position de l'image dans la grille, en points. */
export function imageRect(src: { width: number; height: number }, p: GenParams) {
  const fit = Math.min(p.cols / src.width, p.rows / src.height) * (p.zoom / 100);
  const w = src.width * fit;
  const h = src.height * fit;
  return { x: (p.cols - w) / 2 + p.offX, y: (p.rows - h) / 2 + p.offY, w, h };
}

export function averageBlocks(
  data: ArrayLike<number>,
  cols: number,
  rows: number,
  k: number,
): CellSamples {
  const out = new Float32Array(cols * rows * 4);
  const stride = cols * k * 4;
  const area = k * k * 255;
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let dy = 0; dy < k; dy++) {
        let i = (cy * k + dy) * stride + cx * k * 4;
        for (let dx = 0; dx < k; dx++, i += 4) {
          const al = data[i + 3];
          r += data[i] * al;
          g += data[i + 1] * al;
          b += data[i + 2] * al;
          a += al;
        }
      }
      const o = (cy * cols + cx) * 4;
      if (a > 0) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = a / area;
    }
  }
  return out;
}

// ---------- Quantification ----------

/** Clé de cache : 6 bits par canal. */
function rgbKey(r: number, g: number, b: number): number {
  return ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
}

/** Couleur au centre du bac de cache, pour que les caches ne dépendent pas de l'ordre des appels. */
function binCenter(c: number): number {
  return ((c >> 2) << 2) + 2;
}

/** Cache RGB → Lab, rempli à la demande (NaN = pas encore calculé). */
const labCache = new Float32Array(64 * 64 * 64 * 3).fill(NaN);
/** Réassignation : index de palette par clé RGB, remis à zéro à chaque génération. */
const assignMemo = new Int16Array(64 * 64 * 64);

function labOfRgbKey(r: number, g: number, b: number, out: Float32Array, o: number): void {
  const k = rgbKey(r, g, b) * 3;
  if (Number.isNaN(labCache[k])) {
    const lab = rgbToLab(binCenter(r), binCenter(g), binCenter(b));
    labCache[k] = lab[0];
    labCache[k + 1] = lab[1];
    labCache[k + 2] = lab[2];
  }
  out[o] = labCache[k];
  out[o + 1] = labCache[k + 1];
  out[o + 2] = labCache[k + 2];
}

/** Cache RGB → DMC le plus proche parmi les 489. */
const nearestCache = new Map<number, Dmc>();

function nearestDmcRgb(r: number, g: number, b: number): Dmc {
  const key = rgbKey(r, g, b);
  let d = nearestCache.get(key);
  if (!d) {
    d = nearestDmc(rgbToLab(binCenter(r), binCenter(g), binCenter(b)), DMC);
    nearestCache.set(key, d);
  }
  return d;
}

/** Générateur pseudo-aléatoire à graine fixe (mulberry32) : pas de scintillement en direct. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * k-means en Lab, init k-means++ à graine fixe, 10 itérations au plus
 * (arrêt anticipé si plus aucune case ne change de groupe). pts : L,a,b à plat.
 */
export function kmeans(input: Float32Array, k: number, iterations = 10): Float64Array {
  const pts = Float64Array.from(input);
  const n = pts.length / 3;
  const rand = rng(12345);
  const cent = new Float64Array(k * 3);
  const d2 = new Float64Array(n).fill(Infinity);
  const first = Math.floor(rand() * n);
  cent.set(pts.subarray(first * 3, first * 3 + 3), 0);
  for (let c = 1; c < k; c++) {
    let sum = 0;
    const cl = cent[(c - 1) * 3],
      ca = cent[(c - 1) * 3 + 1],
      cb = cent[(c - 1) * 3 + 2];
    for (let i = 0; i < n; i++) {
      const dl = pts[i * 3] - cl,
        da = pts[i * 3 + 1] - ca,
        db = pts[i * 3 + 2] - cb;
      const dd = dl * dl + da * da + db * db;
      if (dd < d2[i]) d2[i] = dd;
      sum += d2[i];
    }
    let target = rand() * sum;
    let pick = n - 1;
    for (let i = 0; i < n; i++) {
      target -= d2[i];
      if (target <= 0) {
        pick = i;
        break;
      }
    }
    cent.set(pts.subarray(pick * 3, pick * 3 + 3), c * 3);
  }
  const sums = new Float64Array(k * 4);
  const assign = new Int32Array(n).fill(-1);
  for (let it = 0; it < iterations; it++) {
    sums.fill(0);
    let changed = 0;
    for (let i = 0; i < n; i++) {
      const l = pts[i * 3],
        a = pts[i * 3 + 1],
        b = pts[i * 3 + 2];
      let best = 0,
        bd = Infinity;
      for (let c = 0, o = 0; c < k; c++, o += 3) {
        const dl = l - cent[o],
          da = a - cent[o + 1],
          db = b - cent[o + 2];
        const dd = dl * dl + da * da + db * db;
        if (dd < bd) {
          bd = dd;
          best = c;
        }
      }
      if (assign[i] !== best) {
        assign[i] = best;
        changed++;
      }
      sums[best * 4] += l;
      sums[best * 4 + 1] += a;
      sums[best * 4 + 2] += b;
      sums[best * 4 + 3]++;
    }
    if (changed === 0) break;
    for (let c = 0; c < k; c++) {
      const m = sums[c * 4 + 3];
      if (m > 0) {
        cent[c * 3] = sums[c * 4] / m;
        cent[c * 3 + 1] = sums[c * 4 + 1] / m;
        cent[c * 3 + 2] = sums[c * 4 + 2] / m;
      }
    }
  }
  return cent;
}

const SUBSAMPLE = 8000;

/**
 * Transforme les moyennes par case en grille DMC.
 * Étapes : Lab, retrait du fond, mapping direct si ≤ k couleurs, sinon k-means,
 * puis fusion des couleurs rares et tri de la palette par nombre de points.
 */
export function quantize(samples: CellSamples, p: GenParams, borderLab: Lab | null): Pattern {
  const n = p.cols * p.rows;
  const cells = new Int16Array(n).fill(EMPTY);
  const labs = new Float32Array(n * 3);
  const filled: number[] = [];
  const tol2 = p.bgTolerance * p.bgTolerance;

  for (let i = 0; i < n; i++) {
    if (samples[i * 4 + 3] < 0.5) continue;
    labOfRgbKey(samples[i * 4] | 0, samples[i * 4 + 1] | 0, samples[i * 4 + 2] | 0, labs, i * 3);
    if (p.removeBg && borderLab && dist2(labs.subarray(i * 3, i * 3 + 3), borderLab) <= tol2)
      continue;
    filled.push(i);
  }

  const k = Math.max(1, Math.min(60, Math.round(p.maxColors)));
  let pal: Dmc[] = [];

  // 1. Mapping direct vers les 489 DMC
  const direct = new Map<Dmc, number>();
  const directOf: Dmc[] = new Array(n);
  for (const i of filled) {
    const d = nearestDmcRgb(samples[i * 4] | 0, samples[i * 4 + 1] | 0, samples[i * 4 + 2] | 0);
    directOf[i] = d;
    if (!direct.has(d)) direct.set(d, direct.size);
  }

  if (direct.size <= k) {
    pal = [...direct.keys()];
    for (const i of filled) cells[i] = direct.get(directOf[i])!;
  } else {
    // 2. k-means en Lab sur un sous-échantillon
    const step = Math.max(1, filled.length / SUBSAMPLE);
    const m = Math.floor(filled.length / step);
    const pts = new Float32Array(m * 3);
    for (let j = 0; j < m; j++) {
      const i = filled[Math.floor(j * step)];
      pts.set(labs.subarray(i * 3, i * 3 + 3), j * 3);
    }
    const cent = kmeans(pts, Math.min(k, m));
    const set = new Set<Dmc>();
    for (let c = 0; c < cent.length / 3; c++) set.add(nearestDmc(cent.subarray(c * 3, c * 3 + 3)));
    pal = [...set];
    const pl = new Float32Array(pal.length * 3);
    pal.forEach((d, j) => pl.set(d.lab, j * 3));
    // Les cases de même couleur (6 bits par canal) ont le même Lab : un seul calcul.
    const memo = assignMemo.fill(-1);
    for (const i of filled) {
      const key = rgbKey(samples[i * 4] | 0, samples[i * 4 + 1] | 0, samples[i * 4 + 2] | 0);
      if (memo[key] >= 0) {
        cells[i] = memo[key];
        continue;
      }
      const l = labs[i * 3],
        a = labs[i * 3 + 1],
        b = labs[i * 3 + 2];
      let best = 0,
        bd = Infinity;
      for (let j = 0; j < pal.length; j++) {
        const dl = l - pl[j * 3],
          da = a - pl[j * 3 + 1],
          db = b - pl[j * 3 + 2];
        const dd = dl * dl + da * da + db * db;
        if (dd < bd) {
          bd = dd;
          best = j;
        }
      }
      cells[i] = memo[key] = best;
    }
  }

  const pattern: Pattern = { w: p.cols, h: p.rows, cells, pal };
  mergeRare(pattern, p.minStitches);
  sortPaletteByCount(pattern);
  return pattern;
}

function indexOfNearest(lab: ArrayLike<number>, pal: readonly Dmc[]): number {
  let best = 0,
    bd = Infinity;
  for (let j = 0; j < pal.length; j++) {
    const dd = dist2(lab, pal[j].lab);
    if (dd < bd) {
      bd = dd;
      best = j;
    }
  }
  return best;
}

/** Fusionne chaque couleur de moins de `min` points avec la plus proche, en commençant par la plus rare. */
export function mergeRare(p: Pattern, min: number): void {
  if (min <= 1) return;
  const counts = new Array<number>(p.pal.length).fill(0);
  for (const v of p.cells) if (v >= 0) counts[v]++;
  const remap = p.pal.map((_, i) => i);
  for (;;) {
    const alive = counts.map((_, i) => i).filter((i) => counts[i] > 0);
    if (alive.length <= 1) break;
    let rare = -1;
    for (const i of alive) if (counts[i] < min && (rare < 0 || counts[i] < counts[rare])) rare = i;
    if (rare < 0) break;
    const others = alive.filter((i) => i !== rare);
    const target =
      others[
        indexOfNearest(
          p.pal[rare].lab,
          others.map((i) => p.pal[i]),
        )
      ];
    counts[target] += counts[rare];
    counts[rare] = 0;
    for (let j = 0; j < remap.length; j++) if (remap[j] === rare) remap[j] = target;
  }
  for (let i = 0; i < p.cells.length; i++) if (p.cells[i] >= 0) p.cells[i] = remap[p.cells[i]];
}

/** Trie la palette par nombre de points décroissant et retire les couleurs inutilisées. */
export function sortPaletteByCount(p: Pattern): void {
  const counts = new Array<number>(p.pal.length).fill(0);
  for (const v of p.cells) if (v >= 0) counts[v]++;
  const order = p.pal
    .map((_, i) => i)
    .filter((i) => counts[i] > 0)
    .sort((a, b) => counts[b] - counts[a]);
  const remap = new Int16Array(p.pal.length).fill(EMPTY);
  order.forEach((old, ni) => (remap[old] = ni));
  for (let i = 0; i < p.cells.length; i++) if (p.cells[i] >= 0) p.cells[i] = remap[p.cells[i]];
  p.pal = order.map((i) => p.pal[i]);
}
