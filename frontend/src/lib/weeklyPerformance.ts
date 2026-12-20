import type { WeeklyPick, WeeklyPerformance } from './api';

export const horizons = [1, 4, 12] as const;

export function periodResult(performance: WeeklyPerformance | undefined, weeks: typeof horizons[number]) {
  return performance?.returns.find(r => r.weeks === weeks);
}

export function summarizePicks(items: WeeklyPick[]) {
  const picks = items.filter(item => item.rank !== null);
  const summaries = horizons.map(weeks => {
    const results = picks.map(item => periodResult(item.performance, weeks));
    const values = results.flatMap(r => r?.status === 'ready' && r.percent != null ? [r.percent] : []);
    return {
      weeks, date: results.find(Boolean)?.date,
      average: values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null,
      count: values.length, positive: values.filter(v => v > 0).length,
      pending: results.some(r => r?.status === 'pending'),
    };
  });
  return { picks, summaries };
}
