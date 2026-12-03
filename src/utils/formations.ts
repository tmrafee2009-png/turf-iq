import type { Position } from '../types/domain';

export interface FormationSlot {
  slotIndex: number;
  role: Position;
  label: string;
  x: number; // 0..100 (left to right)
  y: number; // 0..100 (top attacking goal = 0, own goal = 100)
}

export interface FormationPreset {
  id: string;
  name: string;
  teamSize: number;
  includeGk: boolean;
  lines: number[]; // Outfield lines from DEF to FWD (or total lines if includeGk=false)
}

const PRESET_MAP: Record<number, Array<{ id: string; name: string; lines: number[]; includeGk?: boolean }>> = {
  1: [{ id: '1-gk', name: '1 Keeper / Solo', lines: [], includeGk: true }],
  2: [
    { id: '1-1', name: '1-1 (GK + Outfield)', lines: [1], includeGk: true },
    { id: '0-2', name: '2 Outfield (No GK)', lines: [1, 1], includeGk: false },
  ],
  3: [
    { id: '1-1-1', name: '1-1 (GK + DEF + FWD)', lines: [1, 1], includeGk: true },
    { id: '1-2', name: '2 Outfield Diamond', lines: [2], includeGk: true },
    { id: '3-outfield', name: '1-1-1 (No GK)', lines: [1, 1, 1], includeGk: false },
  ],
  4: [
    { id: '1-1-1-gk', name: '1-1-1 (GK + 3)', lines: [1, 1, 1], includeGk: true },
    { id: '2-1-gk', name: '2-1 (GK + 2 DEF + 1 FWD)', lines: [2, 1], includeGk: true },
    { id: '1-2-1-nogk', name: '1-2-1 (No GK)', lines: [1, 2, 1], includeGk: false },
  ],
  5: [
    { id: '1-2-1', name: '1-2-1 Diamond', lines: [1, 2, 1], includeGk: true },
    { id: '2-1-1', name: '2-1-1 Balanced', lines: [2, 1, 1], includeGk: true },
    { id: '2-2', name: '2-2 Box', lines: [2, 2], includeGk: true },
    { id: '1-1-2', name: '1-1-2 Attack', lines: [1, 1, 2], includeGk: true },
  ],
  6: [
    { id: '2-2-1', name: '2-2-1 Balanced', lines: [2, 2, 1], includeGk: true },
    { id: '2-1-2', name: '2-1-2 Wing Attack', lines: [2, 1, 2], includeGk: true },
    { id: '1-3-1', name: '1-3-1 Midfield Control', lines: [1, 3, 1], includeGk: true },
    { id: '3-1-1', name: '3-1-1 Counter', lines: [3, 1, 1], includeGk: true },
  ],
  7: [
    { id: '2-3-1', name: '2-3-1 Classic 7s', lines: [2, 3, 1], includeGk: true },
    { id: '3-2-1', name: '3-2-1 Solid Base', lines: [3, 2, 1], includeGk: true },
    { id: '2-2-2', name: '2-2-2 Twin Strikers', lines: [2, 2, 2], includeGk: true },
    { id: '3-1-2', name: '3-1-2 Direct', lines: [3, 1, 2], includeGk: true },
  ],
  8: [
    { id: '3-3-1', name: '3-3-1 Balanced', lines: [3, 3, 1], includeGk: true },
    { id: '2-3-2', name: '2-3-2 Attacking', lines: [2, 3, 2], includeGk: true },
    { id: '3-2-2', name: '3-2-2 Wingers', lines: [3, 2, 2], includeGk: true },
  ],
  9: [
    { id: '3-3-2', name: '3-3-2 Classic 9s', lines: [3, 3, 2], includeGk: true },
    { id: '3-4-1', name: '3-4-1 Diamond Mid', lines: [3, 4, 1], includeGk: true },
    { id: '2-4-2', name: '2-4-2 High Press', lines: [2, 4, 2], includeGk: true },
  ],
  10: [
    { id: '4-3-2', name: '4-3-2 Compact', lines: [4, 3, 2], includeGk: true },
    { id: '3-4-2', name: '3-4-2 Possession', lines: [3, 4, 2], includeGk: true },
    { id: '4-4-1', name: '4-4-1 Deep Block', lines: [4, 4, 1], includeGk: true },
  ],
  11: [
    { id: '4-3-3', name: '4-3-3 Modern', lines: [4, 3, 3], includeGk: true },
    { id: '4-4-2', name: '4-4-2 Classic', lines: [4, 4, 2], includeGk: true },
    { id: '3-5-2', name: '3-5-2 Wingbacks', lines: [3, 5, 2], includeGk: true },
    { id: '4-2-3-1', name: '4-2-3-1 Double Pivot', lines: [4, 2, 3, 1], includeGk: true },
  ],
};

function generateFallbackLines(outfieldCount: number): number[] {
  if (outfieldCount <= 0) return [];
  if (outfieldCount === 1) return [1];
  if (outfieldCount === 2) return [1, 1];
  if (outfieldCount === 3) return [1, 1, 1];
  const def = Math.max(1, Math.round(outfieldCount * 0.35));
  const fwd = Math.max(1, Math.round(outfieldCount * 0.25));
  const mid = Math.max(1, outfieldCount - def - fwd);
  const adjustedDef = def + (outfieldCount - (def + mid + fwd));
  return [adjustedDef, mid, fwd];
}

