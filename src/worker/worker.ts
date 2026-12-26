import Module, { type ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { Setup, Solution } from '../core/types';
import { validate } from '../core/validate';
import { buildFile, buildModel, candidateSizes, sizeClears } from './engine';
import type { Request, Response } from './protocol';

const loading: Promise<ManifoldToplevel> = Module({ locateFile: () => wasmUrl }).then((wasm) => {
  wasm.setup();
  return wasm;
});
loading.catch(() => undefined); // reported with the first request

const send = (message: Response, transfer: Transferable[] = []): void =>
  self.postMessage(message, { transfer });

const pause = (): Promise<void> => new Promise((done) => setTimeout(done));
let latestSizes = 0;

function solve(setup: Setup): Solution {
  const r = validate(setup);
  if (!r.ok) throw new Error(r.problems[0].message);
  return r.solution;
}

async function handle(request: Request): Promise<void> {
  const wasm = await loading;
  const { id, setup } = request;
  if (request.type === 'sizes') {
    latestSizes = id;
    const sizes: number[] = [];
    for (const k of candidateSizes(setup)) {
      await pause(); // lets newer requests through between simulations
      if (latestSizes !== id) break; // outdated, the page ignores the answer
      if (sizeClears(wasm, setup, k)) sizes.push(k);
    }
    send({ type: 'sizes', id, sizes });
    return;
  }
  if (setup.linkSize !== 'auto' && !sizeClears(wasm, setup, setup.linkSize)) {
    send({ type: 'collides', id });
    return;
  }
  const solution = solve(setup);
  if (request.type === 'model') {
    const model = buildModel(wasm, setup, solution);
    send({ type: 'model', id, model }, [
      model.gear.positions.buffer, model.gear.indices.buffer,
      model.link.positions.buffer, model.link.indices.buffer,
    ]);
  } else {
    const file = buildFile(wasm, request.kind, setup, solution);
    send({ type: 'file', id, file }, [file.bytes.buffer]);
  }
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  handle(data).catch((e: unknown) =>
    send({ type: 'error', id: data.id, message: e instanceof Error ? e.message : String(e) }),
  );
};
