/** Original Pulse mark: a price dial with two peak wedge markers and a pulse. */

export function PulseMark({ size = 16, className, title }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="none"
      role={title === undefined ? undefined : 'img'}
      aria-hidden={title === undefined ? 'true' : undefined}
      aria-label={title}
    >
      <circle cx="12" cy="12" r="8.1" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6.9 8.4a8.1 8.1 0 0 1 10.2 0" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" opacity=".45" />
      <path d="M4 13.2h3.4l1.5-3.8 2.5 7.1 2-5 1.2 1.7H20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
