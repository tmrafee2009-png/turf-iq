import type { ComputedPlayerStats, Match, TurfDataset } from '../types/domain';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFullBackupJson(dataset: TurfDataset) {
  const payload = {
    exportedAt: new Date().toISOString(),
    schemaVersion: 1,
    app: 'TURF IQ',
    data: dataset,
  };
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    `turf-iq-backup-${dateStamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json',
  );
}

export function exportPlayerStatsCsv(stats: ComputedPlayerStats[]) {
  const headers = [
    'Name',
    'Status',
    'Position',
    'Jersey',
    'Appearances',
    'Starts',
    'Goals',
    'Assists',
    'G+A',
    'Wins',
    'Draws',
    'Losses',
    'Win Rate (%)',
    'Clean Sheets',
    'Avg Rating',
    'MOTM Awards',
  ];

  const rows = stats.map((s) =>
    [
      s.name,
      s.status,
      s.preferredPosition,
      s.jerseyNumber ?? '',
      s.appearances,
      s.starts,
      s.goals,
      s.assists,
      s.goalContributions,
      s.wins,
      s.draws,
      s.losses,
      s.winRate ?? 'N/A',
      s.cleanSheets,
      s.averageRating ?? 'N/A',
      s.motmAwards,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`turf-iq-player-stats-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportMatchesCsv(matches: Match[]) {
  const headers = [
    'Date',
    'Time',
    'Title',
    'Mode',
    'Format',
    'Team A',
    'Score A',
    'Score B',
    'Team B',
    'Venue',
    'Status',
    'Duration (min)',
  ];

  const rows = matches.map((m) =>
    [
      m.match_date,
      m.match_time,
      m.title,
      m.match_mode,
      m.format_label,
      m.team_a_name,
      m.team_a_score,
      m.team_b_score,
      m.team_b_name,
      m.venue,
      m.status,
      m.duration_minutes,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`turf-iq-matches-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8;');
}
