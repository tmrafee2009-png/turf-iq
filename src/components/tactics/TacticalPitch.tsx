import React from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import type { Player, Position } from '../../types/domain';
import type { FormationSlot } from '../../utils/formations';

export interface PitchNodeAssignment {
  slot: FormationSlot;
  player: Player | null;
  effectiveRating: number | null;
}

const DraggableAssignedToken: React.FC<{
  side: 'A' | 'B';
  slot: FormationSlot;
  player: Player;
  effectiveRating: number | null;
  selectedPlayerId: string | null;
  onSelectPlayer: (playerId: string, side: 'A' | 'B', slotIndex: number) => void;
}> = ({ side, slot, player, effectiveRating, selectedPlayerId, onSelectPlayer }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `assigned::${side}::${slot.slotIndex}::${player.id}`,
    data: { playerId: player.id, fromSide: side, fromSlotIndex: slot.slotIndex },
  });

  const isSelected = selectedPlayerId === player.id;
  const surname = player.name.split(' ').slice(-1)[0] || player.name;
  const sideAccent =
    side === 'A'
      ? 'border-turf-400 bg-navy-900/95 text-white'
      : 'border-sky-400 bg-navy-900/95 text-white';

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{ transform: CSS.Translate.toString(transform) }}
      onClick={(e) => {
        e.stopPropagation();
        onSelectPlayer(player.id, side, slot.slotIndex);
      }}
      {...listeners}
      {...attributes}
      className={`group relative flex flex-col items-center touch-none select-none transition-transform ${
        isDragging ? 'z-30 scale-110 opacity-80' : 'z-10 hover:scale-105'
      }`}
    >
      <div
        className={`relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 font-mono text-xs font-extrabold shadow-lg ${sideAccent} ${
          isSelected ? 'ring-4 ring-amber-400/70 border-amber-300' : ''
        }`}
      >
        {player.jersey_number !== null ? player.jersey_number : slot.role.slice(0, 2)}
        {effectiveRating !== null && (
          <span className="absolute -top-1.5 -right-2 rounded bg-navy-950 border border-slate-700 px-1 text-[9px] font-bold text-amber-300 tabular-nums">
            {effectiveRating.toFixed(1)}
          </span>
        )}
      </div>
      <span className="mt-1 max-w-[74px] truncate rounded bg-navy-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100 border border-slate-800">
        {surname}
      </span>
      <span className="text-[9px] font-mono text-emerald-300/80">{slot.label}</span>
    </button>
  );
};

const PitchSlotDropTarget: React.FC<{
  side: 'A' | 'B';
  node: PitchNodeAssignment;
  selectedPlayerId: string | null;
  onSelectSlot: (side: 'A' | 'B', slotIndex: number, currentPlayerId: string | null) => void;
}> = ({ side, node, selectedPlayerId, onSelectSlot }) => {
  const { setNodeRef, isOver } = useDroppable({
    id: `slot::${side}::${node.slot.slotIndex}`,
    data: { toSide: side, toSlotIndex: node.slot.slotIndex },
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        left: `${node.slot.x}%`,
        top: `${node.slot.y}%`,
        transform: 'translate(-50%, -50%)',
      }}
      onClick={() => onSelectSlot(side, node.slot.slotIndex, node.player?.id ?? null)}
      className="absolute flex flex-col items-center justify-center"
    >
      {node.player ? (
        <div
          className={`rounded-full p-0.5 transition-all ${
            isOver ? 'ring-4 ring-turf-400/70 scale-110' : ''
          }`}
        >
          <DraggableAssignedToken
            side={side}
            slot={node.slot}
            player={node.player}
            effectiveRating={node.effectiveRating}
            selectedPlayerId={selectedPlayerId}
            onSelectPlayer={(pid, s, idx) => onSelectSlot(s, idx, pid)}
          />
        </div>
      ) : (
        <button
          type="button"
          className={`flex flex-col items-center justify-center transition-all ${
            isOver ? 'scale-110' : ''
          }`}
        >
          <div
            className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 border-dashed font-mono text-[10px] font-bold transition-colors ${
              isOver || selectedPlayerId
                ? 'border-turf-400 bg-turf-500/20 text-turf-200'
                : 'border-emerald-400/40 bg-pitch-800/70 text-emerald-200/70 hover:border-emerald-300'
            }`}
          >
            {node.slot.label}
          </div>
          <span className="mt-0.5 text-[9px] text-emerald-200/60">Empty</span>
        </button>
      )}
    </div>
  );
};

export const DraggablePoolChip: React.FC<{
  player: Player;
  effectiveRating: number;
  selected: boolean;
  onClick: () => void;
}> = ({ player, effectiveRating, selected, onClick }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `pool::${player.id}`,
    data: { playerId: player.id, fromSide: 'unassigned', fromSlotIndex: -1 },
  });

  const posColor: Record<Position, string> = {
    GK: 'text-amber-300',
    DEF: 'text-sky-300',
    MID: 'text-emerald-300',
    FWD: 'text-rose-300',
  };

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{ transform: CSS.Translate.toString(transform) }}
      onClick={onClick}
      {...listeners}
      {...attributes}
      className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-medium touch-none select-none transition-all ${
        isDragging
          ? 'opacity-70 scale-105 z-30 border-turf-400 bg-navy-700'
          : selected
            ? 'border-amber-400 bg-amber-500/15 text-white ring-2 ring-amber-400/40'
            : 'border-slate-700/80 bg-navy-900/90 text-slate-200 hover:border-slate-600'
      }`}
    >
      <span className={`font-mono text-[10px] font-bold ${posColor[player.preferred_position]}`}>
        {player.preferred_position}
      </span>
      <span className="truncate max-w-[120px] font-semibold">{player.name}</span>
      <span className="font-mono text-[10px] text-amber-300 tabular-nums">
        {effectiveRating.toFixed(1)}
      </span>
    </button>
  );
};

