import { useState } from 'react';
import { Lock, LogIn, User, UserPlus } from 'lucide-react';
import { loginAccount, registerAccount } from '../lib/gameClient.ts';
import type { UserProfile } from '../shared/types.ts';

interface LoginGateProps {
  onAuthenticated: (token: string, profile: UserProfile) => void;
}

export default function LoginGate({ onAuthenticated }: LoginGateProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Enter both username and password.');
      return;
    }

    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await loginAccount(username, password)
          : await registerAccount(username, password);
      if (!data.token || !data.profile) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      onAuthenticated(data.token, data.profile);
    } catch {
      setError('Unable to reach game server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function fillDemoCredentials() {
    setMode('login');
    setUsername('driver');
    setPassword('apex2026');
    setError(null);
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 pointer-events-auto bg-[#070a10]/80">
      <div className="w-full max-w-md bg-[#0c111b]/95 border border-white/12 rounded-2xl p-8 shadow-2xl">
        {/* Bespoke SVG Racing Emblem */}
        <div className="flex flex-col items-center mb-6 text-center">
          <svg
            viewBox="0 0 260 52"
            className="w-60 h-12 mb-2"
            role="img"
            aria-label="Apex Horizon 3D"
          >
            <path d="M12 38 L34 12 L52 12 L30 38 Z" fill="#f59e0b" />
            <path d="M36 38 L52 19 L62 19 L46 38 Z" fill="#06b6d4" />
            <text
              x="72"
              y="33"
              fill="#f8fafc"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="24"
              letterSpacing="1.5"
            >
              APEX HORIZON
            </text>
          </svg>
          <p className="text-sm text-slate-400">
            Sign in with your driver credentials to enter the paddock.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 mb-5 bg-[#070a10] border border-white/10 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Driver Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              mode === 'register'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            New Driver
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-slate-300 mb-1.5">
              Driver Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full pl-10 pr-4 py-2.5 bg-[#070a10] border border-white/15 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full pl-10 pr-4 py-2.5 bg-[#070a10] border border-white/15 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-red-500/15 border border-red-400/35 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            {loading
              ? 'Verifying...'
              : mode === 'login'
                ? 'Sign In to Paddock'
                : 'Create Driver Profile'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between gap-3 text-xs text-slate-400">
          <span>Demo driver: driver / apex2026</span>
          <button
            type="button"
            onClick={fillDemoCredentials}
            className="text-cyan-400 hover:text-cyan-300 font-medium whitespace-nowrap cursor-pointer"
          >
            Fill Demo
          </button>
        </div>
      </div>
    </div>
  );
}
