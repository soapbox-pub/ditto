// One of the threads that work.ts shares proof of work out to.

import { mine } from '@ankh-protocol/ankh/work';

import type { WorkShare } from './work';

addEventListener('message', ({ data: { alg, id, bits, share } }: MessageEvent<WorkShare>) => {
  postMessage(mine(alg, id, bits, { share }).proof);
});
