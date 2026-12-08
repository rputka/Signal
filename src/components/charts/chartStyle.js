// Small helpers for how charts look. No React and no data math.

// One color per series, in order. Shared by every chart, 2D and 3D.
export const CHART_COLORS = ["#0d5c4b", "#e9a21b", "#6f9bd1", "#c4401c", "#10211c", "#68aa80", "#8d6fb0", "#7d8b86"];

// Cool to warm. `position` runs from 0 (lowest) to 1 (highest).
const RAMP = ["#123f5c", "#17756f", "#68aa80", "#e5c04d", "#ea8a1f", "#c4401c"];

export function rangeColor(position) {
  const place = Math.min(Math.max(position, 0), 1) * (RAMP.length - 1);
  const index = Math.min(Math.floor(place), RAMP.length - 2);
  const mix = place - index;

  const channel = (start) => {
    const from = parseInt(RAMP[index].slice(start, start + 2), 16);
    const to = parseInt(RAMP[index + 1].slice(start, start + 2), 16);
    return Math.round(from + (to - from) * mix);
  };
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`;
}

// Picks tidy labels for a date axis: one per year over long spans, otherwise
// one per month. Returns null when x is not a list of dates.
export function dateTicks(points) {
  const dates = points.map((point) => point.x);
  if (dates.length < 13 || !dates.every((date) => /^\d{4}-\d{2}/.test(String(date)))) return null;

  const firstOf = (length) => dates.filter((date, index) => index === 0 || date.slice(0, length) !== dates[index - 1].slice(0, length));

  const years = firstOf(4);
  if (years.length > 2) {
    const step = Math.ceil(years.length / 12);
    return { values: years.filter((_, index) => index % step === 0), format: (date) => date.slice(0, 4) };
  }

  const months = firstOf(7);
  if (months.length < 3) return null;
  const step = Math.ceil(months.length / 12);
  return {
    values: months.filter((_, index) => index % step === 0),
    format: (date) =>
      new Date(`${date.slice(0, 7)}-01T00:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
  };
}
