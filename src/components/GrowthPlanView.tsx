import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Check } from 'lucide-react';
import type {
  AudienceSnapshotRecord,
  DailyActionItem,
  DailyPlanRecord,
  GrowthPreferences,
} from '../types/audience';
import { formatCompactNumber, formatRelativeDate } from '../lib/growthPlan';

interface GrowthPlanViewProps {
  planItems: DailyActionItem[];
  dailyPlan: DailyPlanRecord;
  preferences: GrowthPreferences;
  snapshots: AudienceSnapshotRecord[];
  onToggleItem: (itemId: string) => void;
  onUpdateActualGain: (gain: number) => void;
  onEditPreferences: () => void;
}

export function GrowthPlanView({
  planItems,
  dailyPlan,
  preferences,
  snapshots,
  onToggleItem,
  onUpdateActualGain,
  onEditPreferences,
}: GrowthPlanViewProps) {
  const [gainDraft, setGainDraft] = useState(String(dailyPlan.actualGain));
  const completedSet = new Set(dailyPlan.completedItemIds);
  const completedCount = planItems.filter((i) => completedSet.has(i.id)).length;
  const pct = planItems.length > 0 ? Math.round((completedCount / planItems.length) * 100) : 0;

  const chartData = [...snapshots]
    .reverse()
    .map((s) => ({
      date: new Date(s.capturedAtIso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      followers: s.followers,
      handle: `@${s.handle}`,
    }));

  const handleGainSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Math.max(0, Math.min(100000, Math.round(Number(gainDraft) || 0)));
    setGainDraft(String(numeric));
    onUpdateActualGain(numeric);
  };

  return (
    <div className="space-y-8">
      {/* Daily Target Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">
              Daily organic growth plan ({preferences.targetDailyFollowers} followers target)
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every recommendation is tailored to your {preferences.dailyMinutes}-minute daily cadence and {preferences.tone} voice. Complete these actions directly on each platform rather than using automated follow or like bots.
            </p>
          </div>
          <button
            type="button"
            onClick={onEditPreferences}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap self-start cursor-pointer"
          >
            Adjust preferences
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2 border-t border-slate-200">
          <div className="lg:col-span-2 space-y-2">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-slate-700">Today's checklist progress</span>
              <span className="font-mono tabular-nums text-slate-900 font-semibold">
                {completedCount} / {planItems.length} completed ({pct}%)
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-700 rounded-full transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-xs text-slate-500">
              Focus topics: {preferences.niches.length > 0 ? preferences.niches.join(', ') : 'General'} · Plan date {dailyPlan.dateKey}
            </p>
          </div>

          <form onSubmit={handleGainSubmit} className="space-y-1.5">
            <label htmlFor="actual-gain-input" className="block text-xs font-medium text-slate-700">
              Actual new followers gained today
            </label>
            <div className="flex gap-2">
              <input
                id="actual-gain-input"
                type="number"
                min={0}
                max={100000}
                value={gainDraft}
                onChange={(e) => setGainDraft(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-700 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Log gain
              </button>
            </div>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {dailyPlan.actualGain >= preferences.targetDailyFollowers
                ? `Daily goal reached (+${dailyPlan.actualGain} logged)`
                : `${Math.max(0, preferences.targetDailyFollowers - dailyPlan.actualGain)} remaining to daily target`}
            </p>
          </form>
        </div>
      </section>

      {/* Checklist Actions */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recommended daily actions</h3>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            ~{planItems.reduce((sum, i) => sum + i.estimatedMinutes, 0)} min total
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {planItems.map((item) => {
            const done = completedSet.has(item.id);
            return (
              <div
                key={item.id}
                className={`px-6 py-4 flex items-start gap-4 transition-colors ${
                  done ? 'bg-slate-50/70' : 'hover:bg-slate-50/50'
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={done}
                  aria-label={`Mark "${item.title}" ${done ? 'incomplete' : 'complete'}`}
                  onClick={() => onToggleItem(item.id)}
                  className={`mt-0.5 h-5 w-5 shrink-0 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                    done
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-white border-slate-300 hover:border-blue-700'
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : null}
                </button>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.estimatedMinutes} min</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.expectedReachImpact}</span>
                  </div>
                  <h4
                    className={`text-sm font-semibold ${
                      done ? 'text-slate-500 line-through' : 'text-slate-900'
                    }`}
                  >
                    {item.title}
                  </h4>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
                </div>
                {item.outboundUrl && item.outboundLabel ? (
                  <a
                    href={item.outboundUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="px-3 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 flex items-center gap-1"
                  >
                    {item.outboundLabel}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Historical Saved Snapshots */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Saved follower snapshots</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Track real fetched follower counts over time to verify organic progress
          </p>
        </div>

        {snapshots.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Save a snapshot from the Overview tab to begin tracking real follower history over time.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {chartData.length >= 2 ? (
              <div className="p-6 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="followers"
                      name="Followers"
                      stroke="#1d4ed8"
                      strokeWidth={2}
                      fill="#dbeafe"
                      fillOpacity={0.6}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Profile</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4 text-right">Followers</th>
                    <th className="py-3 px-4 text-right">Eng. rate</th>
                    <th className="py-3 px-6 text-right">Captured</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {snapshots.slice(0, 12).map((snap) => (
                    <tr key={snap.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6">
                        <span className="font-mono text-xs font-medium text-slate-900">
                          @{snap.handle}
                        </span>
                        <span className="text-xs text-slate-500 ml-2 capitalize">{snap.platform}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {snap.source === 'oauth' ? 'OAuth session' : 'Public API'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatCompactNumber(snap.followers)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {snap.engagementRate.toFixed(2)}%
                      </td>
                      <td className="py-3 px-6 text-right font-mono text-xs text-slate-500 whitespace-nowrap">
                        {formatRelativeDate(snap.capturedAtIso)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
