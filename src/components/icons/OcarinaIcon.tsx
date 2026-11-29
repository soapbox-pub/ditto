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
      {/* Tipped up at the far end, as it sits when played. */}
      <g transform="rotate(-14 12 12) translate(0 .6)">
        <path d="M2.6 12.4 6.6 11.2C7.6 8.4 10.4 6.8 14 7c3.6.2 6.8 1.4 7.4 3 .6 1.7-2.4 4.6-6.4 6.2-3.6 1.4-7 1.2-8.2-.9L3.2 15.3c-1-.2-1.4-1-1.2-1.8.1-.5.3-.9.6-1.1Z" />
        <path d="M10 10.6h.01" />
        <path d="M13 9.9h.01" />
        <path d="M16 10.1h.01" />
        <path d="M18.6 10.9h.01" />
      </g>
    </svg>
  ),
);

OcarinaIcon.displayName = 'OcarinaIcon';
