// Small line icons that take the color of the text around them. They are always
// next to a label or inside a button with an aria-label, so screen readers skip them.
const PATHS = {
  send: "M10 16V4M5 9l5-5 5 5",
  plus: "M10 4v12M4 10h12",
  file: "M5 3h7l3 3v11H5zM12 3v3h3",
  check: "M4.5 10.5l3.5 3.5 7.5-8",
  chart: "M4 12v4M8 7v7M12 4v8M16 8v6",
  table: "M3 4h14v12H3zM3 8.5h14M8.5 4v12",
  ideas: "M3 3h14v6H3zM3 12h6v5H3zM12 12h5v5h-5z",
  save: "M6 3h8v14l-4-3.4L6 17z",
  trash: "M4 6h12M8 6V4h4v2M6 6l.7 11h6.6L14 6",
  cube: "M10 2.5l6.5 3.75v7.5L10 17.5l-6.5-3.75v-7.5zM10 10l6.5-3.75M10 10v7.5M10 10L3.5 6.25",
  flag: "M5 17V3M5 3.5h9.5l-2.2 3.5 2.2 3.5H5",
  report: "M5 2.5h10v15H5zM8 6.5h4M8 9.5h4M8 12.5h2.5",
  evidence: "M8.5 3a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11zM12.4 12.4L17 17",
  close: "M5 5l10 10M15 5L5 15",
  print: "M6 7.5V3h8v4.5M6 14H3.5V7.5h13V14H14M6 11.5h8V17H6z",
  stats: "M14.5 4h-9l5 6-5 6h9",
};

export function Icon({ name, size = 20 }) {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
