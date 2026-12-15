/**
 * Orkestr logo.
 *
 * Inline SVG: crisp at any size, no extra request, and the colours come from
 * CSS variables so the mark can sit on the light surface, the dark surface or
 * a teal hero panel. The mark is a route arc through three stops with one
 * minimal truck — coordinated movement, not a generic truck glyph.
 *
 * Two colours only: the panel/brand colour and white. That keeps it readable
 * at 16px in a browser tab.
 */
export function LogoMark({ className = "h-9 w-9", title = "Orkestr" }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      role="img"
      aria-label={title}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="40" height="40" rx="10" fill="var(--logo-bg, #0B6358)" />
      {/* route: three stops, one smooth arc */}
      <path
        d="M8 31C8 24 13 21 19 21s12-2 12-8"
        stroke="var(--logo-fg, #ffffff)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="8" cy="31" r="2.5" fill="var(--logo-fg, #ffffff)" />
      <circle cx="19" cy="21" r="2.5" fill="var(--logo-fg, #ffffff)" />
      <circle cx="31" cy="13" r="2.5" fill="var(--logo-fg, #ffffff)" />
      {/* one minimal truck, side view */}
      <g fill="var(--logo-fg, #ffffff)">
        <rect x="19" y="26.5" width="9" height="5.6" rx="1.2" />
        <path d="M28 28h3l2.5 3v1.1H28z" />
        <circle cx="22" cy="33.4" r="1.7" />
        <circle cx="31.4" cy="33.4" r="1.7" />
      </g>
    </svg>
  );
}

export default function Logo({ compact = false, className = "" }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark className="h-9 w-9 shrink-0 drop-shadow-sm" />
      {!compact && (
        <div className="leading-none">
          <p className="font-display text-[17px] font-bold tracking-tight text-slate-900 dark:text-white">
            Orkestr
          </p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
            Fleet planning
          </p>
        </div>
      )}
    </div>
  );
}
