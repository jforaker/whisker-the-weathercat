import type { Sky } from './weather';

/** Small hand-drawn condition glyphs for the hourly strip. */
export function SkyIcon({ sky, isDay, size = 28 }: { sky: Sky; isDay: boolean; size?: number }) {
  const sun = (
    <g>
      <circle cx={12} cy={12} r={5} fill="var(--sun)" />
      <g stroke="var(--sun)" strokeWidth={2} strokeLinecap="round">
        <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5" />
      </g>
    </g>
  );
  const moon = <path d="M15.5 4.5a8 8 0 1 0 4 12.4a6.5 6.5 0 1 1 -4 -12.4z" fill="var(--moon)" />;
  const cloud = (y = 0, fill = 'var(--cloud)') => (
    <path
      transform={`translate(0 ${y})`}
      d="M7 18h10.5a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7.4 9.1 4.5 4.5 0 0 0 7 18z"
      fill={fill}
      stroke="var(--ink)"
      strokeWidth={1.2}
    />
  );
  const small = (
    <g transform="translate(-4 -5) scale(0.75)">{isDay ? sun : moon}</g>
  );

  let body;
  switch (sky) {
    case 'clear':
      body = isDay ? sun : moon;
      break;
    case 'partly':
      body = (
        <>
          {small}
          {cloud(2)}
        </>
      );
      break;
    case 'cloudy':
      body = cloud();
      break;
    case 'fog':
      body = (
        <g stroke="var(--ink)" strokeWidth={2} strokeLinecap="round" opacity={0.7}>
          <path d="M4 8h16M2 12h18M5 16h14M3 20h12" />
        </g>
      );
      break;
    case 'drizzle':
    case 'rain':
      body = (
        <>
          {cloud(-3)}
          <g stroke="var(--rain)" strokeWidth={2} strokeLinecap="round">
            <path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" />
            {sky === 'rain' && <path d="M10 21.5l-.5 1.5M14 21.5l-.5 1.5" />}
          </g>
        </>
      );
      break;
    case 'snow':
      body = (
        <>
          {cloud(-3)}
          <g fill="var(--rain)">
            <circle cx={8} cy={19} r={1.3} />
            <circle cx={12} cy={21} r={1.3} />
            <circle cx={16} cy={19} r={1.3} />
          </g>
        </>
      );
      break;
    case 'storm':
      body = (
        <>
          {cloud(-3, 'var(--cloud-dark)')}
          <path d="M12 15l-3 5h3l-2 4l5-6h-3l2-3z" fill="var(--sun)" />
        </>
      );
      break;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="sky-icon">
      {body}
    </svg>
  );
}
