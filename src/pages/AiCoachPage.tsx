import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCopy,
  KeyRound,
  Send,
  Settings,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import {
  buildDeterministicSnapshot,
  getAiRuntimeConfig,
  isAiConfigured,
  runAiCoachAnalysis,
} from '../services/aiCoach';

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-2 text-xs sm:text-sm text-slate-200 leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-bold text-turf-300 pt-2">
              {trimmed.slice(4)}
            </h4>
          );
        }
        if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
          return (
            <h3 key={idx} className="text-base font-extrabold text-white pt-2">
              {trimmed.replace(/^#{1,3}\s+/, '')}
            </h3>
          );
        }
        const renderBold = (segment: string) => {
          const parts = segment.split(/(\*\*[^*]+\*\*)/g);
          return parts.map((part, pIdx) =>
            part.startsWith('**') && part.endsWith('**') ? (
              <strong key={pIdx} className="font-semibold text-white">
                {part.slice(2, -2)}
              </strong>
            ) : (
              <React.Fragment key={pIdx}>{part}</React.Fragment>
            ),
          );
        };
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span className="text-turf-400 mt-1">•</span>
              <span>{renderBold(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderBold(trimmed)}</p>;
      })}
    </div>
  );
}

export const AiCoachPage: React.FC = () => {
  const {
    dataset,
    playerStats,
    chemistryPairs,
    isAdmin,
    updateMatch,
    notify,
  } = useClub();

  const runtimeConfig = getAiRuntimeConfig();
  const configured = isAiConfigured(runtimeConfig);

  const snapshot = useMemo(
    () =>
      buildDeterministicSnapshot({
        players: dataset.players,
        matches: dataset.matches,
        playerStats,
        chemistryPairs,
      }),
    [chemistryPairs, dataset.matches, dataset.players, playerStats],
  );

  const [promptType, setPromptType] = useState<
    'tactical_review' | 'lineup_suggestion' | 'post_match_report' | 'custom_question'
  >('tactical_review');
  const [targetMatchId, setTargetMatchId] = useState<string>(dataset.matches[0]?.id ?? '');
  const [question, setQuestion] = useState('');
  const [running, setRunning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const [lastPromptType, setLastPromptType] = useState<string | null>(null);

  const targetMatch = useMemo(
    () => dataset.matches.find((m) => m.id === targetMatchId) ?? dataset.matches[0] ?? undefined,
    [dataset.matches, targetMatchId],
  );

  const handleRunAi = async (
    chosenType: 'tactical_review' | 'lineup_suggestion' | 'post_match_report' | 'custom_question',
  ) => {
    setAiError(null);
    if (!configured) {
      setAiError(
        'AI Coach API is not configured. Add VITE_AI_API_KEY / VITE_AI_PROXY_URL or set a session key in Settings.',
      );
      return;
    }
    if (chosenType === 'custom_question' && !question.trim()) {
      setAiError('Enter a tactical question for the AI Coach.');
      return;
    }

    setRunning(true);
    setPromptType(chosenType);
    try {
      const targetMatchPlayers = targetMatch
        ? dataset.matchPlayers.filter((mp) => mp.match_id === targetMatch.id)
        : undefined;
      const targetMatchEvents = targetMatch
        ? dataset.matchEvents.filter((me) => me.match_id === targetMatch.id)
        : undefined;

      const response = await runAiCoachAnalysis({
        promptType: chosenType,
        userQuestion: question.trim(),
        teamName: dataset.team.name,
        players: dataset.players,
        matches: dataset.matches,
        playerStats,
        chemistryPairs,
        targetMatch: chosenType === 'post_match_report' ? targetMatch : undefined,
        targetMatchPlayers: chosenType === 'post_match_report' ? targetMatchPlayers : undefined,
        targetMatchEvents: chosenType === 'post_match_report' ? targetMatchEvents : undefined,
        config: runtimeConfig,
      });
      setOutput(response);
      setLastPromptType(chosenType);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reach AI provider.';
      setAiError(msg);
      notify('error', msg);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
            <Bot className="h-6 w-6 text-turf-400" />
            AI Tactical Coach
          </h1>
          <p className="text-xs text-slate-400">
            Grounded tactical intelligence strictly backed by your club&apos;s recorded players, match logs, and chemistry pairs.
          </p>
        </div>

        <Link to="/settings" className="btn-secondary text-xs py-2">
          <Settings className="h-3.5 w-3.5" />
          AI API Settings
        </Link>
      </div>

      {/* Explicit Configuration Status Banner */}
      {!configured ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <KeyRound className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-amber-200 text-sm">
                AI Coach API Not Configured — Deterministic Data Summary Active
              </p>
              <p className="text-amber-100/80 leading-relaxed">
                No <code className="font-mono">VITE_AI_API_KEY</code> or{' '}
                <code className="font-mono">VITE_AI_PROXY_URL</code> is configured. TURF IQ will{' '}
                <strong>never</strong> simulate fake AI analysis. Below is a purely mathematical
                snapshot of your recorded data. Configure an OpenAI, Gemini, or compatible key in
                Settings to unlock live LLM tactical briefs.
              </p>
            </div>
          </div>
          <Link to="/settings" className="btn-primary text-xs shrink-0">
            Configure AI Key
          </Link>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Live AI Provider Ready:{' '}
            <strong className="font-mono">
              {runtimeConfig.proxyUrl ? 'Proxy Endpoint' : `${runtimeConfig.provider} / ${runtimeConfig.model}`}
            </strong>
          </span>
          <span className="text-emerald-300/80">Grounded strictly in recorded club JSON</span>
        </div>
      )}

      {/* Deterministic Mathematical Snapshot (Always Honest, Non-AI) */}
      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              Deterministic Data Snapshot (Non-AI)
            </p>
            <h2 className="text-base font-bold text-white">
              Live Squad &amp; Format Baseline
            </h2>
          </div>
          <span className="rounded-lg border border-slate-700 bg-navy-900 px-3 py-1 font-mono text-xs text-turf-300">
            Suggested Format: {snapshot.recommendedFormat} ({snapshot.recommendedFormation})
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-center">
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-2.5">
            <p className="text-[10px] uppercase text-slate-500">Active Squad</p>
            <p className="font-mono text-lg font-bold text-white tabular-nums">
              {snapshot.activeSquadCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-2.5">
            <p className="text-[10px] uppercase text-slate-500">Completed</p>
            <p className="font-mono text-lg font-bold text-white tabular-nums">
              {snapshot.completedMatchCount}
            </p>
          </div>
          {(['GK', 'DEF', 'MID', 'FWD'] as const).map((pos) => (
            <div key={pos} className="rounded-xl border border-slate-800 bg-navy-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-500">{pos}</p>
              <p className="font-mono text-lg font-bold text-turf-400 tabular-nums">
                {snapshot.positionCounts[pos]}
              </p>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          {snapshot.observations.map((obs, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2 rounded-xl border border-slate-800/80 bg-navy-900/40 px-3 py-2 text-xs text-slate-300"
            >
              <Shield className="h-3.5 w-3.5 text-sky-400 shrink-0 mt-0.5" />
              <span>{obs}</span>
            </div>
          ))}
        </div>
      </div>

      {/* AI Prompt Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-surface p-4 space-y-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-turf-400" />
            AI Coaching Briefs
          </h2>

          <button
            type="button"
            disabled={!configured || running}
            onClick={() => void handleRunAi('tactical_review')}
            className={`w-full text-left rounded-xl border p-3 transition-all disabled:opacity-50 ${
              promptType === 'tactical_review'
                ? 'border-turf-500/50 bg-turf-500/10'
                : 'border-slate-800 bg-navy-900/70 hover:border-slate-700'
            }`}
          >
            <p className="text-xs font-bold text-white">Squad Strengths &amp; Weaknesses</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Analyze tactical trends, top partnerships, and positional gaps.
            </p>
          </button>

          <button
            type="button"
            disabled={!configured || running}
            onClick={() => void handleRunAi('lineup_suggestion')}
            className={`w-full text-left rounded-xl border p-3 transition-all disabled:opacity-50 ${
              promptType === 'lineup_suggestion'
                ? 'border-turf-500/50 bg-turf-500/10'
                : 'border-slate-800 bg-navy-900/70 hover:border-slate-700'
            }`}
          >
            <p className="text-xs font-bold text-white flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-sky-400" />
              Suggest Balanced Lineup &amp; Format
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Adapts to your {snapshot.activeSquadCount} active players and recommends formations.
            </p>
          </button>

          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-3 space-y-2">
            <p className="text-xs font-bold text-white">Post-Match Tactical Report</p>
            <select
              value={targetMatch?.id ?? ''}
              onChange={(e) => setTargetMatchId(e.target.value)}
              className="input-field py-1.5 text-xs"
              aria-label="Select match for AI report"
            >
              {dataset.matches.length === 0 ? (
                <option value="">No matches available</option>
              ) : (
                dataset.matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.match_date} — {m.title} ({m.team_a_score}-{m.team_b_score})
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={!configured || running || !targetMatch}
              onClick={() => void handleRunAi('post_match_report')}
              className="btn-secondary w-full py-1.5 text-xs"
            >
              Generate Match Report
            </button>
          </div>

          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-3 space-y-2">
            <label className="block text-xs font-bold text-white">Ask Custom Question</label>
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Who should partner Ayman in a 6v6 midfield?"
              className="input-field text-xs"
            />
            <button
              type="button"
              disabled={!configured || running}
              onClick={() => void handleRunAi('custom_question')}
              className="btn-primary w-full py-1.5 text-xs"
            >
              <Send className="h-3.5 w-3.5" />
              Ask AI Coach
            </button>
          </div>
        </div>

        {/* AI Output Panel */}
        <div className="card-surface p-5 lg:col-span-2 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-turf-400" />
                <h2 className="text-sm font-bold text-white">Tactical Briefing Output</h2>
              </div>
              {output && (
                <div className="flex items-center gap-2">
                  {lastPromptType === 'post_match_report' && targetMatch && isAdmin && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateMatch(targetMatch.id, { ai_report: output });
                        notify('success', `Saved AI report to "${targetMatch.title}".`);
                      }}
                      className="btn-secondary py-1 px-2.5 text-[11px]"
                    >
                      Save to Match Record
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(output);
                      notify('info', 'Copied briefing to clipboard.');
                    }}
                    className="btn-ghost py-1 px-2 text-[11px]"
                  >
                    <ClipboardCopy className="h-3.5 w-3.5" /> Copy
                  </button>
                </div>
              )}
            </div>

            {aiError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            {running ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
                <div className="h-8 w-8 rounded-full border-2 border-turf-500 border-t-transparent animate-spin" />
                <span>Analyzing recorded club statistics &amp; tactical data...</span>
              </div>
            ) : output ? (
              renderFormattedText(output)
            ) : (
              <div className="py-16 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-300">
                  {configured
                    ? 'Select a tactical brief on the left to run AI analysis.'
                    : 'Configure an AI provider in Settings to run live tactical briefings.'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Every prompt sends only your real recorded roster, match stats, and qualified
                  chemistry pairs with strict grounding instructions against fabricated figures.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
