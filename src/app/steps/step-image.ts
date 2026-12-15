import { Component, inject, signal } from '@angular/core';
import { ProjectStore } from '../core/project-store';
import { loadImageFile } from '../core/image';

const ACCEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

/** Étape 1 : choisir l'image de départ. */
@Component({
  selector: 'app-step-image',
  template: `
    <div
      class="card"
      [class.over]="dragOver()"
      (dragover)="$event.preventDefault(); dragOver.set(true)"
      (dragleave)="dragOver.set(false)"
      (drop)="onDrop($event)"
    >
      <h2>Choisissez une image</h2>
      <p class="lead">
        Une photo, un dessin ou un logo. Le logiciel la transforme en grille de point de croix
        avec des fils DMC.
      </p>

      <button type="button" class="primary big" (click)="file.click()" [disabled]="loading()">
        @if (loading()) { Chargement… } @else { Choisir une image sur l'ordinateur }
      </button>
      <input #file type="file" [accept]="accept" (change)="onPick($event)" hidden />

      <p class="or">ou faites glisser l'image dans ce cadre</p>

      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }

      <p class="small">Images acceptées : photos JPG, images PNG, WebP ou SVG.</p>

      @if (store.source(); as src) {
        <div class="current">
          <p>Image actuelle : {{ store.title() || 'sans nom' }} ({{ src.width }} × {{ src.height }} pixels)</p>
          <button type="button" class="big" (click)="store.step.set(2)">Garder cette image et continuer</button>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: grid; place-items: center; padding: 32px 16px; overflow-y: auto; }
    .card {
      width: min(680px, 100%); text-align: center; padding: 40px 32px;
      background: var(--panel); border: 3px dashed var(--line-strong); border-radius: 24px;
    }
    .card.over { border-color: var(--accent); background: var(--accent-soft); }
    h2 { font-size: 32px; margin: 0 0 12px; text-transform: none; letter-spacing: 0; color: var(--ink); }
    .lead { font-size: 20px; margin: 0 0 28px; }
    .big { font-size: 22px; padding: 18px 32px; min-height: 64px; }
    .or { font-size: 18px; color: var(--ink-soft); margin: 20px 0; }
    .small { font-size: 16px; color: var(--ink-soft); }
    .current { margin-top: 28px; padding-top: 24px; border-top: 2px solid var(--line); }
    .current p { font-size: 18px; }
  `,
})
export class StepImage {
  protected readonly store = inject(ProjectStore);
  protected readonly accept = ACCEPT.join(',');
  protected readonly dragOver = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  protected onPick(e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (f) this.load(f);
    input.value = '';
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    const f = e.dataTransfer?.files[0];
    if (f) this.load(f);
  }

  private async load(f: File): Promise<void> {
    this.error.set('');
    if (!ACCEPT.includes(f.type)) {
      this.error.set("Ce fichier n'est pas une image que le logiciel sait lire. Choisissez une photo JPG ou une image PNG.");
      return;
    }
    this.loading.set(true);
    try {
      const src = await loadImageFile(f);
      this.store.title.set(f.name.replace(/\.[^.]+$/, ''));
      this.store.setSource(src);
    } catch {
      this.error.set("Impossible d'ouvrir cette image. Elle est peut-être abîmée : essayez-en une autre.");
    } finally {
      this.loading.set(false);
    }
  }
}
