import { Component, computed, inject } from '@angular/core';
import { ProjectStore } from '../core/project-store';
import { SYMS, symbolFor } from '../core/pattern';
import { DMC_CREDIT } from '../core/dmc';
import { ViewMode } from '../core/grid-renderer';

/** Panneau de droite : affichage de la grille et liste des fils à acheter. */
@Component({
  selector: 'app-palette-panel',
  template: `
    <h3>Affichage de la grille</h3>
    <div class="seg" role="group" aria-label="Affichage de la grille">
      @for (m of modes; track m.id) {
        <button type="button" [class.on]="store.viewMode() === m.id" [attr.aria-pressed]="store.viewMode() === m.id" (click)="setMode(m.id)">
          {{ m.label }}
        </button>
      }
    </div>

    <h3>Fils à acheter</h3>
    <p class="sum">
      <strong>{{ rows().length }} couleur{{ rows().length > 1 ? 's' : '' }}</strong>,
      {{ total().toLocaleString('fr-FR') }} croix en tout
    </p>
    @if (rows().length > syms) {
      <p class="warn">Plus de {{ syms }} couleurs : certains symboles servent deux fois.</p>
    }
    <ul class="pal">
      @for (r of rows(); track r.i) {
        <li>
          <span class="chip" [style.background]="r.dmc.hex" [style.color]="r.dmc.light ? '#111' : '#fff'" aria-hidden="true">{{ r.sym }}</span>
          <span class="txt">
            <span class="code">DMC {{ r.dmc.code }}</span>
            <span class="name">{{ r.dmc.name }}</span>
          </span>
          <span class="n">{{ r.count.toLocaleString('fr-FR') }}<small> croix</small></span>
        </li>
      } @empty {
        <li class="empty">Aucune couleur pour l'instant.</li>
      }
    </ul>
    <p class="help">Une case vide sur la grille = tissu non brodé.</p>
    <p class="credit">{{ credit }}</p>
  `,
  styles: `
    :host { display: block; }
    h3 { font-size: 20px; margin: 20px 0 10px; }
    .seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .seg button { min-height: 52px; font-size: 16px; padding: 4px; }
    .seg button.on { background: var(--accent); color: #fff; border-color: var(--accent); }
    .sum { font-size: 18px; margin: 0 0 8px; }
    .pal { list-style: none; margin: 0; padding: 0; }
    .pal li {
      display: grid; grid-template-columns: 44px 1fr auto; gap: 12px; align-items: center;
      padding: 8px 0; border-bottom: 1px solid var(--line);
    }
    .chip {
      width: 44px; height: 44px; display: grid; place-items: center; font-size: 22px; font-weight: 600;
      border: 2px solid rgba(0,0,0,.3); border-radius: 8px;
    }
    .txt { display: flex; flex-direction: column; min-width: 0; }
    .code { font-weight: 700; font-size: 18px; }
    .name { color: var(--ink-soft); font-size: 16px; }
    .n { font-variant-numeric: tabular-nums; font-size: 17px; text-align: right; }
    .n small { font-size: 14px; color: var(--ink-soft); }
    .empty { display: block !important; color: var(--ink-soft); }
    .warn { color: #7a4b00; background: #fff4d6; padding: 8px 12px; border-radius: 10px; }
    .help { color: var(--ink-soft); font-size: 16px; }
    .credit { font-size: 14px; color: var(--ink-soft); margin-top: 20px; }
  `,
})
export class PalettePanel {
  protected readonly store = inject(ProjectStore);
  protected readonly syms = SYMS.length;
  protected readonly credit = DMC_CREDIT;
  protected readonly modes: { id: ViewMode; label: string }[] = [
    { id: 'colors', label: 'Couleurs' },
    { id: 'symbols', label: 'Symboles' },
    { id: 'both', label: 'Les deux' },
  ];

  protected readonly rows = computed(() => {
    const counts = this.store.counts();
    const pal = this.store.pattern.pal;
    return pal.map((dmc, i) => ({ i, dmc, sym: symbolFor(i), count: counts[i] ?? 0 }));
  });

  protected readonly total = computed(() => this.store.counts().reduce((a, b) => a + b, 0));

  protected setMode(m: ViewMode): void {
    this.store.viewMode.set(m);
    this.store.syncView();
  }
}