export function getFormationsForSize(teamSize: number): FormationPreset[] {
  const safeSize = Math.max(1, Math.min(22, Math.floor(teamSize)));
  const configured = PRESET_MAP[safeSize];
  if (configured) {
    return configured.map((item) => ({
      id: item.id,
      name: item.name,
      teamSize: safeSize,
      includeGk: item.includeGk ?? true,
      lines: item.lines,
    }));
  }

  const outfield = Math.max(0, safeSize - 1);
  const lines = generateFallbackLines(outfield);
  const label = lines.length > 0 ? lines.join('-') : 'GK';
  return [
    {
      id: label.toLowerCase(),
      name: `${label} Auto (${safeSize}p)`,
      teamSize: safeSize,
      includeGk: true,
      lines,
    },
  ];
}

export function getDefaultFormationId(teamSize: number): string {
  return getFormationsForSize(teamSize)[0].id;
}

export function parseCustomFormation(
  spec: string,
  teamSize: number,
  includeGk = true,
): FormationPreset | null {
  const cleaned = spec.trim();
  if (!cleaned) return null;
  const parts = cleaned
    .split(/[-,\s]+/)
    .map((n) => Number.parseInt(n, 10))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (parts.length === 0) return null;
  const expectedOutfield = includeGk ? teamSize - 1 : teamSize;
  const sum = parts.reduce((acc, val) => acc + val, 0);
  if (sum !== expectedOutfield) return null;

  return {
    id: parts.join('-'),
    name: `${parts.join('-')} Custom`,
    teamSize,
    includeGk,
    lines: parts,
  };
}

function roleForLine(lineIdx: number, totalLines: number): Position {
  if (totalLines === 1) return 'MID';
  if (totalLines === 2) return lineIdx === 0 ? 'DEF' : 'FWD';
  if (lineIdx === 0) return 'DEF';
  if (lineIdx === totalLines - 1) return 'FWD';
  return 'MID';
}

function getHorizontalPositions(count: number): number[] {
  if (count <= 1) return [50];
  if (count === 2) return [32, 68];
  if (count === 3) return [20, 50, 80];
  if (count === 4) return [15, 38, 62, 85];
  if (count === 5) return [12, 31, 50, 69, 88];
  const step = 76 / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(12 + i * step));
}

export function buildFormationSlots(teamSize: number, formationIdOrSpec?: string): FormationSlot[] {
  const presets = getFormationsForSize(teamSize);
  let chosen = presets.find((p) => p.id === formationIdOrSpec);

  if (!chosen && formationIdOrSpec) {
    chosen =
      parseCustomFormation(formationIdOrSpec, teamSize, true) ??
      parseCustomFormation(formationIdOrSpec, teamSize, false) ??
      undefined;
  }

  if (!chosen) {
    chosen = presets[0];
  }

  const slots: FormationSlot[] = [];
  let idx = 0;

  if (chosen.includeGk) {
    slots.push({
      slotIndex: idx++,
      role: 'GK',
      label: 'GK',
      x: 50,
      y: 88,
    });
  }

  const totalLines = chosen.lines.length;
  // Distribute outfield lines between y=68 (DEF) and y=18 (FWD)
  chosen.lines.forEach((countInLine, lineIdx) => {
    const role = roleForLine(lineIdx, totalLines);
    const y =
      totalLines === 1
        ? 45
        : Math.round(68 - (lineIdx / (totalLines - 1)) * 50);
    const xs = getHorizontalPositions(countInLine);

    xs.forEach((x, posIdx) => {
      let label: string = role;
      if (countInLine >= 2) {
        if (posIdx === 0) label = `L${role === 'GK' ? 'GK' : role.slice(0, 1)}`;
        else if (posIdx === countInLine - 1) label = `R${role.slice(0, 1)}`;
        else label = `C${role.slice(0, 1)}`;
      }
      if (role === 'DEF' && countInLine === 2) label = posIdx === 0 ? 'LCB' : 'RCB';
      if (role === 'DEF' && countInLine === 3) label = ['LB', 'CB', 'RB'][posIdx];
      if (role === 'DEF' && countInLine === 4) label = ['LB', 'LCB', 'RCB', 'RB'][posIdx];
      if (role === 'MID' && countInLine === 2) label = posIdx === 0 ? 'LCM' : 'RCM';
      if (role === 'MID' && countInLine === 3) label = ['LM', 'CM', 'RM'][posIdx];
      if (role === 'MID' && countInLine === 4) label = ['LM', 'LCM', 'RCM', 'RM'][posIdx];
      if (role === 'FWD' && countInLine === 1) label = 'ST';
      if (role === 'FWD' && countInLine === 2) label = posIdx === 0 ? 'LST' : 'RST';
      if (role === 'FWD' && countInLine === 3) label = ['LW', 'ST', 'RW'][posIdx];

      slots.push({
        slotIndex: idx++,
        role,
        label,
        x,
        y,
      });
    });
  });

  // Safety guard: guarantee exact count matches teamSize
  while (slots.length < teamSize) {
    slots.push({
      slotIndex: slots.length,
      role: 'MID',
      label: 'UTIL',
      x: 50,
      y: 50,
    });
  }

  return slots.slice(0, teamSize);
}
