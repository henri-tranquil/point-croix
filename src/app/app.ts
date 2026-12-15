import { Component, computed, inject } from '@angular/core';
import { ProjectStore, STEPS, Step } from './core/project-store';
import { GridView } from './grid-view/grid-view';
import { PalettePanel } from './palette-panel/palette-panel';
import { StepImage } from './steps/step-image';
import { GridSettings } from './steps/grid-settings';

@Component({
  selector: 'app-root',
  imports: [GridView, PalettePanel, StepImage, GridSettings],
  styleUrl: './app.scss',
  template: `
    <header>
      <h1>Ma grille de point de croix</h1>
      @if (store.source()) {
        <label class="title">
          <span>Nom de l'ouvrage</span>
          <input [value]="store.title()" (input)="store.title.set($any($event.target).value)" placeholder="Sans nom" />
        </label>
      }
    </header>

    <nav class="steps" aria-label="Étapes">
      <ol>
        @for (s of steps; track s.n) {
          <li>
            <button
              type="button"
              [class.current]="store.step() === s.n"
              [class.done]="store.step() > s.n"
              [disabled]="!canGo(s.n)"
              [attr.aria-current]="store.step() === s.n ? 'step' : null"
              (click)="go(s.n)"
            >
              <span class="num">{{ store.step() > s.n ? '✓' : s.n }}</span>
              <span class="lbl">{{ s.title }}</span>
            </button>
          </li>
        }
      </ol>
    </nav>

    @if (store.step() === 1) {
      <app-step-image class="full" />
    } @else {
      <main class="work">
        <aside class="left">
          <h2>Étape {{ store.step() }} : {{ current().title }}</h2>
          @switch (store.step()) {
            @case (2) { <app-grid-settings /> }
            @default {
              <p class="soon">Cette étape n'est pas encore prête. Elle arrive bientôt.</p>
            }
          }
        </aside>
        <app-grid-view class="grid" />
        <aside class="right"><app-palette-panel /></aside>
      </main>

      <footer>
        <button type="button" class="big" (click)="go(prevStep())">← Retour</button>
        <span class="where">Étape {{ store.step() }} sur 4</span>
        @if (store.step() < 4) {
          <button type="button" class="big primary" (click)="go(nextStep())" [disabled]="!canGo(nextStep())">
            Continuer : {{ next().title.toLowerCase() }} →
          </button>
        } @else {
          <span></span>
        }
      </footer>
    }
  `,
})
export class App {
  protected readonly store = inject(ProjectStore);
  protected readonly steps = STEPS;
  protected readonly current = computed(() => STEPS[this.store.step() - 1]);
  protected readonly next = computed(() => STEPS[Math.min(3, this.store.step())]);

  protected prevStep(): Step {
    return Math.max(1, this.store.step() - 1) as Step;
  }
  protected nextStep(): Step {
    return Math.min(4, this.store.step() + 1) as Step;
  }

  /** Sans image, seule l'étape 1 est accessible. */
  protected canGo(n: Step): boolean {
    return n === 1 || !!this.store.source();
  }

  protected go(n: Step): void {
    if (this.canGo(n)) this.store.step.set(n);
  }
}
