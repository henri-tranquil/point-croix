import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, averageBlocks, dominantBorderLab, quantize } from './generate';
import { countStitches } from './pattern';

/** Échantillons : une couleur par case, alpha 1. */
function samplesOf(colors: [number, number, number, number?][]): Float32Array {
  const s = new Float32Array(colors.length * 4);
  colors.forEach(([r, g, b, a = 1], i) => s.set([r, g, b, a], i * 4));
  return s;
}

describe('averageBlocks', () => {
  it('moyenne pondérée par alpha', () => {
    // 1 case de 2×2 : deux pixels rouges opaques, deux transparents
    const data = [255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 255, 0];
    const out = averageBlocks(data, 1, 1, 2);
    expect(out[0]).toBe(255);
    expect(out[2]).toBe(0);
    expect(out[3]).toBeCloseTo(0.5);
  });
});

describe('quantize', () => {
  const base = { ...DEFAULT_PARAMS, cols: 4, rows: 1 };

  it('rend vides les cases transparentes', () => {
    const p = quantize(samplesOf([[255, 0, 0, 0.2], [255, 0, 0], [0, 0, 255], [0, 0, 255]]), base, null);
    expect(p.cells[0]).toBe(-1);
    expect(p.pal.length).toBe(2);
    expect(countStitches(p)).toEqual([2, 1]); // trié par nombre de points
  });

  it('limite le nombre de couleurs avec k-means', () => {
    const cols: [number, number, number][] = [];
    for (let i = 0; i < 100; i++) cols.push([i * 2.5, 255 - i * 2.5, (i * 7) % 255]);
    const p = quantize(samplesOf(cols), { ...base, cols: 100, maxColors: 5 }, null);
    expect(p.pal.length).toBeGreaterThan(1);
    expect(p.pal.length).toBeLessThanOrEqual(5);
    expect(p.cells.every((v) => v >= 0 && v < p.pal.length)).toBe(true);
  });

  it('est déterministe', () => {
    const cols: [number, number, number][] = [];
    for (let i = 0; i < 300; i++) cols.push([(i * 37) % 255, (i * 91) % 255, (i * 13) % 255]);
    const a = quantize(samplesOf(cols), { ...base, cols: 300, maxColors: 8 }, null);
    const b = quantize(samplesOf(cols), { ...base, cols: 300, maxColors: 8 }, null);
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
  });

  it('fusionne les couleurs rares', () => {
    const p = quantize(
      samplesOf([[255, 0, 0], [250, 10, 10], [250, 10, 10], [250, 10, 10]]),
      { ...base, minStitches: 2 },
      null,
    );
    expect(p.pal.length).toBe(1);
  });

  it('retire le fond', () => {
    const white: [number, number, number] = [255, 255, 255];
    const bg = dominantBorderLab([255, 255, 255, 255], 1, 1);
    const p = quantize(samplesOf([white, white, [0, 0, 0], white]), { ...base, removeBg: true }, bg);
    expect(Array.from(p.cells)).toEqual([-1, -1, 0, -1]);
  });
});
