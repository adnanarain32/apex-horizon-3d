import { useState } from 'react';
import { ArrowLeft, Check, Lock, Sparkles, Wrench } from 'lucide-react';
import { computeCarPerformance } from '../game/physics.ts';
import {
  customizeCarApi,
  selectCarApi,
  unlockCarApi,
  upgradeCarApi,
} from '../lib/gameClient.ts';
import {
  CAR_LIST,
  CAR_SPECS,
  LIGHT_TINTS,
  LIVERY_STYLES,
  PAINT_FINISHES,
  PAINT_PALETTE,
  RIM_COLORS,
  RIM_STYLES,
  SPOILER_STYLES,
  UPGRADE_DEFS,
} from '../shared/catalog.ts';
import type {
  CarCustomization,
  CarId,
  UpgradeKey,
  UserProfile,
} from '../shared/types.ts';

interface GarageDrawerProps {
  token: string;
  profile: UserProfile;
  onProfileUpdate: (next: UserProfile) => void;
  onPreviewCustomization: (carId: CarId, custom: CarCustomization) => void;
  onClose: () => void;
}

export default function GarageDrawer({
  token,
  profile,
  onProfileUpdate,
  onPreviewCustomization,
  onClose,
}: GarageDrawerProps) {
  const [tab, setTab] = useState<'cars' | 'upgrades' | 'customize'>('cars');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const activeId = profile.activeCarId;
  const activeSpec = CAR_SPECS[activeId];
  const activeCustom = profile.garages[activeId];
  const perf = computeCarPerformance(activeId, activeCustom);

  async function runAction(action: () => Promise<{ profile?: UserProfile; error?: string }>) {
    setBusy(true);
    setNotice(null);
    try {
      const data = await action();
      if (!data.profile) {
        setNotice(data.error || 'Action failed.');
        return;
      }
      onProfileUpdate(data.profile);
    } catch {
      setNotice('Network error saving garage update.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectOrUnlock(carId: CarId) {
    const unlocked = profile.unlockedCars.includes(carId);
    if (unlocked) {
      await runAction(() => selectCarApi(token, carId));
    } else {
      await runAction(() => unlockCarApi(token, carId));
    }
  }

  async function handleBuyUpgrade(key: UpgradeKey) {
    await runAction(() => upgradeCarApi(token, activeId, key));
  }

  async function handleAestheticChange(patch: Partial<CarCustomization>) {
    const optimistic: CarCustomization = { ...activeCustom, ...patch };
    onPreviewCustomization(activeId, optimistic);
    await runAction(() => customizeCarApi(token, activeId, patch));
  }

  return (
    <div className="fixed inset-y-0 right-0 z-30 w-full max-w-[440px] bg-[#090d16]/94 border-l border-white/12 flex flex-col pointer-events-auto shadow-2xl">
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
        <div className="text-right">
          <div className="font-display text-base font-bold text-white">{activeSpec.name}</div>
          <div className="font-mono-num text-xs text-amber-400 font-semibold">{profile.credits} CR</div>
        </div>
      </div>

      {/* Live Performance Stat Bars */}
      <div className="px-5 py-3.5 border-b border-white/10 bg-[#070a10]/60 grid grid-cols-2 gap-x-4 gap-y-2">
        {[
          { label: 'Top Speed', value: perf.ratingSummary.speed, color: 'bg-amber-400', suffix: `${Math.round(perf.maxSpeedKmh)} km/h` },
          { label: 'Acceleration', value: perf.ratingSummary.acceleration, color: 'bg-cyan-400', suffix: `${perf.ratingSummary.acceleration}` },
          { label: 'Handling', value: perf.ratingSummary.handling, color: 'bg-emerald-400', suffix: `${perf.ratingSummary.handling}` },
          { label: 'Nitrous', value: perf.ratingSummary.nitro, color: 'bg-sky-400', suffix: `${perf.ratingSummary.nitro}` },
        ].map((stat) => (
          <div key={stat.label}>
            <div className="flex justify-between text-[11px] text-slate-300 mb-1">
              <span>{stat.label}</span>
              <span className="font-mono-num text-white">{stat.suffix}</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full ${stat.color} transition-all duration-200`}
                style={{ width: `${Math.min(100, Math.max(8, stat.value))}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Section Tabs */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-white/10">
        {[
          { id: 'cars', label: 'Cars' },
          { id: 'upgrades', label: 'Performance' },
          { id: 'customize', label: 'Paint & Parts' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id as 'cars' | 'upgrades' | 'customize');
              setNotice(null);
            }}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              tab === item.id
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/6'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-red-500/15 border border-red-400/35 text-xs text-red-200">
          {notice}
        </div>
      )}

      {/* Scrollable Tab Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scroll">
        {tab === 'cars' &&
          CAR_LIST.map((car) => {
            const isUnlocked = profile.unlockedCars.includes(car.id);
            const isSelected = activeId === car.id;
            return (
              <div
                key={car.id}
                className={`p-4 rounded-xl border transition-colors ${
                  isSelected
                    ? 'bg-amber-500/10 border-amber-400/50'
                    : 'bg-[#0f1624]/80 border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">{car.name}</h3>
                    <div className="text-xs text-cyan-300">{car.classLabel}</div>
                  </div>
                  <div className="font-mono-num text-xs font-semibold text-amber-400">
                    {isUnlocked ? 'OWNED' : `${car.price} CR`}
                  </div>
                </div>
                <p className="text-xs text-slate-400 mb-3 leading-relaxed">{car.tagline}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSelectOrUnlock(car.id)}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                      : isUnlocked
                        ? 'bg-white/10 hover:bg-white/20 text-white'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  {isSelected ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Active Vehicle
                    </>
                  ) : isUnlocked ? (
                    'Select Vehicle'
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" /> Unlock for {car.price} CR
                    </>
                  )}
                </button>
              </div>
            );
          })}

        {tab === 'upgrades' &&
          UPGRADE_DEFS.map((u) => {
            const lvl = activeCustom.upgrades[u.key] ?? 1;
            const isMax = lvl >= u.maxLevel;
            const nextCost = isMax ? 0 : u.costs[lvl];
            return (
              <div
                key={u.key}
                className="p-3.5 rounded-xl bg-[#0f1624]/80 border border-white/10"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div>
                    <div className="text-sm font-semibold text-white">{u.label}</div>
                    <div className="text-xs text-slate-400">{u.effect}</div>
                  </div>
                  <div className="font-mono-num text-xs font-bold text-amber-400">
                    LVL {lvl}/{u.maxLevel}
                  </div>
                </div>

                {/* Level Pips */}
                <div className="grid grid-cols-5 gap-1.5 my-2.5">
                  {[1, 2, 3, 4, 5].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-full ${
                        step <= lvl ? 'bg-cyan-400' : 'bg-slate-800'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  disabled={busy || isMax || profile.credits < nextCost}
                  onClick={() => void handleBuyUpgrade(u.key)}
                  className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  {isMax ? 'Max Level Installed' : `Upgrade to Level ${lvl + 1} · ${nextCost} CR`}
                </button>
              </div>
            );
          })}

        {tab === 'customize' && (
          <div className="space-y-5">
            {/* Body Paint Color */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Body Paint Color</div>
              <div className="grid grid-cols-5 gap-2">
                {PAINT_PALETTE.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={`Paint ${swatch.name}`}
                    onClick={() => void handleAestheticChange({ paintColor: swatch.hex })}
                    className={`h-9 rounded-lg border-2 transition-transform cursor-pointer ${
                      activeCustom.paintColor === swatch.hex
                        ? 'border-white scale-105'
                        : 'border-white/15 hover:border-white/50'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
            </div>

            {/* Paint Finish */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Surface Finish</div>
              <div className="grid grid-cols-2 gap-2">
                {PAINT_FINISHES.map((fin) => (
                  <button
                    key={fin.id}
                    type="button"
                    onClick={() => void handleAestheticChange({ finish: fin.id })}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      activeCustom.finish === fin.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0f1624] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {fin.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rear Aero Spoiler */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Rear Aero Spoiler</div>
              <div className="space-y-1.5">
                {SPOILER_STYLES.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => void handleAestheticChange({ spoiler: sp.id })}
                    className={`w-full py-2 px-3 rounded-lg text-xs font-medium border flex items-center justify-between transition-colors cursor-pointer ${
                      activeCustom.spoiler === sp.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0f1624] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{sp.label}</span>
                    <span className="text-[11px] text-cyan-300">
                      {sp.aeroBonus > 0 ? `+${sp.aeroBonus} Downforce` : 'Standard'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Wheel Rims & Color */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Wheel Rim Design</div>
              <div className="grid grid-cols-3 gap-2 mb-3">
                {RIM_STYLES.map((rim) => (
                  <button
                    key={rim.id}
                    type="button"
                    onClick={() => void handleAestheticChange({ rimStyle: rim.id })}
                    className={`py-2 px-2 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                      activeCustom.rimStyle === rim.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0f1624] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {rim.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-6 gap-2">
                {RIM_COLORS.map((rc) => (
                  <button
                    key={rc.hex}
                    type="button"
                    aria-label={`Rim color ${rc.name}`}
                    onClick={() => void handleAestheticChange({ rimColor: rc.hex })}
                    className={`h-7 rounded-md border-2 cursor-pointer ${
                      activeCustom.rimColor === rc.hex ? 'border-white' : 'border-white/15'
                    }`}
                    style={{ backgroundColor: rc.hex }}
                  />
                ))}
              </div>
            </div>

            {/* Racing Livery */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Racing Livery</div>
              <div className="grid grid-cols-2 gap-2 mb-2.5">
                {LIVERY_STYLES.map((liv) => (
                  <button
                    key={liv.id}
                    type="button"
                    onClick={() => void handleAestheticChange({ livery: liv.id })}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      activeCustom.livery === liv.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0f1624] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {liv.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Headlight & Underglow Tint */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                Headlights & Underglow
              </div>
              <div className="grid grid-cols-2 gap-2">
                {LIGHT_TINTS.map((lt) => (
                  <button
                    key={lt.id}
                    type="button"
                    onClick={() => void handleAestheticChange({ lightTint: lt.id })}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border flex items-center gap-2 transition-colors cursor-pointer ${
                      activeCustom.lightTint === lt.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0f1624] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: lt.hex }}
                    />
                    <span className="truncate">{lt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
