import { show } from './suggest';
import type { Setup, Solution } from './types';

export type FileKind = 'gear' | 'chain' | 'link';

export function baseName(kind: FileKind, s: Setup, { chain }: Solution): string {
  const gear = `${show(s.od)}mm_${s.teeth}t`;
  switch (kind) {
    case 'gear': return `gear_${gear}`;
    case 'chain': return `chain_${gear}_${show(chain.centers)}mm_${chain.links + s.spares}links`;
    case 'link': return `link_${gear}_${show(chain.centers)}mm`;
  }
}
