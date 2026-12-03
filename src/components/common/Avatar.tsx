import React from 'react';
import type { Position, PlayerStatus } from '../../types/domain';

export const Avatar: React.FC<{
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  jerseyNumber?: number | null;
}> = ({ name, src, size = 'md', jerseyNumber }) => {
  const sizeClass =
    size === 'xs'
      ? 'h-7 w-7 text-[11px]'
      : size === 'sm'
        ? 'h-9 w-9 text-xs'
        : size === 'lg'
          ? 'h-14 w-14 text-base'
          : size === 'xl'
            ? 'h-20 w-20 text-xl'
            : 'h-11 w-11 text-sm';

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="relative inline-flex shrink-0">
      {src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          className={`${sizeClass} rounded-full object-cover ring-2 ring-slate-700/80 bg-navy-700`}
        />
      ) : (
        <div
          className={`${sizeClass} rounded-full bg-gradient-to-br from-emerald-500/25 via-navy-700 to-sky-500/20 border border-slate-700/80 flex items-center justify-center font-bold text-slate-100`}
        >
          {initials || '?'}
        </div>
      )}
      {jerseyNumber !== null && jerseyNumber !== undefined && (
        <span className="absolute -bottom-1 -right-1 rounded-md bg-navy-950 border border-slate-700 px-1 py-0.2 font-mono text-[10px] font-bold text-turf-400 tabular-nums leading-tight">
          #{jerseyNumber}
        </span>
      )}
    </div>
  );
};

export const PositionBadge: React.FC<{ position: Position | 'SUB'; size?: 'sm' | 'md' }> = ({
  position,
  size = 'sm',
}) => {
  const palette: Record<Position | 'SUB', string> = {
    GK: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    DEF: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    MID: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    FWD: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    SUB: 'bg-slate-700/50 text-slate-300 border-slate-600/60',
  };

  const pad = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center rounded-md border font-mono font-semibold tracking-wide ${pad} ${palette[position]}`}
    >
      {position}
    </span>
  );
};

export const StatusBadge: React.FC<{ status: PlayerStatus }> = ({ status }) => {
  const styles: Record<PlayerStatus, string> = {
    active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    inactive: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    left: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  };
  const label = status === 'left' ? 'Former' : status === 'active' ? 'Active' : 'Inactive';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${styles[status]}`}>
      {label}
    </span>
  );
};
