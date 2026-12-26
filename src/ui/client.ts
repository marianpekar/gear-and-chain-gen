import type { FileKind } from '../core/files';
import type { Setup } from '../core/types';
import type { Model, OutputFile } from '../worker/engine';
import type { Request, Response } from '../worker/protocol';

export type ModelResult = { model: Model } | { collides: true };

/** Talks to the worker. Only the newest waiting model request runs. */
export class Client {
  private readonly worker = new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' });
  private id = 0;
  private readonly waiting = new Map<number, { done: (r: Response) => void; fail: (e: Error) => void }>();
  private busy = false;
  private next: (() => void) | null = null;
  private newest = 0;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const w = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.type === 'error') w?.fail(new Error(data.message));
      else w?.done(data);
    };
    this.worker.onerror = (e) => {
      const error = new Error(e.message || 'The geometry worker could not start.');
      for (const w of this.waiting.values()) w.fail(error);
      this.waiting.clear();
    };
  }

  /** Resolves to null when a newer request has replaced this one. */
  async model(setup: Setup): Promise<ModelResult | null> {
    const turn = ++this.newest;
    if (this.busy) {
      this.next?.(); // releases the request that was waiting; it sees it is outdated
      await new Promise<void>((go) => { this.next = go; });
      if (turn !== this.newest) return null;
    }
    this.busy = true;
    try {
      const r = await this.send({ type: 'model', id: ++this.id, setup });
      if (turn !== this.newest) return null;
      if (r.type === 'collides') return { collides: true };
      return r.type === 'model' ? { model: r.model } : null;
    } finally {
      this.busy = false;
      const go = this.next;
      this.next = null;
      go?.();
    }
  }

  /** Drops any model request that is still running or waiting. */
  cancelModel(): void {
    this.newest++;
  }

  async sizes(setup: Setup): Promise<number[]> {
    const r = await this.send({ type: 'sizes', id: ++this.id, setup });
    return r.type === 'sizes' ? r.sizes : [];
  }

  async file(setup: Setup, kind: FileKind): Promise<OutputFile> {
    const r = await this.send({ type: 'file', id: ++this.id, setup, kind });
    if (r.type !== 'file') throw new Error('This link size does not clear the gear.');
    return r.file;
  }

  private send(request: Request): Promise<Response> {
    return new Promise((done, fail) => {
      this.waiting.set(request.id, { done, fail });
      this.worker.postMessage(request);
    });
  }
}
