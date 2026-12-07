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
