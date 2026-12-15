import { Component, computed, inject } from '@angular/core';
import { ProjectStore } from '../core/project-store';
import { GenParams } from '../core/generate';
import { finishedCm } from '../core/pattern';
import { NumberField } from '../ui/number-field';

export const FABRIC_COUNTS = [
  { ct: 11, label: 'Aïda 11 (grosses croix)' },
  { ct: 14, label: 'Aïda 14 (la plus courante)' },
  { ct: 16, label: 'Aïda 16' },
  { ct: 18, label: 'Aïda 18 (petites croix)' },
];

export const FABRICS = [
  { hex: '#ffffff', label: 'Blanc' },
  { hex: '#f3ead8', label: 'Écru' },
  { hex: '#fbf5e6', label: 'Crème' },
  { hex: '#cfd8dc', label: 'Gris clair' },
  { hex: '#1f1f1f', label: 'Noir' },
];

/** Étape 2 : réglages de la grille, en mots simples. */
@Component({
  selector: 'app-grid-settings',
  imports: [NumberField],
  template: `
    <section>
      <h3><span class="n">1</span> Taille de l'ouvrage</h3>
      <app-number-field
        label="Largeur"
        unit="croix"
        [value]="p().cols"
        [min]="10"
        [max]="300"
        [step]="5"
        (valueChange)="setCols($event)"
      />
      @if (p().keepRatio) {
        <p class="info">Hauteur : <strong>{{ p().rows }} croix</strong> (calculée pour ne pas déformer l'image)</p>
      } @else {
        <app-number-field label="Hauteur" unit="croix" [value]="p().rows" [min]="10" [max]="300" [step]="5" (valueChange)="setRows($event)" />
      }

      <label class="field">
        <span class="lbl">Votre toile</span>
        <select (change)="store.ct.set(+$any($event.target).value)">
          @for (f of counts; track f.ct) {
            <option [value]="f.ct" [selected]="f.ct === store.ct()">{{ f.label }}</option>
          }
        </select>
      </label>
      <p class="result">Taille une fois brodé : <strong>{{ cm(p().cols) }} × {{ cm(p().rows) }} cm</strong></p>
    </section>

    <section>
      <h3><span class="n">2</span> Couleurs</h3>
      <app-number-field
        label="Nombre de couleurs de fil"
        [value]="p().maxColors"
        [min]="2"
        [max]="60"
        help="Moins de couleurs : plus simple à broder et moins de fils à acheter."
        (valueChange)="set({ maxColors: $event })"
      />
      <label class="switch">
        <input type="checkbox" [checked]="p().removeBg" (change)="set({ removeBg: checked($event) })" />
        <span>Ne pas broder le fond</span>
      </label>
      <p class="help">Le fond de l'image est laissé vide : on verra le tissu.</p>
      @if (p().removeBg) {
        @if (store.source()?.borderLab) {
          <app-number-field
            label="Quelle part du fond enlever"
            [value]="p().bgTolerance"
            [min]="2"
            [max]="60"
            [step]="2"
            help="Augmentez si un peu de fond reste. Diminuez si le motif disparaît."
            (valueChange)="set({ bgTolerance: $event })"
          />
        } @else {
          <p class="help">Cette image n'a pas de fond à enlever (il est déjà transparent).</p>
        }
      }
    </section>

    <section>
      <h3><span class="n">3</span> Placer l'image</h3>
      <app-number-field
        label="Taille de l'image dans la grille"
        unit="%"
        [value]="p().zoom"
        [min]="20"
        [max]="400"
        [step]="10"
        (valueChange)="set({ zoom: $event })"
      />
      <p class="lbl">Déplacer l'image</p>
      <div class="pad" role="group" aria-label="Déplacer l'image">
        <button type="button" class="up" (click)="move(0, -1)" aria-label="Vers le haut">↑</button>
        <button type="button" class="left" (click)="move(-1, 0)" aria-label="Vers la gauche">←</button>
        <button type="button" class="mid" (click)="store.resetFraming()">Recentrer</button>
        <button type="button" class="right" (click)="move(1, 0)" aria-label="Vers la droite">→</button>
        <button type="button" class="down" (click)="move(0, 1)" aria-label="Vers le bas">↓</button>
      </div>
      <p class="help">Vous pouvez aussi faire glisser l'image directement sur la grille.</p>
    </section>

    <details>
      <summary>Plus de réglages</summary>

      <label class="switch">
        <input type="checkbox" [checked]="p().keepRatio" (change)="setKeepRatio(checked($event))" />
        <span>Garder les proportions de l'image</span>
      </label>

      <app-number-field
        label="Enlever les couleurs presque absentes"
        unit="croix"
        [value]="p().minStitches"
        [min]="0"
        [max]="200"
        [step]="5"
        help="Une couleur utilisée moins de fois que ce nombre est remplacée par la plus proche. 0 = désactivé."
        (valueChange)="set({ minStitches: $event })"
      />

      <p class="lbl">Couleur du tissu</p>
      <div class="swatches" role="group" aria-label="Couleur du tissu">
        @for (f of fabrics; track f.hex) {
          <button
            type="button"
            class="sw"
            [class.on]="store.fabric() === f.hex"
            [attr.aria-pressed]="store.fabric() === f.hex"
            (click)="setFabric(f.hex)"
          >
            <span class="dot" [style.background]="f.hex"></span>{{ f.label }}
          </button>
        }
        <label class="sw other">
          <input type="color" [value]="store.fabric()" (input)="setFabric($any($event.target).value)" />
          Autre…
        </label>
      </div>

      <app-number-field
        label="Montrer l'image d'origine par-dessus"
        unit="%"
        [value]="overlayPct()"
        [min]="0"
        [max]="100"
        [step]="10"
        help="Pour comparer la grille avec l'image. 0 = cachée."
        (valueChange)="setOverlay($event)"
      />
    </details>
  `,
  styles: `
    :host { display: block; }
    section { padding: 4px 0 18px; border-bottom: 2px solid var(--line); }
    h3 { display: flex; align-items: center; gap: 10px; font-size: 22px; margin: 18px 0 4px; }
    .n {
      display: inline-grid; place-items: center; width: 34px; height: 34px; border-radius: 50%;
      background: var(--accent); color: #fff; font-size: 18px; flex: none;
    }
    .info, .result { font-size: 18px; margin: 10px 0; }
    .result { padding: 12px 14px; background: var(--accent-soft); border-radius: 12px; }
    .lbl { display: block; font-weight: 600; margin: 14px 0 6px; }
    .field { display: block; margin: 14px 0; }
    select { width: 100%; height: 52px; font-size: 18px; }
    .help { margin: 6px 0 0; color: var(--ink-soft); font-size: 16px; }

    .switch { display: flex; align-items: center; gap: 12px; margin: 16px 0 0; font-size: 19px; font-weight: 600; cursor: pointer; }
    .switch input { width: 30px; height: 30px; accent-color: var(--accent); flex: none; }

    .pad {
      display: grid; grid-template-columns: repeat(3, 64px); grid-template-rows: repeat(3, 56px);
      gap: 6px; grid-template-areas: '. up .' 'left mid right' '. down .';
    }
    .pad button { font-size: 28px; font-weight: 700; padding: 0; border-radius: 12px; }
    .pad .up { grid-area: up; } .pad .down { grid-area: down; }
    .pad .left { grid-area: left; } .pad .right { grid-area: right; }
    .pad .mid { grid-area: mid; font-size: 13px; font-weight: 600; }

    details { margin: 18px 0; }
    summary {
      font-size: 20px; font-weight: 600; cursor: pointer; padding: 14px 16px;
      background: var(--panel-2); border: 2px solid var(--line-strong); border-radius: 12px;
    }
    details[open] summary { margin-bottom: 8px; }

    .swatches { display: flex; flex-wrap: wrap; gap: 8px; }
    .sw { display: inline-flex; align-items: center; gap: 8px; min-height: 48px; font-size: 17px; }
    .sw.on { border-color: var(--accent); box-shadow: inset 0 0 0 2px var(--accent); }
    .dot { width: 24px; height: 24px; border-radius: 50%; border: 1px solid rgba(0,0,0,.35); }
    .other {
      padding: 4px 12px; border: 2px solid var(--line-strong); border-radius: 12px; background: #fff; cursor: pointer; margin: 0;
    }
    .other input { width: 32px; height: 32px; padding: 0; border: none; background: none; }
  `,
})
export class GridSettings {
  protected readonly store = inject(ProjectStore);
  protected readonly p = this.store.params;
  protected readonly counts = FABRIC_COUNTS;
  protected readonly fabrics = FABRICS;
  protected readonly overlayPct = computed(() => Math.round(this.store.overlayOpacity() * 100));

  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }

  protected set(patch: Partial<GenParams>): void {
    this.store.updateParams(patch);
  }

  protected cm(points: number): string {
    return finishedCm(points, this.store.ct()).toFixed(1).replace('.', ',');
  }

  private ratio(): number {
    const s = this.store.source();
    return s ? s.height / s.width : 1;
  }

  protected setCols(cols: number): void {
    const patch: Partial<GenParams> = { cols };
    if (this.p().keepRatio) patch.rows = clampDim(Math.round(cols * this.ratio()));
    this.set(patch);
  }

  protected setRows(rows: number): void {
    this.set({ rows });
  }

  protected setKeepRatio(keep: boolean): void {
    const patch: Partial<GenParams> = { keepRatio: keep };
    if (keep) patch.rows = clampDim(Math.round(this.p().cols * this.ratio()));
    this.set(patch);
  }

  protected move(dx: number, dy: number): void {
    const p = this.p();
    this.set({ offX: p.offX + dx, offY: p.offY + dy });
  }

  protected setFabric(hex: string): void {
    this.store.fabric.set(hex);
    this.store.syncView();
  }

  protected setOverlay(pct: number): void {
    this.store.overlayOpacity.set(pct / 100);
    this.store.syncOverlay();
  }
}

function clampDim(v: number): number {
  return Math.max(5, Math.min(500, v));
}
