import { describe, expect, it } from 'vitest';
import { rgbToLab } from './color';
import { DMC, dmcByCode, nearestDmc, searchDmc } from './dmc';
import {
  SYMS,
  createPattern,
  decodeRle,
  encodeRle,
  parseProject,
  serializeProject,
} from './pattern';

describe('couleur', () => {
  it('convertit le blanc et le noir en Lab', () => {
    const w = rgbToLab(255, 255, 255);
    expect(w[0]).toBeCloseTo(100, 1);
    expect(Math.abs(w[1])).toBeLessThan(0.01);
    expect(rgbToLab(0, 0, 0)[0]).toBeCloseTo(0, 5);
  });
});

describe('DMC', () => {
  it('contient 489 couleurs avec un Lab', () => {
    expect(DMC.length).toBe(489);
    expect(DMC.every((d) => d.lab.every(Number.isFinite))).toBe(true);
  });
  it('trouve par code et le plus proche', () => {
    const d = dmcByCode('310')!;
    expect(d).toBeDefined();
    expect(nearestDmc(d.lab).code).toBe('310');
    expect(searchDmc('salmon').length).toBeGreaterThan(0);
  });
});

describe('symboles', () => {
  it('sont uniques et dans Latin-1', () => {
    expect(new Set(SYMS).size).toBe(SYMS.length);
    expect(SYMS.every((s) => s.charCodeAt(0) < 256)).toBe(true);
  });
});

describe('RLE et projet', () => {
  it('fait un aller-retour', () => {
    const cells = Int16Array.from([-1, -1, -1, 0, 0, 1, 2, 2]);
    const s = encodeRle(cells);
    expect(s).toBe('-1x3,0x2,1,2x2');
    expect(Array.from(decodeRle(s, cells.length))).toEqual(Array.from(cells));
  });
  it('sérialise et relit un projet, remplace les codes inconnus', () => {
    const p = createPattern(3, 2, [dmcByCode('321')!, dmcByCode('815')!]);
    p.cells.set([0, 1, -1, -1, 0, 0]);
    const file = JSON.parse(JSON.stringify(serializeProject(p, { title: 't', fabric: '#ffffff', ct: 14 })));
    const back = parseProject(file);
    expect(Array.from(back.pattern.cells)).toEqual(Array.from(p.cells));
    expect(back.warnings).toEqual([]);
    file.palette[1] = 'ZZZ';
    expect(parseProject(file).warnings.length).toBe(1);
  });
});

describe('noms français', () => {
  it('traduit tous les noms DMC', () => {
    const untranslated = DMC.filter((d) => d.name === d.nameEn && !['Mauve', 'Melon', 'Jade', 'Chartreuse', 'Turquoise', 'Violet', 'Rose'].some((w) => d.nameEn.startsWith(w)));
    expect(untranslated.map((d) => d.nameEn)).toEqual([]);
    expect(dmcByCode('3713')!.name).toBe('Saumon très clair');
    expect(searchDmc('saumon tres').length).toBeGreaterThan(0);
  });
});
