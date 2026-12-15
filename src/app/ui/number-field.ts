import { Component, input, output } from '@angular/core';

let nextId = 0;

/**
 * Réglage numérique facile à manier : gros boutons − et +, valeur modifiable au clavier.
 * Plus simple qu'un curseur pour une main moins sûre.
 */
@Component({
  selector: 'app-number-field',
  template: `
    <div class="nf">
      <label class="lbl" [attr.for]="id">{{ label() }}</label>
      <div class="ctrl">
        <button type="button" class="pm" (click)="bump(-1)" [disabled]="value() <= min()" [attr.aria-label]="'Diminuer : ' + label()">−</button>
        <input
          [id]="id"
          type="number"
          inputmode="numeric"
          [min]="min()"
          [max]="max()"
          [step]="step()"
          [value]="value()"
          (change)="typed($event)"
        />
        <button type="button" class="pm" (click)="bump(1)" [disabled]="value() >= max()" [attr.aria-label]="'Augmenter : ' + label()">+</button>
        @if (unit()) { <span class="unit">{{ unit() }}</span> }
      </div>
      @if (help()) { <p class="help">{{ help() }}</p> }
    </div>
  `,
  styles: `
    .nf { margin: 14px 0; }
    .lbl { display: block; font-weight: 600; margin-bottom: 6px; }
    .ctrl { display: flex; align-items: center; gap: 8px; }
    .pm {
      width: 52px; height: 52px; padding: 0; font-size: 30px; line-height: 1; font-weight: 700;
      flex: none; border-radius: 12px;
    }
    input {
      width: 96px; height: 52px; text-align: center; font-size: 22px; font-weight: 600;
      border: 2px solid var(--line-strong); border-radius: 12px;
    }
    .unit { font-size: 18px; color: var(--ink-soft); }
    .help { margin: 6px 0 0; color: var(--ink-soft); font-size: 16px; }
  `,
})
export class NumberField {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly min = input(0);
  readonly max = input(100);
  readonly step = input(1);
  readonly unit = input('');
  readonly help = input('');
  readonly valueChange = output<number>();

  protected readonly id = `nf-${nextId++}`;

  protected bump(dir: 1 | -1): void {
    this.emit(this.value() + dir * this.step());
  }

  protected typed(e: Event): void {
    const el = e.target as HTMLInputElement;
    const v = Number(el.value.replace(',', '.'));
    if (Number.isFinite(v)) this.emit(v);
    // Réaffiche la valeur retenue (bornée) si la saisie était hors limites
    el.value = String(this.value());
  }

  private emit(v: number): void {
    const s = this.step();
    const clamped = Math.min(this.max(), Math.max(this.min(), Math.round(v / s) * s));
    this.valueChange.emit(Number(clamped.toFixed(4)));
  }
}
