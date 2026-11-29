import React from 'react';

/**
 * A sweet-potato ocarina in one outline, mouthpiece flowing out of the
 * round end on the left, in the stroke style of lucide's icons. Used for
 * ocarina songs (kind 1853).
 */
export const OcarinaIcon = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  ({ className, ...props }, ref) => (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Tipped up at the far end, as it sits when played, and filling the
          same 2–22 live area as lucide's icons. */}
      <path d="M2.18 16.68L5.92 13.38C5.56 9.33 7.78 6.04 11.81 4.71C15.84 3.38 19.96 3.52 21.44 5.31C22.98 7.23 21.22 12.29 17.69 16.11C14.49 19.5 10.67 20.74 8.27 18.57L4.35 20.15C3.15 20.34 2.3 19.48 2.1 18.36C1.95 17.68 1.96 17.07 2.18 16.68Z" />
      <path d="M9.32 11.11h.01" />
      <path d="M12.23 8.88h.01" />
      <path d="M15.6 7.82h.01" />
      <path d="M18.86 7.7h.01" />
    </svg>
  ),
);

OcarinaIcon.displayName = 'OcarinaIcon';
