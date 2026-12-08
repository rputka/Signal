import { formatX } from "../../services/chartDataService";

// One table cell's value, formatted for its column type.
export function Cell({ value, type }) {
  if (value === null || value === undefined) return <span className="blank">blank</span>;
  if (type === "date") return formatX(value);
  if (type === "number") return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return String(value);
}
