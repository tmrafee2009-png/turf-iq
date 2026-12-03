import type {
  ChemistryPair,
  ComputedPlayerStats,
  Match,
  MatchEvent,
  MatchPlayer,
  Player,
} from '../types/domain';
import { getDefaultFormationId } from '../utils/formations';

export type AiProvider = 'openai' | 'gemini' | 'custom';

export interface AiRuntimeConfig {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  proxyUrl: string;
}

const SESSION_KEY = 'turf_iq_ai_runtime_config';

export function getAiRuntimeConfig(): AiRuntimeConfig {
  let override: Partial<AiRuntimeConfig> = {};
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      override = JSON.parse(raw) as Partial<AiRuntimeConfig>;
    }
  } catch {
    // ignore storage errors
  }

  const provider =
    (override.provider ??
      (import.meta.env.VITE_AI_PROVIDER as AiProvider | undefined) ??
      'openai') as AiProvider;

  const defaultBaseUrl =
    provider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta'
      : 'https://api.openai.com/v1';

  const defaultModel = provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini';

  return {
    provider,
    apiKey: (override.apiKey ?? import.meta.env.VITE_AI_API_KEY ?? '').trim(),
    baseUrl: (override.baseUrl ?? import.meta.env.VITE_AI_API_BASE_URL ?? defaultBaseUrl).trim(),
    model: (override.model ?? import.meta.env.VITE_AI_MODEL ?? defaultModel).trim(),
    proxyUrl: (override.proxyUrl ?? import.meta.env.VITE_AI_PROXY_URL ?? '').trim(),
  };
}

export function saveAiSessionOverride(config: Partial<AiRuntimeConfig>) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function clearAiSessionOverride() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function isAiConfigured(config: AiRuntimeConfig = getAiRuntimeConfig()): boolean {
  return Boolean(config.proxyUrl || config.apiKey);
}

export interface DeterministicTacticalSnapshot {
  activeSquadCount: number;
  completedMatchCount: number;
  positionCounts: Record<'GK' | 'DEF' | 'MID' | 'FWD', number>;
  observations: string[];
  recommendedFormat: string;
  recommendedFormation: string;
}

/**
 * Purely deterministic mathematical summary derived from actual recorded data.
 * Explicitly NOT AI-generated — used to inform the UI and ground AI prompts.
 */
export function buildDeterministicSnapshot(params: {
  players: Player[];
  matches: Match[];
  playerStats: ComputedPlayerStats[];
  chemistryPairs: ChemistryPair[];
}): DeterministicTacticalSnapshot {
  const active = params.players.filter((p) => p.status === 'active');
  const completed = params.matches.filter((m) => m.status === 'completed');

  const positionCounts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const p of active) {
    positionCounts[p.preferred_position] += 1;
  }

  const observations: string[] = [];
  if (active.length === 0) {
    observations.push('No active players registered yet. Add squad members to generate tactical insights.');
  } else {
    if (positionCounts.GK === 0) {
      observations.push('Squad depth alert: 0 active Goalkeepers registered. Consider rotating keepers or recruiting a specialist GK.');
    }
    if (positionCounts.DEF < Math.max(2, Math.floor(active.length * 0.2))) {
      observations.push(`Defensive cover is light (${positionCounts.DEF} natural defenders out of ${active.length} active players).`);
    }
    if (positionCounts.FWD === 0) {
      observations.push('No primary forwards listed among active players; midfielders with secondary FWD tags should lead the line.');
    }
  }

  if (completed.length === 0) {
    observations.push('No completed matches recorded yet. Performance and chemistry insights will unlock after match results are saved.');
  } else {
    const scorers = [...params.playerStats]
      .filter((s) => s.goals > 0)
      .sort((a, b) => b.goals - a.goals);
    if (scorers.length > 0) {
      observations.push(
        `Leading recorded goal threat: ${scorers[0].name} (${scorers[0].goals} goals in ${scorers[0].appearances} appearances).`,
      );
    }
    const reliablePairs = params.chemistryPairs.filter((p) => p.sufficientData);
    if (reliablePairs.length === 0) {
      observations.push('No player pairings have reached the minimum 3 shared matches yet for chemistry comparisons.');
    } else {
      const top = reliablePairs[0];
      observations.push(
        `Top sampled partnership: ${top.playerAName} & ${top.playerBName} (${top.winRateTogether ?? 0}% win rate across ${top.matchesTogether} matches together).`,
      );
    }
  }

  const perSide = Math.max(1, Math.min(11, Math.floor(active.length / 2) || 5));
  const recommendedFormat = `${perSide}v${perSide}`;
  const recommendedFormation = getDefaultFormationId(perSide);

  return {
    activeSquadCount: active.length,
    completedMatchCount: completed.length,
    positionCounts,
    observations,
    recommendedFormat,
    recommendedFormation,
  };
}

