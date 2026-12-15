import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, inject, viewChild } from '@angular/core';
import { ProjectStore } from '../core/project-store';

/**
 * Zone de la grille. Les événements pointeur sont gérés hors zone Angular :
 * le rendu ne passe pas par la détection de changements.
 */
@Component({
  selector: 'app-grid-view',
  template: `
    <canvas #cv class="cv" [class.drag-image]="moveImageMode()" aria-label="Aperçu de la grille"></canvas>
    @if (moveImageMode()) {
      <p class="tip">Faites glisser l'image avec la souris (ou le doigt) pour la placer.</p>
    }
    <div class="zoom" role="group" aria-label="Zoom">
      <button type="button" (click)="zoom(1 / 1.4)" aria-label="Voir plus petit" title="Voir plus petit">−</button>
      <button type="button" class="all" (click)="store.renderer.fit()">Voir tout</button>
      <button type="button" (click)="zoom(1.4)" aria-label="Voir plus grand" title="Voir plus grand">+</button>
    </div>
  `,
  styles: `
    :host { position: relative; display: block; overflow: hidden; background: var(--canvas-bg); }
    .cv { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; }
    .cv.drag-image { cursor: move; }
    .tip {
      position: absolute; left: 50%; top: 12px; transform: translateX(-50%); margin: 0;
      padding: 8px 16px; border-radius: 999px; background: rgba(255,255,255,.92);
      box-shadow: 0 1px 4px rgba(0,0,0,.15); font-size: 16px; white-space: nowrap; pointer-events: none;
    }
    .zoom {
      position: absolute; right: 16px; bottom: 16px; display: flex; gap: 8px;
      background: rgba(255,255,255,.92); padding: 8px; border-radius: 16px; box-shadow: 0 2px 8px rgba(0,0,0,.18);
    }
    .zoom button { min-width: 56px; height: 56px; font-size: 30px; font-weight: 700; border-radius: 12px; }
    .zoom button.all { font-size: 18px; padding: 0 16px; }
  `,
})
export class GridView implements AfterViewInit, OnDestroy {
  protected readonly store = inject(ProjectStore);
  private readonly zone = inject(NgZone);
  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private cleanup: (() => void)[] = [];

  /** À l'étape 2, glisser déplace l'image dans la grille. */
  protected moveImageMode(): boolean {
    return this.store.step() === 2 && !!this.store.source();
  }

  protected zoom(f: number): void {
    const b = this.cv().nativeElement.getBoundingClientRect();
    this.store.renderer.zoomAt(f, b.width / 2, b.height / 2);
  }

  ngAfterViewInit(): void {
    const canvas = this.cv().nativeElement;
    const r = this.store.renderer;
    r.attach(canvas);
    r.setPattern(this.store.pattern, true);
    this.store.syncView();

    this.zone.runOutsideAngular(() => {
      const on = <K extends keyof HTMLElementEventMap>(
        type: K,
        fn: (e: HTMLElementEventMap[K]) => void,
        opts?: AddEventListenerOptions,
      ) => {
        canvas.addEventListener(type, fn as EventListener, opts);
        this.cleanup.push(() => canvas.removeEventListener(type, fn as EventListener));
      };

      on(
        'wheel',
        (e) => {
          e.preventDefault();
          const b = canvas.getBoundingClientRect();
          r.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top);
        },
        { passive: false },
      );

      on('pointerdown', (e) => {
        canvas.setPointerCapture(e.pointerId);
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 2) this.pinchDist = this.pinchSpan();
      });

      on('pointermove', (e) => {
        const prev = this.pointers.get(e.pointerId);
        if (!prev) return;
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        prev.x = e.clientX;
        prev.y = e.clientY;

        if (this.pointers.size >= 2) {
          // Pincement à deux doigts : zoom centré entre les doigts
          const d = this.pinchSpan();
          const b = canvas.getBoundingClientRect();
          const [a, c] = [...this.pointers.values()];
          if (this.pinchDist > 0) r.zoomAt(d / this.pinchDist, (a.x + c.x) / 2 - b.left, (a.y + c.y) / 2 - b.top);
          this.pinchDist = d;
          return;
        }

        // Clic droit ou molette enfoncée : on déplace toujours la vue
        if (this.moveImageMode() && (e.buttons & 6) === 0) {
          const p = this.store.params();
          this.zone.run(() =>
            this.store.updateParams({ offX: p.offX + dx / r.scale, offY: p.offY + dy / r.scale }),
          );
        } else {
          r.panBy(dx, dy);
        }
      });

      const end = (e: PointerEvent) => {
        this.pointers.delete(e.pointerId);
        this.pinchDist = 0;
      };
      on('pointerup', end);
      on('pointercancel', end);
      on('contextmenu', (e) => e.preventDefault());
    });
  }

  private pinchSpan(): number {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  ngOnDestroy(): void {
    this.cleanup.forEach((f) => f());
    this.store.renderer.detach();
  }
}
