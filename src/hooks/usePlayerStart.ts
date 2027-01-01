import { useCallback, useEffect, useRef, type RefObject } from 'react';

/** A video or sound that isn't fetched until someone wants to play it. */
export interface DeferredMedia {
  /** Fetches it. The player starts by itself once it's there. */
  load: () => void;
  isLoading: boolean;
  /** How long it is, in seconds. */
  duration: number;
}

interface UsePlayerStartOptions {
  mediaRef: RefObject<HTMLMediaElement | null>;
  containerRef: RefObject<HTMLElement | null>;
  /** Where it's played from. Empty while there's nothing to play. */
  src: string;
  deferred?: DeferredMedia;
}

/** What plays a video or sound for the first time, which has to wait for the file if it's {@link DeferredMedia}. */
export function usePlayerStart({ mediaRef, containerRef, src, deferred }: UsePlayerStartOptions): () => void {
  const startsOnceLoaded = useRef(false);
  const load = deferred?.load;

  useEffect(() => {
    if (!src || !startsOnceLoaded.current) return;
    startsOnceLoaded.current = false;
    // Whoever has scrolled on meanwhile doesn't want to hear it anymore.
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || box.bottom < 0 || box.top > window.innerHeight) return;
    // If the tap was too long ago for the browser to play it, the button is still there.
    void mediaRef.current?.play()?.catch(() => {});
  }, [mediaRef, containerRef, src]);

  return useCallback(() => {
    if (src || !load) {
      void mediaRef.current?.play()?.catch(() => {});
      return;
    }
    startsOnceLoaded.current = true;
    load();
  }, [mediaRef, src, load]);
}
