import { Lab } from './color';
import { dmcByCode } from './dmc';
import { CellSamples, GenParams, quantize } from './generate';
import { Pattern } from './pattern';

export interface GenRequest {
  id: number;
  samples: CellSamples;
  params: GenParams;
  borderLab: Lab | null;
}

export interface GenResponse {
  id: number;
  w: number;
  h: number;
  cells: Int16Array;
  codes: string[];
}

/**
 * Quantification dans un Web Worker : l'interface reste fluide pendant le calcul.
 * Une seule requête à la fois ; si d'autres arrivent entre-temps, seule la dernière est gardée.
 */
export class GenerateClient {
  private worker: Worker | null = null;
  private busy = false;
  private pending: Omit<GenRequest, 'id'> | null = null;
  private nextId = 1;

  constructor(private readonly onResult: (p: Pattern) => void) {
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./generate.worker', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data }: MessageEvent<GenResponse>) => this.receive(data);
        this.worker.onerror = () => {
          // Repli sur le thread principal si le worker ne démarre pas
          this.worker = null;
          this.busy = false;
          this.flush();
        };
      } catch {
        this.worker = null;
      }
    }
  }

  request(samples: CellSamples, params: GenParams, borderLab: Lab | null): void {
    this.pending = { samples, params, borderLab };
    this.flush();
  }

  private flush(): void {
    if (this.busy || !this.pending) return;
    const req = { ...this.pending, id: this.nextId++ };
    this.pending = null;
    if (!this.worker) {
      this.onResult(quantize(req.samples, req.params, req.borderLab));
      return;
    }
    this.busy = true;
    this.worker.postMessage(req, [req.samples.buffer]);
  }

  private receive(res: GenResponse): void {
    this.busy = false;
    const pal = res.codes.map((c) => dmcByCode(c)!);
    this.onResult({ w: res.w, h: res.h, cells: res.cells, pal });
    this.flush();
  }

  dispose(): void {
    this.worker?.terminate();
  }
}
