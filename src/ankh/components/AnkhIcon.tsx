import type { SVGProps } from 'react';

/** An ankh, the mark of the Ankh protocol, drawn as lucide draws its icons. */
export function AnkhIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <ellipse cx="12" cy="6.5" rx="3.5" ry="4.5" />
      <path d="M5 11h14" />
      <path d="M12 11v11" />
    </svg>
  );
}
