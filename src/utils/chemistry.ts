import type {
  ChemistryPair,
  Match,
  MatchEvent,
  MatchPlayer,
  Player,
} from '../types/domain';
import { getMatchResultForSide } from './analytics';

export function computeChemistryPairs(params: {
  players: Player[];
  matches: Match[];
  matchPlayers: MatchPlayer[];
  matchEvents: MatchEvent[];
  minMatchesRequired?: number;
  includeInactive?: boolean;
}): ChemistryPair[] {
  const {
    players,
    matches,
    matchPlayers,
    matchEvents,
    minMatchesRequired = 3,
    includeInactive = true,
  } = params;

  const eligiblePlayers = includeInactive
    ? players
    : players.filter((p) => p.status === 'active');

  const playerMap = new Map(eligiblePlayers.map((p) => [p.id, p]));
  const completedMatches = matches.filter((m) => m.status === 'completed');
  const completedMap = new Map(completedMatches.map((m) => [m.id, m]));

  // Map matchId -> side ('A'|'B') -> MatchPlayer[]
  const matchSideGroups = new Map<string, { A: MatchPlayer[]; B: MatchPlayer[] }>();
  // Map playerId -> Set of matchIds played & results
  const playerMatchResults = new Map<string, Map<string, 'W' | 'D' | 'L'>>();

  for (const mp of matchPlayers) {
    if (!mp.player_id || !playerMap.has(mp.player_id)) continue;
    if (!completedMap.has(mp.match_id)) continue;
    if (mp.side !== 'A' && mp.side !== 'B') continue;
    if (mp.attendance_status === 'absent') continue;

    const group = matchSideGroups.get(mp.match_id) ?? { A: [], B: [] };
    group[mp.side].push(mp);
    matchSideGroups.set(mp.match_id, group);

    const match = completedMap.get(mp.match_id)!;
    const resMap = playerMatchResults.get(mp.player_id) ?? new Map<string, 'W' | 'D' | 'L'>();
    resMap.set(mp.match_id, getMatchResultForSide(match, mp.side));
    playerMatchResults.set(mp.player_id, resMap);
  }

  // Track direct goal combos (scorer <-> assister) per sorted pair key
  const comboMap = new Map<string, number>();
  for (const evt of matchEvents) {
    if (!completedMap.has(evt.match_id)) continue;
    if (evt.event_type !== 'goal' && evt.event_type !== 'penalty_goal') continue;
    if (!evt.player_id || !evt.assist_player_id || evt.player_id === evt.assist_player_id) continue;
    if (!playerMap.has(evt.player_id) || !playerMap.has(evt.assist_player_id)) continue;
    const [a, b] = [evt.player_id, evt.assist_player_id].sort();
    const key = `${a}::${b}`;
    comboMap.set(key, (comboMap.get(key) ?? 0) + 1);
  }

  interface PairAccumulator {
    playerAId: string;
    playerBId: string;
    matchesTogether: number;
    winsTogether: number;
    drawsTogether: number;
    lossesTogether: number;
    goalsFor: number;
    goalsAgainst: number;
    matchIds: Set<string>;
  }

  const pairAcc = new Map<string, PairAccumulator>();

  for (const [matchId, sides] of matchSideGroups.entries()) {
    const match = completedMap.get(matchId)!;
    (['A', 'B'] as const).forEach((side) => {
      const roster = sides[side];
      const uniqueIds = Array.from(
        new Set(roster.map((mp) => mp.player_id).filter((id): id is string => Boolean(id))),
      );
      const result = getMatchResultForSide(match, side);
      const gf = side === 'A' ? match.team_a_score : match.team_b_score;
      const ga = side === 'A' ? match.team_b_score : match.team_a_score;

      for (let i = 0; i < uniqueIds.length; i += 1) {
        for (let j = i + 1; j < uniqueIds.length; j += 1) {
          const [idA, idB] = [uniqueIds[i], uniqueIds[j]].sort();
          const key = `${idA}::${idB}`;
          const acc = pairAcc.get(key) ?? {
            playerAId: idA,
            playerBId: idB,
            matchesTogether: 0,
            winsTogether: 0,
            drawsTogether: 0,
            lossesTogether: 0,
            goalsFor: 0,
            goalsAgainst: 0,
            matchIds: new Set<string>(),
          };

          if (!acc.matchIds.has(matchId)) {
            acc.matchIds.add(matchId);
            acc.matchesTogether += 1;
            if (result === 'W') acc.winsTogether += 1;
            else if (result === 'D') acc.drawsTogether += 1;
            else acc.lossesTogether += 1;
            acc.goalsFor += gf;
            acc.goalsAgainst += ga;
          }
          pairAcc.set(key, acc);
        }
      }
    });
  }

  const calcApartWinRate = (playerId: string, sharedMatchIds: Set<string>): number | null => {
    const resMap = playerMatchResults.get(playerId);
    if (!resMap) return null;
    let total = 0;
    let wins = 0;
    for (const [mId, res] of resMap.entries()) {
      if (!sharedMatchIds.has(mId)) {
        total += 1;
        if (res === 'W') wins += 1;
      }
    }
    if (total === 0) return null;
    return Math.round((wins / total) * 1000) / 10;
  };

  const pairs: ChemistryPair[] = [];
  for (const [key, acc] of pairAcc.entries()) {
    const pA = playerMap.get(acc.playerAId);
    const pB = playerMap.get(acc.playerBId);
    if (!pA || !pB) continue;

    const sufficientData = acc.matchesTogether >= minMatchesRequired;
    const winRateTogether =
      acc.matchesTogether > 0
        ? Math.round((acc.winsTogether / acc.matchesTogether) * 1000) / 10
        : null;

    pairs.push({
      playerAId: pA.id,
      playerAName: pA.name,
      playerAPosition: pA.preferred_position,
      playerBId: pB.id,
      playerBName: pB.name,
      playerBPosition: pB.preferred_position,
      matchesTogether: acc.matchesTogether,
      winsTogether: acc.winsTogether,
      drawsTogether: acc.drawsTogether,
      lossesTogether: acc.lossesTogether,
      winRateTogether,
      goalsForPerMatch:
        acc.matchesTogether > 0
          ? Math.round((acc.goalsFor / acc.matchesTogether) * 100) / 100
          : null,
      goalsAgainstPerMatch:
        acc.matchesTogether > 0
          ? Math.round((acc.goalsAgainst / acc.matchesTogether) * 100) / 100
          : null,
      goalDiffPerMatch:
        acc.matchesTogether > 0
          ? Math.round(((acc.goalsFor - acc.goalsAgainst) / acc.matchesTogether) * 100) / 100
          : null,
      directGoalCombos: comboMap.get(key) ?? 0,
      playerAWinRateApart: calcApartWinRate(pA.id, acc.matchIds),
      playerBWinRateApart: calcApartWinRate(pB.id, acc.matchIds),
      sufficientData,
      minRequiredMatches: minMatchesRequired,
    });
  }

  // Sort sufficient pairs first by winRateTogether then matchesTogether, then insufficient by matchesTogether
  pairs.sort((a, b) => {
    if (a.sufficientData !== b.sufficientData) {
      return a.sufficientData ? -1 : 1;
    }
    const wrDiff = (b.winRateTogether ?? -1) - (a.winRateTogether ?? -1);
    if (wrDiff !== 0) return wrDiff;
    const gdDiff = (b.goalDiffPerMatch ?? -99) - (a.goalDiffPerMatch ?? -99);
    if (gdDiff !== 0) return gdDiff;
    return b.matchesTogether - a.matchesTogether;
  });

  return pairs;
}
