import type {
  ComputedPlayerStats,
  Match,
  MatchAppearanceLog,
  MatchEvent,
  MatchPlayer,
  MotmVote,
  Player,
  Position,
  PositionStatsBreakdown,
  ScoringRules,
} from '../types/domain';

export interface TeamOverviewStats {
  totalPlayers: number;
  activePlayers: number;
  inactivePlayers: number;
  leftPlayers: number;
  matchesPlayed: number;
  upcomingMatches: number;
  liveMatches: number;
  /** Only applies to vs_opponent matches or overall Team A/club perspective */
  clubWins: number;
  clubDraws: number;
  clubLosses: number;
  internalMatches: number;
  totalGoalsRecorded: number;
  avgGoalsPerMatch: number | null;
  topScorer: ComputedPlayerStats | null;
  topAssister: ComputedPlayerStats | null;
  highestRated: ComputedPlayerStats | null;
}

export function getMatchResultForSide(
  match: Match,
  side: 'A' | 'B',
): 'W' | 'D' | 'L' {
  const teamScore = side === 'A' ? match.team_a_score : match.team_b_score;
  const oppScore = side === 'A' ? match.team_b_score : match.team_a_score;
  if (teamScore > oppScore) return 'W';
  if (teamScore < oppScore) return 'L';
  return 'D';
}

export function getMotmWinnerForMatch(
  matchId: string,
  votes: MotmVote[],
): { playerId: string | null; playerName: string; voteCount: number } | null {
  const matchVotes = votes.filter((v) => v.match_id === matchId);
  if (matchVotes.length === 0) return null;

  const tally = new Map<string, { playerId: string | null; playerName: string; count: number }>();
  for (const vote of matchVotes) {
    const key = vote.nominee_player_id ?? `name:${vote.nominee_name_snapshot}`;
    const existing = tally.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      tally.set(key, {
        playerId: vote.nominee_player_id,
        playerName: vote.nominee_name_snapshot,
        count: 1,
      });
    }
  }

  let winner: { playerId: string | null; playerName: string; count: number } | null = null;
  for (const entry of tally.values()) {
    if (!winner || entry.count > winner.count) {
      winner = entry;
    }
  }

  return winner ? { playerId: winner.playerId, playerName: winner.playerName, voteCount: winner.count } : null;
}

