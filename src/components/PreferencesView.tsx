import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { GrowthPreferences, PlatformId } from '../types/audience';

interface PreferencesViewProps {
  preferences: GrowthPreferences;
  isSignedIn: boolean;
  onSave: (prefs: GrowthPreferences) => Promise<void>;
}

const TONES: Array<{ id: GrowthPreferences['tone']; label: string; desc: string }> = [
  { id: 'conversational', label: 'Conversational', desc: 'Warm, direct, ends with open questions.' },
  { id: 'analytical', label: 'Analytical', desc: 'Benchmarks, numbers, and lessons learned.' },
  { id: 'educational', label: 'Educational', desc: 'Clear step-by-step frameworks readers save.' },
  { id: 'storytelling', label: 'Storytelling', desc: 'Brief lived moment leading into an insight.' },
];

const PLATFORMS: Array<{ id: PlatformId; label: string }> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'pinterest', label: 'Pinterest' },
  { id: 'x', label: 'X (Twitter)' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'snapchat', label: 'Snapchat' },
  { id: 'reddit', label: 'Reddit' },
  { id: 'other', label: 'Other social' },
];

export function PreferencesView({ preferences, isSignedIn, onSave }: PreferencesViewProps) {
  const [draft, setDraft] = useState<GrowthPreferences>(preferences);
  const [nicheInput, setNicheInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleAddNiche = () => {
    const clean = nicheInput.trim().slice(0, 40);
    if (!clean || draft.niches.length >= 8) return;
    if (draft.niches.some((n) => n.toLowerCase() === clean.toLowerCase())) {
      setNicheInput('');
      return;
    }
    setDraft((prev) => ({ ...prev, niches: [...prev.niches, clean] }));
    setNicheInput('');
    setSaved(false);
  };

  const handleRemoveNiche = (topic: string) => {
    setDraft((prev) => ({ ...prev, niches: prev.niches.filter((n) => n !== topic) }));
    setSaved(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await onSave(draft);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">Organic growth preferences</h2>
          <p className="text-sm text-slate-600">
            Tailor your daily recommended action queue, reply prompts, and daily follower target.{' '}
            {isSignedIn ? 'Changes sync to your account.' : 'Saved locally until you sign in with Google.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-200">
          <div className="space-y-1.5">
            <label htmlFor="target-daily" className="block text-xs font-medium text-slate-700">
              Daily follower target
            </label>
            <input
              id="target-daily"
              type="number"
              min={1}
              max={200}
              value={draft.targetDailyFollowers}
              onChange={(e) => {
                setDraft((prev) => ({
                  ...prev,
                  targetDailyFollowers: Math.max(1, Math.min(200, Number(e.target.value) || 20)),
                }));
                setSaved(false);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-700 focus:outline-none"
            />
            <p className="text-xs text-slate-500">Default recommendation plan is paced around +20/day.</p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="focus-platform" className="block text-xs font-medium text-slate-700">
              Primary platform focus
            </label>
            <select
              id="focus-platform"
              value={draft.focusPlatform}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, focusPlatform: e.target.value as PlatformId }));
                setSaved(false);
              }}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-700 focus:outline-none"
            >
              {PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-200">
          <span className="block text-xs font-medium text-slate-700">Daily time budget</span>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([15, 30, 45, 60] as const).map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  setDraft((prev) => ({ ...prev, dailyMinutes: mins }));
                  setSaved(false);
                }}
                className={`px-3.5 py-1.5 text-xs font-medium font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                  draft.dailyMinutes === mins
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mins} min
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <span className="block text-xs font-medium text-slate-700">Preferred reply & post tone</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {TONES.map((tone) => {
              const active = draft.tone === tone.id;
              return (
                <button
                  key={tone.id}
                  type="button"
                  onClick={() => {
                    setDraft((prev) => ({ ...prev, tone: tone.id }));
                    setSaved(false);
                  }}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-700 bg-blue-50/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{tone.label}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{tone.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <label htmlFor="niche-input" className="block text-xs font-medium text-slate-700">
            Target niche topics ({draft.niches.length}/8)
          </label>
          <div className="flex gap-2">
            <input
              id="niche-input"
              type="text"
              value={nicheInput}
              onChange={(e) => setNicheInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddNiche();
                }
              }}
              placeholder="Add topic (e.g. TypeScript, indie SaaS)"
              maxLength={40}
              className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-700 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddNiche}
              disabled={!nicheInput.trim() || draft.niches.length >= 8}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
          {draft.niches.length > 0 ? (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {draft.niches.map((topic) => (
                <div
                  key={topic}
                  className="px-3.5 py-2 flex items-center justify-between text-sm text-slate-800 bg-slate-50/40"
                >
                  <span>{topic}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveNiche(topic)}
                    aria-label={`Remove ${topic}`}
                    className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            {saved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Preferences saved
              </>
            ) : (
              'Daily actions update automatically after saving.'
            )}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save preferences'}
          </button>
        </div>
      </section>
    </form>
  );
}
