/// <reference lib="webworker" />
import { quantize } from './generate';
import type { GenRequest, GenResponse } from './generate-client';

addEventListener('message', ({ data }: MessageEvent<GenRequest>) => {
  const p = quantize(data.samples, data.params, data.borderLab);
  const res: GenResponse = { id: data.id, w: p.w, h: p.h, cells: p.cells, codes: p.pal.map((d) => d.code) };
  postMessage(res, [p.cells.buffer]);
});
