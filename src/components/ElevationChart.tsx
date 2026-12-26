import { useId } from 'react';
import type { ElevationPoint } from '../types/atlas';

interface ElevationChartProps {
  profile: ElevationPoint[];
  accentColor?: string;
  height?: number;
}

export function ElevationChart({
  profile,
  accentColor = '#22d3ee',
  height = 84,
}: ElevationChartProps) {
  const gradId = useId().replace(/:/g, '');
  if (profile.length < 2) return null;

  const width = 320;
  const padL = 30;
  const padR = 8;
  const padT = 10;
  const padB = 20;

  const maxKm = Math.max(...profile.map((p) => p.km), 1);
  const elevs = profile.map((p) => p.elev_m);
  const minE = Math.floor((Math.min(...elevs) - 20) / 50) * 50;
  const maxE = Math.ceil((Math.max(...elevs) + 30) / 50) * 50;
  const spanE = Math.max(maxE - minE, 100);

  const x = (km: number) => padL + (km / maxKm) * (width - padL - padR);
  const y = (elev: number) => padT + (1 - (elev - minE) / spanE) * (height - padT - padB);

  const linePath = profile
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p.km).toFixed(1)} ${y(p.elev_m).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${x(profile[profile.length - 1].km).toFixed(1)} ${(height - padB).toFixed(1)} L ${x(profile[0].km).toFixed(1)} ${(height - padB).toFixed(1)} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full overflow-visible"
      role="img"
      aria-label="Elevation profile"
    >
      <defs>
        <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={accentColor} stopOpacity="0.34" />
          <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[minE, minE + spanE / 2, maxE].map((val) => {
        const yy = y(val);
        return (
          <g key={val}>
            <line
              x1={padL}
              x2={width - padR}
              y1={yy}
              y2={yy}
              stroke="rgba(148,163,184,0.18)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <text
              x={padL - 5}
              y={yy + 3}
              textAnchor="end"
              fill="#64748b"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {Math.round(val)}
            </text>
          </g>
        );
      })}

      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={accentColor} strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round" />

      {profile
        .filter((p) => p.label)
        .map((p) => (
          <circle
            key={`${p.label}-${p.km}`}
            cx={x(p.km)}
            cy={y(p.elev_m)}
            r="2.6"
            fill="#020617"
            stroke={accentColor}
            strokeWidth="1.6"
          />
        ))}

      <text x={padL} y={height - 5} fill="#64748b" fontSize="8" fontFamily="JetBrains Mono, monospace">
        0 km
      </text>
      <text x={width - padR} y={height - 5} textAnchor="end" fill="#64748b" fontSize="8" fontFamily="JetBrains Mono, monospace">
        {maxKm.toFixed(1)} km
      </text>
    </svg>
  );
}
