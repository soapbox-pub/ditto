import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface SignupFrameProps {
  /** How much of it is done, from 0 to 1. */
  progress: number;
  /** A long page that fills in while you look, whose header stays at the top instead of being centered. */
  isPage?: boolean;
  children: ReactNode;
}

/** The screen that signing up takes up, on either network. */
export function SignupFrame({ progress, isPage, children }: SignupFrameProps) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background safe-area-top">
      <div className="h-1 bg-muted">
        <div
          className="h-full bg-primary transition-all duration-500 ease-out"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
      <div className="flex-1 flex flex-col overflow-y-auto">
        <div className={cn("w-full mx-auto px-6 py-12", isPage ? "max-w-2xl" : "max-w-md my-auto")}>
          {children}
        </div>
      </div>
    </div>
  );
}
