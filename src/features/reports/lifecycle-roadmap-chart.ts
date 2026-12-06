import type { LifecycleRoadmapRow } from '../../sources/lifecycle-roadmap';

function midnight(day?: string): number | undefined {
  return day ? Date.parse(day + 'T00:00:00Z') : undefined;
}

/** Plot the calendar days already resolved by the same reader as the fact sheet. */
export function plotLifecycleRoadmap(rows: readonly LifecycleRoadmapRow[]) {
  const dates = rows.map(row => ({ start: midnight(row.start.day), end: midnight(row.end.day) }));
  let first = Infinity;
  let last = -Infinity;
  for (const { start, end } of dates) {
    first = Math.min(first, start ?? Infinity, end ?? Infinity);
    last = Math.max(last, start ?? -Infinity, end ?? -Infinity);
  }
  if (!Number.isFinite(first)) return;
  const span = last - first;
  const x = (time: number) => span ? 2 + 96 * (time - first) / span : 50;
  const bands = dates.map(({ start, end }) => start !== undefined && end !== undefined && start < end
    ? { range: { left: x(start), width: x(end) - x(start) }, points: [] }
    : { points: [...new Set([start, end])].flatMap(time => time === undefined ? [] : [x(time)]) });
  return { first: new Date(first).toISOString().slice(0, 10), last: new Date(last).toISOString().slice(0, 10), bands };
}
