// The thread that root.ts signs on.

import { makeAsRoot, type RootWork } from './root';

addEventListener('message', ({ data }: MessageEvent<RootWork>) => {
  postMessage(makeAsRoot(data));
});
