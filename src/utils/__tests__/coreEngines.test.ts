import { describe, expect, it } from 'vitest';
import { createDemoSampleDataset, createEmptyDataset, DEFAULT_SCORING_RULES } from '../../data/demoSample';
import {
  buildFormationSlots,
  getDefaultFormationId,
  getFormationsForSize,
  parseCustomFormation,
} from '../formations';
import { generateBalancedTeams, generateRandomTeams } from '../teamGenerator';
import { computeAllPlayerStats, computeTeamOverview } from '../analytics';
import { computeChemistryPairs } from '../chemistry';
import { buildDeterministicSnapshot, isAiConfigured, runAiCoachAnalysis } from '../../services/aiCoach';

describe('Dynamic Formations Engine', () => {
  it('generates exact slot count for 5v5, 6v6, 7v7, and custom large sizes', () => {
    for (const size of [1, 3, 5, 6, 7, 9, 11, 14]) {
      const defaultId = getDefaultFormationId(size);
      const slots = buildFormationSlots(size, defaultId);
      expect(slots).toHaveLength(size);
      expect(getFormationsForSize(size).length).toBeGreaterThan(0);
    }
  });

  it('validates custom formation lines against outfield player count', () => {
    const valid = parseCustomFormation('2-2-1', 6, true);
    expect(valid).not.toBeNull();
    expect(valid?.lines).toEqual([2, 2, 1]);

    const invalid = parseCustomFormation('3-3-3', 6, true);
    expect(invalid).toBeNull();
  });
});

describe('Dynamic Team Generator', () => {
  it('balances uneven 6v5 teams and preserves leftover bench players', () => {
    const sample = createDemoSampleDataset();
    const activePlayers = sample.players.filter((p) => p.status === 'active');
    const stats = computeAllPlayerStats({
      players: sample.players,
      matches: sample.matches,
      matchPlayers: sample.matchPlayers,
      matchEvents: sample.matchEvents,
      motmVotes: sample.motmVotes,
      scoringRules: DEFAULT_SCORING_RULES,
    });
    const statsMap = new Map(stats.map((s) => [s.playerId, s]));

    // 11 active players -> 6v5 uneven format (11 total -> 0 leftover)
    const uneven = generateBalancedTeams(activePlayers, 6, 5, '2-2-1', '2-1-1', statsMap);
    expect(uneven.teamA).toHaveLength(6);
    expect(uneven.teamB).toHaveLength(5);
    expect(uneven.benchOrUnassigned).toHaveLength(0);
    expect(uneven.ratingDiff).toBeLessThan(1.5);

    // 11 active players -> 5v5 format -> 1 player on bench
    const withBench = generateRandomTeams(activePlayers, 5, 5, '1-2-1', '1-2-1', statsMap, () => 0.42);
    expect(withBench.teamA).toHaveLength(5);
    expect(withBench.teamB).toHaveLength(5);
    expect(withBench.benchOrUnassigned).toHaveLength(1);
  });
});

describe('Real Analytics & Chemistry Engine', () => {
  it('never fabricates statistics when no matches exist', () => {
    const empty = createEmptyDataset();
    const stats = computeAllPlayerStats({
      players: empty.players,
      matches: empty.matches,
      matchPlayers: empty.matchPlayers,
      matchEvents: empty.matchEvents,
      motmVotes: empty.motmVotes,
      scoringRules: DEFAULT_SCORING_RULES,
    });
    const overview = computeTeamOverview(empty.players, empty.matches, stats);
    expect(overview.totalPlayers).toBe(0);
    expect(overview.matchesPlayed).toBe(0);
    expect(overview.avgGoalsPerMatch).toBeNull();
    expect(overview.topScorer).toBeNull();
  });

  it('computes accurate stats and respects clean sheet & chemistry sample thresholds', () => {
    const sample = createDemoSampleDataset();
    const stats = computeAllPlayerStats({
      players: sample.players,
      matches: sample.matches,
      matchPlayers: sample.matchPlayers,
      matchEvents: sample.matchEvents,
      motmVotes: sample.motmVotes,
      scoringRules: DEFAULT_SCORING_RULES,
    });

    const kazi = stats.find((s) => s.playerId === 'p-9');
    expect(kazi).toBeDefined();
    expect(kazi?.appearances).toBe(4);
    expect(kazi?.goals).toBe(8);
    expect(kazi?.wins).toBe(4);
    expect(kazi?.winRate).toBe(100);

    const pairs = computeChemistryPairs({
      players: sample.players,
      matches: sample.matches,
      matchPlayers: sample.matchPlayers,
      matchEvents: sample.matchEvents,
      minMatchesRequired: 3,
    });

    const aymanKazi = pairs.find(
      (p) =>
        (p.playerAId === 'p-6' && p.playerBId === 'p-9') ||
        (p.playerAId === 'p-9' && p.playerBId === 'p-6'),
    );
    expect(aymanKazi).toBeDefined();
    expect(aymanKazi?.matchesTogether).toBe(4);
    expect(aymanKazi?.sufficientData).toBe(true);
    expect(aymanKazi?.directGoalCombos).toBeGreaterThanOrEqual(5);

    const lowSamplePair = pairs.find((p) => p.matchesTogether < 3);
    expect(lowSamplePair?.sufficientData).toBe(false);
  });
});

describe('AI Coach Honesty & Fallback', () => {
  it('reports unconfigured state and refuses to pretend AI ran without credentials', async () => {
    const emptyConfig = {
      provider: 'openai' as const,
      apiKey: '',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      proxyUrl: '',
    };
    expect(isAiConfigured(emptyConfig)).toBe(false);

    const sample = createDemoSampleDataset();
    const stats = computeAllPlayerStats({
      players: sample.players,
      matches: sample.matches,
      matchPlayers: sample.matchPlayers,
      matchEvents: sample.matchEvents,
      motmVotes: sample.motmVotes,
      scoringRules: DEFAULT_SCORING_RULES,
    });
    const pairs = computeChemistryPairs({
      players: sample.players,
      matches: sample.matches,
      matchPlayers: sample.matchPlayers,
      matchEvents: sample.matchEvents,
    });

    const snapshot = buildDeterministicSnapshot({
      players: sample.players,
      matches: sample.matches,
      playerStats: stats,
      chemistryPairs: pairs,
    });
    expect(snapshot.activeSquadCount).toBe(11);
    expect(snapshot.recommendedFormat).toBe('5v5');

    await expect(
      runAiCoachAnalysis({
        promptType: 'tactical_review',
        teamName: sample.team.name,
        players: sample.players,
        matches: sample.matches,
        playerStats: stats,
        chemistryPairs: pairs,
        config: emptyConfig,
      }),
    ).rejects.toThrow(/not configured/i);
  });
});
