import type { PortfolioRow } from '../../sources/portfolio-report';

export const portfolioPlot = { width: 600, height: 300, left: 78, right: 530, top: 22, bottom: 257 };

function axis(values: Iterable<number>, first: number, last: number) {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const span = max - min;
  const magnitude = Math.max(Math.abs(min), Math.abs(max));
  const position = (value: number) => {
    if (!span) return (first + last) / 2;
    // Scale before subtracting when a finite negative minimum and positive maximum would overflow.
    const fraction = Number.isFinite(span) ? (value - min) / span
      : (value / magnitude - min / magnitude) / (max / magnitude - min / magnitude);
    return first + fraction * (last - first);
  };
  const ticks = (span ? [min, max] : [min]).map(value => ({ value, at: position(value), label: tickLabel(value) }));
  return { ticks, position };
}

export function plotPortfolio(rows: readonly PortfolioRow[]) {
  if (!rows.length) return;
  const { left, right, top, bottom } = portfolioPlot;
  const x = axis(rows.map(row => row.x.value), left, right);
  const y = axis(rows.map(row => row.y.value), bottom, top);
  const marks = new Map<string, { id: string; x: number; y: number; rows: PortfolioRow[] }>();
  for (const row of rows) {
    const id = JSON.stringify([row.x.value, row.y.value]);
    const mark = marks.get(id);
    if (mark) mark.rows.push(row);
    else marks.set(id, { id, x: x.position(row.x.value), y: y.position(row.y.value), rows: [row] });
  }
  return { ...portfolioPlot, xTicks: x.ticks, yTicks: y.ticks, marks: [...marks.values()] };
}

function tickLabel(value: number): string {
  const magnitude = Math.abs(value);
  return magnitude >= 1e6 || (magnitude > 0 && magnitude < 0.001) ? value.toExponential(3) : String(value);
}
