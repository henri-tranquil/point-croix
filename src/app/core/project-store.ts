import { Injectable, computed, signal } from '@angular/core';
import { DEFAULT_PARAMS, GenParams, imageRect } from './generate';
import { SourceImage, sampleImage } from './image';
import { GenerateClient } from './generate-client';
import { Pattern, countStitches, createPattern } from './pattern';
import { GridRenderer, ViewMode } from './grid-renderer';

/** Étapes du parcours : 1 image, 2 grille, 3 retouches, 4 impression. */
export type Step = 1 | 2 | 3 | 4;

export const STEPS: { n: Step; title: string; short: string }[] = [
  { n: 1, title: 'Choisir une image', short: 'Image' },
  { n: 2, title: 'Régler la grille', short: 'Grille' },
  { n: 3, title: 'Retoucher', short: 'Retouches' },
  { n: 4, title: 'Imprimer', short: 'Impression' },
];

/** État du projet. La grille est mutée sur place (performances) ; `rev` signale les changements. */
@Injectable({ providedIn: 'root' })
export class ProjectStore {
  readonly renderer = new GridRenderer();

  readonly step = signal<Step>(1);
  readonly title = signal('');
  readonly source = signal<SourceImage | null>(null);
  readonly params = signal<GenParams>({ ...DEFAULT_PARAMS });
  readonly fabric = signal('#ffffff');
  readonly ct = signal(14);
  readonly viewMode = signal<ViewMode>('colors');
  readonly overlayOpacity = signal(0);
  readonly message = signal('');

  /** Incrémenté à chaque modification de la grille. */
  readonly rev = signal(0);
  private _pattern: Pattern = createPattern(DEFAULT_PARAMS.cols, DEFAULT_PARAMS.rows);

  get pattern(): Pattern {
    return this._pattern;
  }

  /** Couleurs de la palette et nombre de points (recalculé quand `rev` change). */
  readonly counts = computed(() => {
    this.rev();
    return countStitches(this._pattern);
  });

  readonly dims = computed(() => {
    this.rev();
    return { w: this._pattern.w, h: this._pattern.h };
  });

  setPattern(p: Pattern, refit = false): void {
    this._pattern = p;
    this.renderer.setPattern(p, refit);
    this.rev.update((v) => v + 1);
  }

  /** Signale une modification sur place d'un rectangle de cases. */
  touched(x0: number, y0: number, x1: number, y1: number): void {
    this.renderer.updateRegion(x0, y0, x1, y1);
    this.rev.update((v) => v + 1);
  }

  // ---------- Génération en direct ----------

  private genFrame = 0;
  private readonly gen = new GenerateClient((p) => {
    // On ignore un résultat arrivé après le passage aux retouches
    if (this.step() > 2) return;
    const dimsChanged = p.w !== this._pattern.w || p.h !== this._pattern.h;
    this.setPattern(p, dimsChanged);
  });

  updateParams(patch: Partial<GenParams>): void {
    this.params.update((p) => ({ ...p, ...patch }));
    this.scheduleGenerate();
  }

  /** Recalcule l'aperçu, au plus une fois par frame. */
  scheduleGenerate(): void {
    if (this.genFrame) return;
    this.genFrame = requestAnimationFrame(() => {
      this.genFrame = 0;
      this.generateNow();
    });
  }

  private generateNow(): void {
    const src = this.source();
    if (!src) return;
    const p = this.params();
    this.gen.request(sampleImage(src, p), p, src.borderLab);
    this.syncOverlay();
  }

  setSource(src: SourceImage): void {
    this.source.set(src);
    // Proportions de l'image, sur la largeur actuelle
    const p = this.params();
    const rows = Math.max(1, Math.round((p.cols * src.height) / src.width));
    this.params.set({ ...p, rows: p.keepRatio ? rows : p.rows, zoom: 100, offX: 0, offY: 0 });
    this.step.set(2);
    this.scheduleGenerate();
  }

  /** Remet le cadrage de l'image à zéro. */
  resetFraming(): void {
    this.updateParams({ zoom: 100, offX: 0, offY: 0 });
  }

  syncOverlay(): void {
    const src = this.source();
    const op = this.overlayOpacity();
    this.renderer.overlay =
      src && op > 0 ? { image: src.canvas, rect: imageRect(src, this.params()), opacity: op } : null;
    this.renderer.draw();
  }

  syncView(): void {
    this.renderer.fabric = this.fabric();
    this.renderer.mode = this.viewMode();
    this.syncOverlay();
  }
}
