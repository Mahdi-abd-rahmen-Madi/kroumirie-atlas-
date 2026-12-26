import { useId, useMemo, useState, type MouseEvent } from 'react';
import { haversineKm } from '../lib/geo';
import type { ElevationPoint, ScrubPoint } from '../types/atlas';

interface ElevationChartProps {
  profile: ElevationPoint[];
  coords?: [number, number][];
  accentColor?: string;
  height?: number;
  onHoverPoint?: (pt: ScrubPoint | null) => void;
}

function interpolateLineCoord(
  coords: [number, number][],
  cumKm: number[],
  targetKm: number,
): [number, number] {
  if (coords.length === 0) return [0, 0];
  if (coords.length === 1 || targetKm <= 0) return coords[0];
  const total = cumKm[cumKm.length - 1] || 1;
  if (targetKm >= total) return coords[coords.length - 1];
  let idx = 0;
  while (idx < cumKm.length - 2 && cumKm[idx + 1] < targetKm) idx++;
  const segLen = Math.max(0.0001, cumKm[idx + 1] - cumKm[idx]);
  const t = Math.max(0, Math.min(1, (targetKm - cumKm[idx]) / segLen));
  const a = coords[idx];
  const b = coords[idx + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function ElevationChart({
  profile,
  coords,
  accentColor = '#22d3ee',
  height = 84,
  onHoverPoint,
}: ElevationChartProps) {
  const gradId = useId().replace(/:/g, '');
  const [hover, setHover] = useState<{ xPx: number; yPx: number; km: number; elevM: number; slopePct: number } | null>(null);

  const cumKm = useMemo(() => {
    if (!coords || coords.length < 2) return [];
    const arr = [0];
    for (let i = 1; i < coords.length; i++) {
      arr.push(arr[i - 1] + haversineKm(coords[i - 1], coords[i]));
    }
    return arr;
  }, [coords]);

  if (profile.length < 2) return null;

  const width = 320;
  const padL = 30;
  const padR = 8;
  const padT = 12;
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

  const handleMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padL, Math.min(width - padR, svgX));
    const ratio = (clampedX - padL) / (width - padL - padR);
    const targetKm = ratio * maxKm;

    // Interpolate elevation & slope %
    let i = 1;
    while (i < profile.length - 1 && profile[i].km < targetKm) i++;
    const a = profile[i - 1];
    const b = profile[i];
    const segKm = Math.max(0.05, b.km - a.km);
    const t = Math.max(0, Math.min(1, (targetKm - a.km) / segKm));
    const elevM = Math.round(a.elev_m + (b.elev_m - a.elev_m) * t);
    const slopePct = Math.round(((b.elev_m - a.elev_m) / (segKm * 1000)) * 1000) / 10;

    setHover({
      xPx: clampedX,
      yPx: y(elevM),
      km: Math.round(targetKm * 10) / 10,
      elevM,
      slopePct,
    });

    if (onHoverPoint && coords && coords.length >= 2 && cumKm.length >= 2) {
      const scaledKm = ratio * cumKm[cumKm.length - 1];
      const coord = interpolateLineCoord(coords, cumKm, scaledKm);
      onHoverPoint({ coord, km: Math.round(targetKm * 10) / 10, elevM, slopePct });
    }
  };

  const handleLeave = () => {
    setHover(null);
    onHoverPoint?.(null);
  };

  const badgeX = hover ? (hover.xPx > width - 102 ? hover.xPx - 94 : hover.xPx + 6) : 0;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={`h-auto w-full overflow-visible ${onHoverPoint ? 'cursor-crosshair' : ''}`}
      role="img"
      aria-label="Interactive elevation profile"
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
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

      {hover && (
        <g pointerEvents="none">
          <line
            x1={hover.xPx}
            x2={hover.xPx}
            y1={padT}
            y2={height - padB}
            stroke="#fbbf24"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
          <circle cx={hover.xPx} cy={hover.yPx} r="3.8" fill="#ffffff" stroke="#f59e0b" strokeWidth="2" />
          <rect
            x={badgeX}
            y={2}
            width="88"
            height="17"
            rx="4"
            fill="rgba(2,6,23,0.92)"
            stroke="rgba(251,191,36,0.65)"
            strokeWidth="0.9"
          />
          <text
            x={badgeX + 44}
            y={13.5}
            textAnchor="middle"
            fill="#fef3c7"
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            {`${hover.km}k · ${hover.elevM}m (${hover.slopePct > 0 ? '+' : ''}${hover.slopePct}%)`}
          </text>
        </g>
      )}

      <text x={padL} y={height - 5} fill="#64748b" fontSize="8" fontFamily="JetBrains Mono, monospace">
        0 km
      </text>
      <text x={width - padR} y={height - 5} textAnchor="end" fill="#64748b" fontSize="8" fontFamily="JetBrains Mono, monospace">
        {maxKm.toFixed(1)} km
      </text>
    </svg>
  );
}