export function computeAllPlayerStats(params: {
  players: Player[];
  matches: Match[];
  matchPlayers: MatchPlayer[];
  matchEvents: MatchEvent[];
  motmVotes: MotmVote[];
  scoringRules: ScoringRules;
  monthKey?: string; // Optional YYYY-MM filter
}): ComputedPlayerStats[] {
  const { players, matches, matchPlayers, matchEvents, motmVotes, scoringRules, monthKey } = params;

  const completedMatches = matches
    .filter((m) => m.status === 'completed')
    .filter((m) => (!monthKey ? true : m.match_date.startsWith(monthKey)))
    .sort((a, b) => a.match_date.localeCompare(b.match_date));

  const completedMatchMap = new Map(completedMatches.map((m) => [m.id, m]));

  // Precompute MOTM winner per completed match
  const motmWinners = new Map<string, string>();
  for (const m of completedMatches) {
    const winner = getMotmWinnerForMatch(m.id, motmVotes);
    if (winner?.playerId) {
      motmWinners.set(m.id, winner.playerId);
    }
  }

  // Group events by match for O(1) lookup
  const eventsByMatch = new Map<string, MatchEvent[]>();
  for (const evt of matchEvents) {
    if (!completedMatchMap.has(evt.match_id)) continue;
    const arr = eventsByMatch.get(evt.match_id) ?? [];
    arr.push(evt);
    eventsByMatch.set(evt.match_id, arr);
  }

  const results: ComputedPlayerStats[] = players.map((player) => {
    const playerAppearances = matchPlayers.filter(
      (mp) =>
        mp.player_id === player.id &&
        completedMatchMap.has(mp.match_id) &&
        mp.side !== 'unassigned' &&
        mp.attendance_status !== 'absent',
    );

    // Sort chronologically
    playerAppearances.sort((a, b) => {
      const ma = completedMatchMap.get(a.match_id)!;
      const mb = completedMatchMap.get(b.match_id)!;
      return ma.match_date.localeCompare(mb.match_date);
    });

    let starts = 0;
    let goals = 0;
    let assists = 0;
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let cleanSheets = 0;
    let yellowCards = 0;
    let redCards = 0;
    let saves = 0;
    let motmAwards = 0;
    let ratingSum = 0;
    let ratedAppearances = 0;

    const posBuckets = new Map<
      Position,
      { appearances: number; goals: number; assists: number; wins: number; ratingSum: number; ratedCount: number }
    >();

    const history: MatchAppearanceLog[] = [];

    for (const mp of playerAppearances) {
      const match = completedMatchMap.get(mp.match_id)!;
      const side = mp.side === 'B' ? 'B' : 'A';
      const result = getMatchResultForSide(match, side);
      const teamScore = side === 'A' ? match.team_a_score : match.team_b_score;
      const oppScore = side === 'A' ? match.team_b_score : match.team_a_score;

      if (mp.is_starter) starts += 1;
      if (result === 'W') wins += 1;
      else if (result === 'D') draws += 1;
      else losses += 1;

      const minsPlayed = mp.minutes_played ?? match.duration_minutes;
      if (oppScore === 0 && minsPlayed >= scoringRules.clean_sheet_min_minutes) {
        cleanSheets += 1;
      }

      if (mp.match_rating !== null && Number.isFinite(mp.match_rating)) {
        ratingSum += mp.match_rating;
        ratedAppearances += 1;
      }

      if (motmWinners.get(match.id) === player.id) {
        motmAwards += 1;
      }

      const evts = eventsByMatch.get(match.id) ?? [];
      let matchGoals = 0;
      let matchAssists = 0;
      let matchYellow = 0;
      let matchRed = 0;

      for (const evt of evts) {
        if ((evt.event_type === 'goal' || evt.event_type === 'penalty_goal') && evt.player_id === player.id) {
          goals += 1;
          matchGoals += 1;
        }
        if ((evt.event_type === 'goal' || evt.event_type === 'penalty_goal') && evt.assist_player_id === player.id) {
          assists += 1;
          matchAssists += 1;
        }
        if (evt.event_type === 'yellow_card' && evt.player_id === player.id) {
          yellowCards += 1;
          matchYellow += 1;
        }
        if (evt.event_type === 'red_card' && evt.player_id === player.id) {
          redCards += 1;
          matchRed += 1;
        }
        if (evt.event_type === 'save' && evt.player_id === player.id) {
          saves += 1;
        }
      }

      const posKey: Position = mp.role_slot === 'SUB' ? player.preferred_position : mp.role_slot;
      const bucket = posBuckets.get(posKey) ?? {
        appearances: 0,
        goals: 0,
        assists: 0,
        wins: 0,
        ratingSum: 0,
        ratedCount: 0,
      };
      bucket.appearances += 1;
      bucket.goals += matchGoals;
      bucket.assists += matchAssists;
      if (result === 'W') bucket.wins += 1;
      if (mp.match_rating !== null && Number.isFinite(mp.match_rating)) {
        bucket.ratingSum += mp.match_rating;
        bucket.ratedCount += 1;
      }
      posBuckets.set(posKey, bucket);

      history.push({
        matchId: match.id,
        matchDate: match.match_date,
        title: match.title,
        formatLabel: match.format_label,
        side,
        roleSlot: mp.role_slot,
        result,
        goals: matchGoals,
        assists: matchAssists,
        yellowCards: matchYellow,
        redCards: matchRed,
        rating: mp.match_rating,
        teamScore,
        opponentScore: oppScore,
      });
    }

    const appearances = playerAppearances.length;
    const winRate = appearances > 0 ? Math.round((wins / appearances) * 1000) / 10 : null;
    const averageRating =
      ratedAppearances > 0 ? Math.round((ratingSum / ratedAppearances) * 100) / 100 : null;
    const totalPoints =
      wins * scoringRules.win_points +
      draws * scoringRules.draw_points +
      losses * scoringRules.loss_points;
    const pointsPerGame = appearances > 0 ? Math.round((totalPoints / appearances) * 100) / 100 : null;

    const positionBreakdown: PositionStatsBreakdown[] = (['GK', 'DEF', 'MID', 'FWD'] as Position[])
      .map((position) => {
        const b = posBuckets.get(position);
        if (!b) return null;
        return {
          position,
          appearances: b.appearances,
          goals: b.goals,
          assists: b.assists,
          wins: b.wins,
          averageRating: b.ratedCount > 0 ? Math.round((b.ratingSum / b.ratedCount) * 100) / 100 : null,
        };
      })
      .filter((item): item is PositionStatsBreakdown => item !== null);

    return {
      playerId: player.id,
      name: player.name,
      status: player.status,
      preferredPosition: player.preferred_position,
      jerseyNumber: player.jersey_number,
      avatarUrl: player.avatar_url,
      appearances,
      starts,
      goals,
      assists,
      goalContributions: goals + assists,
      wins,
      draws,
      losses,
      winRate,
      cleanSheets,
      yellowCards,
      redCards,
      saves,
      motmAwards,
      averageRating,
      ratedAppearances,
      pointsPerGame,
      recentForm: history.slice(-5).map((h) => h.result),
      positionBreakdown,
      history,
    };
  });

  return results;
}

