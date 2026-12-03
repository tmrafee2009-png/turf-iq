import type { ComputedPlayerStats, Player, Position } from '../types/domain';
import { buildFormationSlots, type FormationSlot } from './formations';

export interface GeneratedAssignment {
  player: Player;
  side: 'A' | 'B' | 'unassigned';
  slot: FormationSlot | null;
  isStarter: boolean;
  effectiveRating: number;
}

export interface TeamGenerationResult {
  teamA: GeneratedAssignment[];
  teamB: GeneratedAssignment[];
  benchOrUnassigned: GeneratedAssignment[];
  teamAAvgRating: number;
  teamBAvgRating: number;
  ratingDiff: number;
  teamAPositions: Record<Position, number>;
  teamBPositions: Record<Position, number>;
}

export function getEffectivePlayerRating(
  player: Player,
  statsMap: Map<string, ComputedPlayerStats>,
): number {
  const computed = statsMap.get(player.id);
  if (computed && computed.averageRating !== null && computed.ratedAppearances > 0) {
    return computed.averageRating;
  }
  if (player.manual_rating !== null && Number.isFinite(player.manual_rating)) {
    return player.manual_rating;
  }
  return 6.5; // Neutral baseline when neither match ratings nor scouting rating exist
}

function assignPlayersToFormationSlots(
  players: Player[],
  side: 'A' | 'B',
  teamSize: number,
  formationId: string,
  statsMap: Map<string, ComputedPlayerStats>,
): { starters: GeneratedAssignment[]; extras: GeneratedAssignment[] } {
  const slots = buildFormationSlots(teamSize, formationId);
  const remaining = [...players];
  const starters: GeneratedAssignment[] = [];

  // Pass 1: exact preferred position matches
  const unmatchedSlots: FormationSlot[] = [];
  for (const slot of slots) {
    const exactIdx = remaining.findIndex((p) => p.preferred_position === slot.role);
    if (exactIdx !== -1) {
      const [picked] = remaining.splice(exactIdx, 1);
      starters.push({
        player: picked,
        side,
        slot,
        isStarter: true,
        effectiveRating: getEffectivePlayerRating(picked, statsMap),
      });
    } else {
      unmatchedSlots.push(slot);
    }
  }

  // Pass 2: secondary position matches
  const finalUnmatchedSlots: FormationSlot[] = [];
  for (const slot of unmatchedSlots) {
    const secIdx = remaining.findIndex((p) => p.secondary_positions.includes(slot.role));
    if (secIdx !== -1) {
      const [picked] = remaining.splice(secIdx, 1);
      starters.push({
        player: picked,
        side,
        slot,
        isStarter: true,
        effectiveRating: getEffectivePlayerRating(picked, statsMap),
      });
    } else {
      finalUnmatchedSlots.push(slot);
    }
  }

  // Pass 3: closest outfield/GK fallback
  for (const slot of finalUnmatchedSlots) {
    if (remaining.length === 0) break;
    const picked = remaining.shift()!;
    starters.push({
      player: picked,
      side,
      slot,
      isStarter: true,
      effectiveRating: getEffectivePlayerRating(picked, statsMap),
    });
  }

  starters.sort((a, b) => (a.slot?.slotIndex ?? 0) - (b.slot?.slotIndex ?? 0));

  const extras: GeneratedAssignment[] = remaining.map((p) => ({
    player: p,
    side,
    slot: null,
    isStarter: false,
    effectiveRating: getEffectivePlayerRating(p, statsMap),
  }));

  return { starters, extras };
}

function summarizePositions(items: GeneratedAssignment[]): Record<Position, number> {
  const counts: Record<Position, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const item of items) {
    counts[item.player.preferred_position] += 1;
  }
  return counts;
}

function avgRating(items: GeneratedAssignment[]): number {
  if (items.length === 0) return 0;
  const total = items.reduce((sum, item) => sum + item.effectiveRating, 0);
  return Math.round((total / items.length) * 100) / 100;
}

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateRandomTeams(
  selectedPlayers: Player[],
  teamASize: number,
  teamBSize: number,
  teamAFormation: string,
  teamBFormation: string,
  statsMap: Map<string, ComputedPlayerStats>,
  rng: () => number = Math.random,
): TeamGenerationResult {
  const shuffled = shuffleArray(selectedPlayers, rng);
  const sideAPlayers = shuffled.slice(0, teamASize);
  const sideBPlayers = shuffled.slice(teamASize, teamASize + teamBSize);
  const leftover = shuffled.slice(teamASize + teamBSize);

  const aRes = assignPlayersToFormationSlots(sideAPlayers, 'A', teamASize, teamAFormation, statsMap);
  const bRes = assignPlayersToFormationSlots(sideBPlayers, 'B', teamBSize, teamBFormation, statsMap);

  const teamA = [...aRes.starters, ...aRes.extras];
  const teamB = [...bRes.starters, ...bRes.extras];
  const teamAAvgRating = avgRating(teamA);
  const teamBAvgRating = avgRating(teamB);

  return {
    teamA,
    teamB,
    benchOrUnassigned: leftover.map((p) => ({
      player: p,
      side: 'unassigned',
      slot: null,
      isStarter: false,
      effectiveRating: getEffectivePlayerRating(p, statsMap),
    })),
    teamAAvgRating,
    teamBAvgRating,
    ratingDiff: Math.round(Math.abs(teamAAvgRating - teamBAvgRating) * 100) / 100,
    teamAPositions: summarizePositions(teamA),
    teamBPositions: summarizePositions(teamB),
  };
}

