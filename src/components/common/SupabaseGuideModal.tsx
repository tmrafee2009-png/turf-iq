import React from 'react';
import { Database, KeyRound, ShieldCheck, Terminal } from 'lucide-react';
import { Modal } from './Modal';

export const SupabaseGuideModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    title="Connect Supabase Database & Authentication"
    subtitle="Enable persistent cloud storage, multi-device sync, and Row Level Security"
    maxWidth="lg"
  >
    <div className="space-y-4 text-sm text-slate-300">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-200 text-xs leading-relaxed">
        <strong>Current Mode: Local Demo Sandbox.</strong> Because{' '}
        <code className="font-mono text-amber-100">VITE_SUPABASE_URL</code> and{' '}
        <code className="font-mono text-amber-100">VITE_SUPABASE_ANON_KEY</code> are not set, changes
        are stored only in your browser&apos;s <code className="font-mono">localStorage</code> and do
        not sync across devices.
      </div>

      <div className="space-y-3">
        <div className="flex gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-3.5">
          <Database className="h-5 w-5 text-turf-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-white">1. Run Database Migrations</p>
            <p className="mt-1 text-xs text-slate-400">
              Open your Supabase project SQL Editor and run the 3 migration files in order:
            </p>
            <ul className="mt-1.5 list-disc pl-4 font-mono text-xs text-emerald-300 space-y-0.5">
              <li>supabase/migrations/001_initial_schema.sql</li>
              <li>supabase/migrations/002_rls_policies.sql</li>
              <li>supabase/migrations/003_storage_buckets.sql</li>
              <li>supabase/migrations/004_realtime_and_workspaces.sql</li>
            </ul>
          </div>
        </div>

        <div className="flex gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-3.5">
          <KeyRound className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
          <div className="w-full">
            <p className="font-semibold text-white">2. Configure Environment Variables</p>
            <p className="mt-1 text-xs text-slate-400">
              Create a <code className="font-mono text-slate-200">.env</code> file in the project root
              (using <code className="font-mono text-slate-200">.env.example</code>):
            </p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-navy-950 border border-slate-800 p-3 font-mono text-[11px] text-slate-200">
{`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY`}
            </pre>
            <p className="mt-1.5 text-[11px] text-rose-300/90">
              Never place <code className="font-mono">service_role</code> or secret keys in frontend env vars.
            </p>
          </div>
        </div>

        <div className="flex gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-3.5">
          <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-white">3. Sign Up First Admin & Restart Server</p>
            <p className="mt-1 text-xs text-slate-400">
              Restart <code className="font-mono text-slate-200">npm run dev</code>. The very first
              user who signs up is automatically promoted to Club Admin by the database trigger;
              subsequent members join as Players with RLS-enforced permissions.
            </p>
          </div>
        </div>

        <div className="flex gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-3.5">
          <Terminal className="h-5 w-5 text-purple-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-white">4. Optional: Enable Live AI Coach</p>
            <p className="mt-1 text-xs text-slate-400">
              Set <code className="font-mono text-slate-200">VITE_AI_API_KEY</code> (OpenAI, Gemini,
              or compatible endpoint) or deploy{' '}
              <code className="font-mono text-slate-200">netlify/functions/ai-coach.ts</code> with{' '}
              <code className="font-mono text-slate-200">VITE_AI_PROXY_URL</code>.
            </p>
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button type="button" onClick={onClose} className="btn-primary">
          Got it
        </button>
      </div>
    </div>
  </Modal>
);