export function computeTeamOverview(
  players: Player[],
  matches: Match[],
  playerStats: ComputedPlayerStats[],
): TeamOverviewStats {
  const activePlayers = players.filter((p) => p.status === 'active').length;
  const inactivePlayers = players.filter((p) => p.status === 'inactive').length;
  const leftPlayers = players.filter((p) => p.status === 'left').length;

  const completed = matches.filter((m) => m.status === 'completed');
  const upcomingMatches = matches.filter((m) => m.status === 'scheduled').length;
  const liveMatches = matches.filter((m) => m.status === 'live' || m.status === 'paused').length;

  let clubWins = 0;
  let clubDraws = 0;
  let clubLosses = 0;
  let internalMatches = 0;
  let totalGoalsRecorded = 0;

  for (const m of completed) {
    totalGoalsRecorded += m.team_a_score + m.team_b_score;
    if (m.match_mode === 'vs_opponent') {
      if (m.team_a_score > m.team_b_score) clubWins += 1;
      else if (m.team_a_score < m.team_b_score) clubLosses += 1;
      else clubDraws += 1;
    } else {
      internalMatches += 1;
    }
  }

  const withGoals = [...playerStats].filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists);
  const withAssists = [...playerStats].filter((p) => p.assists > 0).sort((a, b) => b.assists - a.assists || b.goals - a.goals);
  const withRating = [...playerStats]
    .filter((p) => p.averageRating !== null && p.appearances > 0)
    .sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0) || b.appearances - a.appearances);

  return {
    totalPlayers: players.length,
    activePlayers,
    inactivePlayers,
    leftPlayers,
    matchesPlayed: completed.length,
    upcomingMatches,
    liveMatches,
    clubWins,
    clubDraws,
    clubLosses,
    internalMatches,
    totalGoalsRecorded,
    avgGoalsPerMatch:
      completed.length > 0 ? Math.round((totalGoalsRecorded / completed.length) * 100) / 100 : null,
    topScorer: withGoals[0] ?? null,
    topAssister: withAssists[0] ?? null,
    highestRated: withRating[0] ?? null,
  };
}
