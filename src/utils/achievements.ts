import type { AchievementBadge, ComputedPlayerStats } from '../types/domain';

export function computePlayerAchievements(stats: ComputedPlayerStats): AchievementBadge[] {
  const maxGoalsInMatch = stats.history.reduce((max, h) => Math.max(max, h.goals), 0);
  const maxAssistsInMatch = stats.history.reduce((max, h) => Math.max(max, h.assists), 0);

  return [
    {
      id: 'first-cap',
      title: 'Turf Debut',
      description: 'Complete your first recorded match appearance.',
      tier: 'bronze',
      unlocked: stats.appearances >= 1,
      progressText: `${Math.min(stats.appearances, 1)} / 1 match`,
    },
    {
      id: 'turf-regular',
      title: 'Turf Regular',
      description: 'Log 10 recorded match appearances.',
      tier: 'silver',
      unlocked: stats.appearances >= 10,
      progressText: `${Math.min(stats.appearances, 10)} / 10 matches`,
    },
    {
      id: 'club-veteran',
      title: 'Club Veteran',
      description: 'Reach 25 recorded match appearances.',
      tier: 'gold',
      unlocked: stats.appearances >= 25,
      progressText: `${Math.min(stats.appearances, 25)} / 25 matches`,
    },
    {
      id: 'clinical-finisher',
      title: 'Clinical Finisher',
      description: 'Score 5 or more career goals.',
      tier: 'silver',
      unlocked: stats.goals >= 5,
      progressText: `${Math.min(stats.goals, 5)} / 5 goals`,
    },
    {
      id: 'hat-trick-hero',
      title: 'Hat-Trick Hero',
      description: 'Score 3 or more goals in a single match.',
      tier: 'gold',
      unlocked: maxGoalsInMatch >= 3,
      progressText: maxGoalsInMatch >= 3 ? `Best: ${maxGoalsInMatch} in 1 match` : `Best: ${maxGoalsInMatch} / 3`,
    },
    {
      id: 'playmaker',
      title: 'Chief Playmaker',
      description: 'Provide 5 or more career assists.',
      tier: 'silver',
      unlocked: stats.assists >= 5,
      progressText: `${Math.min(stats.assists, 5)} / 5 assists`,
    },
    {
      id: 'assist-king',
      title: 'Provider Supreme',
      description: 'Record 2+ assists in a single match.',
      tier: 'bronze',
      unlocked: maxAssistsInMatch >= 2,
      progressText: maxAssistsInMatch >= 2 ? `Best: ${maxAssistsInMatch} in 1 match` : `Best: ${maxAssistsInMatch} / 2`,
    },
    {
      id: 'clean-sheet-wall',
      title: 'Clean Sheet Wall',
      description: 'Keep 3 clean sheets (conceding 0 goals).',
      tier: 'emerald',
      unlocked: stats.cleanSheets >= 3,
      progressText: `${Math.min(stats.cleanSheets, 3)} / 3 clean sheets`,
    },
    {
      id: 'motm-winner',
      title: 'Man of the Match',
      description: 'Win at least 1 Man of the Match vote.',
      tier: 'gold',
      unlocked: stats.motmAwards >= 1,
      progressText: `${stats.motmAwards} award${stats.motmAwards === 1 ? '' : 's'}`,
    },
  ];
}
