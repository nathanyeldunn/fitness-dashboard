/** LI monogram, after mockup #3's. The I's bottom bar is as tall as the L's foot, so it covers it completely. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="currentColor" d="M10 8h9l-6 24h12l-2 8H2z" />
      <path fill="var(--accent)" d="M23 8h23l-2 8h-7l-4 16h7l-2 8H16l2-8h7l4-16h-8z" />
    </svg>
  );
}
