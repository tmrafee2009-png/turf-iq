import React, { useState } from 'react';
import { Shield, Lock, Mail, User, AlertCircle, ArrowRight, KeyRound } from 'lucide-react';
import { useClub } from '../../context/ClubContext';
import { supabaseConfigError } from '../../lib/supabaseClient';

export const AuthScreen: React.FC = () => {
  const { signInWithEmail, signUpWithEmail } = useClub();
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [workspaceCode, setWorkspaceCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(supabaseConfigError);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!email.trim() || !password.trim()) {
      setError('Email and password are required.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (tab === 'signup' && !fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'signin') {
        await signInWithEmail(email.trim(), password);
      } else {
        await signUpWithEmail(
          email.trim(),
          password,
          fullName.trim(),
          workspaceCode.trim() || undefined,
        );
        setMessage(
          'Account created. Check your inbox if email confirmation is enabled in Supabase, then sign in.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-navy-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-turf-500/15 border border-turf-500/30 shadow-glow">
            <Shield className="h-7 w-7 text-turf-400" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            TURF <span className="text-turf-400">IQ</span>
          </h1>
          <p className="text-xs text-slate-400">
            AI-Powered Football Team Management &amp; Analytics
          </p>
        </div>

        <div className="card-surface p-6 space-y-5">
          <div className="grid grid-cols-2 rounded-xl bg-navy-900 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setError(null);
                setMessage(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                tab === 'signin'
                  ? 'bg-turf-500 text-navy-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setError(null);
                setMessage(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                tab === 'signup'
                  ? 'bg-turf-500 text-navy-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {message && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Ayman Chowdhury"
                      className="input-field pl-10"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Workspace Invite Code <span className="text-slate-500">(Optional)</span>
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="text"
                      value={workspaceCode}
                      onChange={(e) => setWorkspaceCode(e.target.value.toUpperCase())}
                      placeholder="Leave blank to join main club"
                      className="input-field pl-10 font-mono uppercase"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@club.com"
                  className="input-field pl-10"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="input-field pl-10"
                  required
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Please wait...' : tab === 'signin' ? 'Sign In to Club' : 'Register'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="text-[11px] text-center text-slate-500">
            First registered club user is automatically assigned Admin permissions via Supabase RLS.
          </p>
        </div>
      </div>
    </div>
  );
};