export async function runAiCoachAnalysis(params: {
  promptType: 'tactical_review' | 'lineup_suggestion' | 'post_match_report' | 'custom_question';
  userQuestion?: string;
  teamName: string;
  players: Player[];
  matches: Match[];
  playerStats: ComputedPlayerStats[];
  chemistryPairs: ChemistryPair[];
  targetMatch?: Match;
  targetMatchPlayers?: MatchPlayer[];
  targetMatchEvents?: MatchEvent[];
  config?: AiRuntimeConfig;
}): Promise<string> {
  const config = params.config ?? getAiRuntimeConfig();
  if (!isAiConfigured(config)) {
    throw new Error(
      'AI Coach API is not configured. Add VITE_AI_API_KEY (or VITE_AI_PROXY_URL) in environment variables or Settings.',
    );
  }

  const groundedContext = {
    teamName: params.teamName,
    activeRoster: params.players
      .filter((p) => p.status === 'active')
      .map((p) => ({
        name: p.name,
        pos: p.preferred_position,
        secondary: p.secondary_positions,
        foot: p.playing_foot,
        strengths: p.strengths,
        weaknesses: p.weaknesses,
      })),
    recordedPlayerStats: params.playerStats
      .filter((s) => s.appearances > 0)
      .map((s) => ({
        name: s.name,
        pos: s.preferredPosition,
        apps: s.appearances,
        goals: s.goals,
        assists: s.assists,
        winRate: s.winRate,
        avgRating: s.averageRating,
        cleanSheets: s.cleanSheets,
        form: s.recentForm,
      })),
    chemistryPairs: params.chemistryPairs
      .filter((c) => c.sufficientData)
      .slice(0, 10)
      .map((c) => ({
        pair: `${c.playerAName} + ${c.playerBName}`,
        matchesTogether: c.matchesTogether,
        winRateTogether: c.winRateTogether,
        goalDiffPerMatch: c.goalDiffPerMatch,
        directGoalCombos: c.directGoalCombos,
      })),
    recentMatches: params.matches
      .filter((m) => m.status === 'completed')
      .slice(0, 8)
      .map((m) => ({
        date: m.match_date,
        title: m.title,
        format: m.format_label,
        mode: m.match_mode,
        score: `${m.team_a_name} ${m.team_a_score} - ${m.team_b_score} ${m.team_b_name}`,
        formations: `${m.team_a_formation} vs ${m.team_b_formation}`,
      })),
    targetMatch: params.targetMatch
      ? {
          title: params.targetMatch.title,
          date: params.targetMatch.match_date,
          format: params.targetMatch.format_label,
          score: `${params.targetMatch.team_a_name} ${params.targetMatch.team_a_score} - ${params.targetMatch.team_b_score} ${params.targetMatch.team_b_name}`,
          lineups: (params.targetMatchPlayers ?? []).map((mp) => ({
            player: mp.player_name_snapshot,
            side: mp.side,
            role: mp.role_slot,
            rating: mp.match_rating,
          })),
          events: (params.targetMatchEvents ?? []).map((e) => ({
            min: e.minute,
            side: e.team_side,
            type: e.event_type,
            player: e.player_name_snapshot,
            assist: e.assist_player_name_snapshot,
          })),
        }
      : undefined,
  };

  const taskInstruction =
    params.promptType === 'lineup_suggestion'
      ? 'Suggest an optimal match format based on active squad count, balanced Team A vs Team B lineups or best XI/starting lineup, and suitable formations with tactical reasoning.'
      : params.promptType === 'post_match_report'
        ? 'Write a concise, insightful post-match tactical report for the target match covering turning points, standout performers, and one actionable improvement for next game.'
        : params.promptType === 'custom_question'
          ? params.userQuestion || 'Analyze our current squad data and advise on next steps.'
          : 'Analyze our team strengths, weaknesses, tactical patterns, and player combinations based strictly on the provided recorded statistics.';

  const systemPrompt = [
    'You are the TURF IQ AI Tactical Coach for a flexible casual turf football club (formats vary dynamically: 5v5, 6v6, 7v7, custom, uneven sides).',
    'CRITICAL GROUNDING RULES:',
    '1. Base every claim strictly on the JSON data provided. NEVER invent player stats, match scores, or chemistry numbers that are not in the data.',
    '2. If sample size is small or a category has no recorded matches yet, explicitly acknowledge the data limitation.',
    '3. Keep advice practical, structured with clear markdown headings, and tailored to small-sided or dynamic turf football.',
  ].join('\n');

  const userPrompt = `${taskInstruction}\n\nRecorded Club Data (JSON):\n${JSON.stringify(groundedContext, null, 2)}`;

  // 1. Optional server-side proxy path
  if (config.proxyUrl) {
    const res = await fetch(config.proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemPrompt, userPrompt, model: config.model }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`AI proxy error (${res.status}): ${text || res.statusText}`);
    }
    const json = (await res.json()) as { text?: string; error?: string };
    if (json.error) throw new Error(json.error);
    if (!json.text) throw new Error('AI proxy returned an empty response.');
    return json.text;
  }

  // 2. Gemini REST API
  if (config.provider === 'gemini') {
    const endpoint = `${config.baseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.4 },
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${errText}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text) throw new Error('Gemini returned no text output.');
    return text;
  }

  // 3. OpenAI / OpenAI-compatible Chat Completions
  const endpoint = `${config.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`AI API error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('AI provider returned an empty completion.');
  }
  return content;
}
