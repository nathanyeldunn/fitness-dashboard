/** LF monogram (mockup #3). */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="currentColor" d="M10 8h9l-6 24h12l-2 8H2z" />
      <path fill="var(--accent)" d="M23 8h24l-2 8H30l-1.5 6H41l-2 7H27l-3 11h-9z" />
    </svg>
  );
}