export const TacticalPitch: React.FC<{
  side: 'A' | 'B';
  teamName: string;
  formationLabel: string;
  nodes: PitchNodeAssignment[];
  selectedPlayerId: string | null;
  onSelectSlot: (side: 'A' | 'B', slotIndex: number, currentPlayerId: string | null) => void;
}> = ({ side, teamName, formationLabel, nodes, selectedPlayerId, onSelectSlot }) => {
  const badgeColor =
    side === 'A'
      ? 'bg-turf-500/20 text-turf-300 border-turf-500/40'
      : 'bg-sky-500/20 text-sky-300 border-sky-500/40';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${badgeColor}`}>
            Side {side}
          </span>
          <h3 className="truncate text-sm font-bold text-white">{teamName}</h3>
        </div>
        <span className="font-mono text-xs text-slate-400 shrink-0">
          {formationLabel} ({nodes.filter((n) => n.player).length}/{nodes.length})
        </span>
      </div>

      {/* SVG Football Pitch Canvas */}
      <div className="relative w-full aspect-[4/5] sm:aspect-[5/6] rounded-2xl border border-emerald-500/25 bg-gradient-to-b from-[#0a291d] via-[#0d3526] to-[#082218] overflow-hidden shadow-inner">
        <svg
          viewBox="0 0 100 120"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full pointer-events-none opacity-45"
        >
          {/* Outer pitch boundary */}
          <rect x="4" y="4" width="92" height="112" fill="none" stroke="#34d399" strokeWidth="0.6" />
          {/* Halfway line & center circle (top edge attacking) */}
          <line x1="4" y1="4" x2="96" y2="4" stroke="#34d399" strokeWidth="0.6" />
          <circle cx="50" cy="4" r="14" fill="none" stroke="#34d399" strokeWidth="0.5" />
          {/* Subtle turf mowing bands */}
          <rect x="4" y="22" width="92" height="18" fill="rgba(16,185,129,0.06)" />
          <rect x="4" y="58" width="92" height="18" fill="rgba(16,185,129,0.06)" />
          <rect x="4" y="94" width="92" height="18" fill="rgba(16,185,129,0.06)" />
          {/* Own penalty box (bottom) */}
          <rect x="22" y="94" width="56" height="22" fill="none" stroke="#34d399" strokeWidth="0.6" />
          <rect x="35" y="106" width="30" height="10" fill="none" stroke="#34d399" strokeWidth="0.5" />
          {/* Goal arc */}
          <path d="M 38 94 A 14 14 0 0 1 62 94" fill="none" stroke="#34d399" strokeWidth="0.5" />
        </svg>

        {nodes.map((node) => (
          <PitchSlotDropTarget
            key={`${side}-${node.slot.slotIndex}`}
            side={side}
            node={node}
            selectedPlayerId={selectedPlayerId}
            onSelectSlot={onSelectSlot}
          />
        ))}
      </div>
    </div>
  );
};
