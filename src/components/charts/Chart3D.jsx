import { Scene } from "../analysis/Scene.jsx";
import { shortNumber } from "../../services/chartDataService";
import { CHART_COLORS } from "./chartStyle";

/*
 * A "scatter3d" chart: one dot per row, turned with the mouse or arrow keys.
 * Like DatasetChart, it does no math. The points and their places come from
 * chartDataService.
 */
export function Chart3D({ spec, data, compact = false }) {
  const colors = new Map(data.series.map((series, index) => [series.key, CHART_COLORS[index % CHART_COLORS.length]]));
  const radius = compact ? 2.2 : data.points.length > 800 ? 3 : 4;
  const points = data.points.map((point) => ({ ...point, color: colors.get(point.key), radius }));
  const names = new Map(data.series.map((series) => [series.key, series.label]));

  return (
    <div className={`chart chart-3d${compact ? " is-compact" : ""}`}>
      <div className="chart-3d-stage">
        <Scene
          points={points}
          axes={data.axes}
          compact={compact}
          label={`${spec.title}, 3D scatter of ${spec.x}, ${spec.y} and ${spec.z}`}
          describe={(point) => ({
            title: spec.groupBy ? names.get(point.key) : `${spec.x}, ${spec.y}, ${spec.z}`,
            lines: [spec.x, spec.y, spec.z].map((column, axis) => `${column}: ${shortNumber(point.values[axis])}`),
          })}
        />
      </div>
      {!compact && spec.groupBy && (
        <div className="swatches chart-3d-legend">
          {data.series.map((series) => (
            <span key={series.key}>
              <span className="swatch" style={{ background: colors.get(series.key) }} aria-hidden="true" />
              {series.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