export function generateBalancedTeams(
  selectedPlayers: Player[],
  teamASize: number,
  teamBSize: number,
  teamAFormation: string,
  teamBFormation: string,
  statsMap: Map<string, ComputedPlayerStats>,
): TeamGenerationResult {
  const rated = selectedPlayers.map((player) => ({
    player,
    rating: getEffectivePlayerRating(player, statsMap),
  }));

  // Group by position so each side receives balanced positional spine (GK, DEF, MID, FWD)
  const positionOrder: Position[] = ['GK', 'DEF', 'MID', 'FWD'];
  const bucketed: Array<{ player: Player; rating: number }> = [];
  for (const pos of positionOrder) {
    const group = rated
      .filter((item) => item.player.preferred_position === pos)
      .sort((a, b) => b.rating - a.rating);
    bucketed.push(...group);
  }

  const totalNeeded = teamASize + teamBSize;
  const activePool = bucketed.slice(0, totalNeeded);
  const leftover = bucketed.slice(totalNeeded);

  const sideA: Array<{ player: Player; rating: number }> = [];
  const sideB: Array<{ player: Player; rating: number }> = [];

  const sumRating = (arr: Array<{ rating: number }>) => arr.reduce((s, i) => s + i.rating, 0);
  const countPos = (arr: Array<{ player: Player }>, pos: Position) =>
    arr.filter((i) => i.player.preferred_position === pos).length;

  // Allocate GKs first if any exist
  const gks = activePool.filter((i) => i.player.preferred_position === 'GK');
  const outfielders = activePool
    .filter((i) => i.player.preferred_position !== 'GK')
    .sort((a, b) => b.rating - a.rating);

  for (const gk of gks) {
    const canA = sideA.length < teamASize;
    const canB = sideB.length < teamBSize;
    if (!canA && !canB) break;
    if (canA && (!canB || countPos(sideA, 'GK') < countPos(sideB, 'GK') || (countPos(sideA, 'GK') === countPos(sideB, 'GK') && sumRating(sideA) <= sumRating(sideB)))) {
      sideA.push(gk);
    } else if (canB) {
      sideB.push(gk);
    }
  }

  // Greedy balanced draft factoring average rating & positional balance
  for (const item of outfielders) {
    const canA = sideA.length < teamASize;
    const canB = sideB.length < teamBSize;
    if (!canA && !canB) break;
    if (!canA) {
      sideB.push(item);
      continue;
    }
    if (!canB) {
      sideA.push(item);
      continue;
    }

    const avgA = sideA.length > 0 ? sumRating(sideA) / sideA.length : 0;
    const avgB = sideB.length > 0 ? sumRating(sideB) / sideB.length : 0;
    const pos = item.player.preferred_position;
    const posDiff = countPos(sideA, pos) - countPos(sideB, pos);
    const fillRatioA = sideA.length / teamASize;
    const fillRatioB = sideB.length / teamBSize;

    // Combined score: prefer lower average rating, fewer players of same pos, and lower fill ratio
    const scoreA = avgA + posDiff * 0.4 + fillRatioA * 0.6;
    const scoreB = avgB - posDiff * 0.4 + fillRatioB * 0.6;

    if (scoreA <= scoreB) {
      sideA.push(item);
    } else {
      sideB.push(item);
    }
  }

  // Local 1-swap refinement to minimize |avgA - avgB| while preserving positional fairness
  let improved = true;
  let iterations = 0;
  while (improved && iterations < 40) {
    improved = false;
    iterations += 1;
    const currentDiff = Math.abs(
      (sideA.length ? sumRating(sideA) / sideA.length : 0) -
        (sideB.length ? sumRating(sideB) / sideB.length : 0),
    );

    for (let i = 0; i < sideA.length; i += 1) {
      for (let j = 0; j < sideB.length; j += 1) {
        // Avoid swapping a GK away for a non-GK
        const isGkMismatch =
          (sideA[i].player.preferred_position === 'GK') !==
          (sideB[j].player.preferred_position === 'GK');
        if (isGkMismatch) continue;

        const newAvgA = (sumRating(sideA) - sideA[i].rating + sideB[j].rating) / sideA.length;
        const newAvgB = (sumRating(sideB) - sideB[j].rating + sideA[i].rating) / sideB.length;
        const newDiff = Math.abs(newAvgA - newAvgB);

        if (newDiff + 0.01 < currentDiff) {
          const temp = sideA[i];
          sideA[i] = sideB[j];
          sideB[j] = temp;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  const aRes = assignPlayersToFormationSlots(
    sideA.map((s) => s.player),
    'A',
    teamASize,
    teamAFormation,
    statsMap,
  );
  const bRes = assignPlayersToFormationSlots(
    sideB.map((s) => s.player),
    'B',
    teamBSize,
    teamBFormation,
    statsMap,
  );

  const teamA = [...aRes.starters, ...aRes.extras];
  const teamB = [...bRes.starters, ...bRes.extras];
  const teamAAvgRating = avgRating(teamA);
  const teamBAvgRating = avgRating(teamB);

  return {
    teamA,
    teamB,
    benchOrUnassigned: leftover.map((item) => ({
      player: item.player,
      side: 'unassigned',
      slot: null,
      isStarter: false,
      effectiveRating: item.rating,
    })),
    teamAAvgRating,
    teamBAvgRating,
    ratingDiff: Math.round(Math.abs(teamAAvgRating - teamBAvgRating) * 100) / 100,
    teamAPositions: summarizePositions(teamA),
    teamBPositions: summarizePositions(teamB),
  };
}
