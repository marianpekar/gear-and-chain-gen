import type { FileKind } from '../core/files';
import type { Setup } from '../core/types';
import type { Model, OutputFile } from './engine';

export type Request =
  | { type: 'model'; id: number; setup: Setup }
  | { type: 'sizes'; id: number; setup: Setup }
  | { type: 'file'; id: number; setup: Setup; kind: FileKind };

export type Response =
  | { type: 'model'; id: number; model: Model }
  /** the chosen link size fails the clearance simulation */
  | { type: 'collides'; id: number }
  | { type: 'sizes'; id: number; sizes: number[] }
  | { type: 'file'; id: number; file: OutputFile }
  | { type: 'error'; id: number; message: string };
