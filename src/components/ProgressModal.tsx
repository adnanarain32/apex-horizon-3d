import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Flame, Trophy, X } from 'lucide-react';
import { claimChallengeApi, fetchLeaderboardApi } from '../lib/gameClient.ts';
import {
  ACHIEVEMENTS,
  CAR_SPECS,
  getDailyChallengesForDate,
  TRACK_LIST,
  TRACKS,
} from '../shared/catalog.ts';
import type {
  LeaderboardEntry,
  RaceMode,
  TrackId,
  UserProfile,
} from '../shared/types.ts';
import { formatRaceTime } from './RaceHUD.tsx';

interface ProgressModalProps {
  token: string;
  profile: UserProfile;
  onProfileUpdate: (next: UserProfile) => void;
  onClose: () => void;
}

export default function ProgressModal({
  token,
  profile,
  onProfileUpdate,
  onClose,
}: ProgressModalProps) {
  const [tab, setTab] = useState<'leaderboard' | 'challenges' | 'achievements'>('leaderboard');
  const [trackFilter, setTrackFilter] = useState<TrackId | ''>('');
  const [modeFilter, setModeFilter] = useState<RaceMode | ''>('');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [drivers, setDrivers] = useState<
    Array<{ username: string; rating: number; totalWins: number; totalRaces: number }>
  >([]);
  const [loading, setLoading] = useState(false);

  const todaysChallenges = getDailyChallengesForDate(profile.dailyDate);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const data = await fetchLeaderboardApi(trackFilter, modeFilter);
        if (active) {
          setEntries(data.entries || []);
          setDrivers(data.drivers || []);
        }
      } catch {
        // Keep existing state on transient error
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [trackFilter, modeFilter]);

  async function handleClaim(challengeId: string) {
    try {
      const data = await claimChallengeApi(token, challengeId);
      if (data.profile) {
        onProfileUpdate(data.profile);
      }
    } catch {
      // Ignore network error
    }
  }

  return (
    <div className="fixed inset-0 z-30 bg-[#05070c]/80 flex items-center justify-center p-4 pointer-events-auto">
      <div className="w-full max-w-3xl bg-[#0c111b] border border-white/12 rounded-2xl p-6 shadow-2xl max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-xl font-bold text-white">
              Global Rankings, Challenges & Achievements
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close leaderboard and challenges"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-white/8 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#070a10] border border-white/10 rounded-xl mt-4">
          {[
            { id: 'leaderboard', label: 'Global Leaderboard' },
            { id: 'challenges', label: 'Daily Challenges' },
            { id: 'achievements', label: `Achievements (${profile.achievements.length}/${ACHIEVEMENTS.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'leaderboard' | 'challenges' | 'achievements')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-4 flex-1 overflow-y-auto custom-scroll space-y-4">
          {tab === 'leaderboard' && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Filter leaderboard by track"
                  value={trackFilter}
                  onChange={(e) => setTrackFilter(e.target.value as TrackId | '')}
                  className="bg-[#070a10] border border-white/12 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="">All Circuits</option>
                  {TRACK_LIST.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter leaderboard by mode"
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value as RaceMode | '')}
                  className="bg-[#070a10] border border-white/12 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="">All Modes</option>
                  <option value="circuit">Circuit Race</option>
                  <option value="traffic-one-way">One-Way Traffic</option>
                  <option value="traffic-two-way">Two-Way Traffic</option>
                  <option value="drift">Drift Sprint</option>
                  <option value="time-trial">Time Trial</option>
                </select>
              </div>

              <div className="bg-[#070a10] border border-white/10 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/5 text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Rank</th>
                      <th className="py-2.5 px-3 font-medium">Driver</th>
                      <th className="py-2.5 px-3 font-medium">Circuit</th>
                      <th className="py-2.5 px-3 font-medium">Vehicle</th>
                      <th className="py-2.5 px-3 font-medium text-right">Best Lap</th>
                      <th className="py-2.5 px-3 font-medium text-right">Drift</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          Loading rankings...
                        </td>
                      </tr>
                    ) : entries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          No records match this filter yet.
                        </td>
                      </tr>
                    ) : (
                      entries.map((entry, idx) => (
                        <tr key={entry.id} className="hover:bg-white/4">
                          <td className="py-2.5 px-3 font-mono-num font-bold text-amber-400">
                            #{idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-white">{entry.username}</td>
                          <td className="py-2.5 px-3 text-slate-300">
                            {TRACKS[entry.trackId]?.name ?? entry.trackId}
                          </td>
                          <td className="py-2.5 px-3 text-slate-300">
                            {CAR_SPECS[entry.carId]?.name ?? entry.carId}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-right text-cyan-300">
                            {formatRaceTime(entry.lapTimeMs)}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-right text-slate-300">
                            {entry.driftScore}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Driver Rating Standings */}
              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2">Top Rated Drivers</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {drivers.slice(0, 6).map((drv, i) => (
                    <div
                      key={drv.username}
                      className="p-3 rounded-xl bg-[#070a10] border border-white/10 flex items-center justify-between text-xs"
                    >
                      <span>
                        <span className="font-mono-num text-amber-400 font-bold mr-2">#{i + 1}</span>
                        <span className="font-semibold text-white">{drv.username}</span>
                      </span>
                      <span className="font-mono-num text-cyan-300">
                        {drv.rating} PTS · {drv.totalWins}W
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'challenges' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-400">
                Daily reset date: <span className="font-mono-num text-slate-200">{profile.dailyDate}</span>
              </div>
              {todaysChallenges.map((ch) => {
                const current = Math.min(ch.target, profile.dailyProgress[ch.metric] || 0);
                const pct = Math.round((current / ch.target) * 100);
                const claimed = profile.dailyClaimed.includes(ch.id);
                const ready = current >= ch.target && !claimed;

                return (
                  <div
                    key={ch.id}
                    className="p-4 rounded-xl bg-[#070a10] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <Flame className="w-4 h-4 text-amber-400" />
                        <span className="text-sm font-semibold text-white">{ch.title}</span>
                        <span className="font-mono-num text-xs text-amber-400 font-semibold">
                          +{ch.rewardCredits} CR
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mb-2">{ch.description}</p>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-cyan-400 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono-num text-xs text-slate-300">
                          {current}/{ch.target}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => void handleClaim(ch.id)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        claimed
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                          : ready
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            : 'bg-white/8 text-slate-500'
                      }`}
                    >
                      {claimed ? 'Claimed' : ready ? 'Claim Reward' : 'In Progress'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'achievements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = profile.achievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`p-4 rounded-xl border ${
                      unlocked
                        ? 'bg-amber-500/10 border-amber-400/40'
                        : 'bg-[#070a10] border-white/10 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        {unlocked ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Award className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <span className="text-sm font-semibold text-white">{ach.title}</span>
                      </div>
                      <span className="font-mono-num text-xs text-amber-400">
                        +{ach.rewardCredits} CR
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{ach.description}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
