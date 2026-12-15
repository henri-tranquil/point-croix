import floss from 'craft-color-codes/data/json/dmc-floss.json';
import { Lab, dist2, luminance, rgbToLab } from './color';
import { translateDmcName } from './dmc-fr';

export interface Dmc {
  code: string;
  /** Nom en français (notre traduction). */
  name: string;
  /** Nom anglais d'origine. */
  nameEn: string;
  hex: string;
  rgb: [number, number, number];
  lab: Lab;
  /** Couleur claire : encre foncée par-dessus. */
  light: boolean;
}

/** Les 489 couleurs DMC Mouliné Spécial art. 117, Lab pré-calculé. */
export const DMC: readonly Dmc[] = floss.colors.map((c) => {
  const rgb = c.rgb as [number, number, number];
  return {
    code: c.code,
    name: translateDmcName(c.name),
    nameEn: c.name,
    hex: c.hex.toUpperCase(),
    rgb,
    lab: rgbToLab(rgb[0], rgb[1], rgb[2]),
    light: luminance(rgb[0], rgb[1], rgb[2]) > 0.35,
  };
});

const BY_CODE = new Map(DMC.map((d) => [d.code.toUpperCase(), d]));

export function dmcByCode(code: string): Dmc | undefined {
  return BY_CODE.get(code.trim().toUpperCase());
}

/** DMC le plus proche d'une couleur Lab (CIE76), parmi `among` (toutes par défaut). */
export function nearestDmc(lab: ArrayLike<number>, among: readonly Dmc[] = DMC): Dmc {
  let best = among[0];
  let bd = Infinity;
  for (const d of among) {
    const dd = dist2(lab, d.lab);
    if (dd < bd) {
      bd = dd;
      best = d;
    }
  }
  return best;
}

/** Minuscules sans accents, pour chercher « bleu fonce » comme « Bleu foncé ». */
function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe');
}

/** Recherche par code (début) ou par nom français ou anglais, sans tenir compte des accents. */
export function searchDmc(query: string): Dmc[] {
  const q = fold(query.trim());
  if (!q) return [...DMC];
  return DMC.filter(
    (d) => d.code.toLowerCase().startsWith(q) || fold(d.name).includes(q) || fold(d.nameEn).includes(q),
  );
}

export const DMC_CREDIT =
  'Couleurs DMC : craft-color-codes (MakeBead), licence CC BY 4.0. Noms traduits en français par nos soins. ' +
  "Les couleurs à l'écran sont approchées : comparez avec vos vrais fils avant d'acheter.";
