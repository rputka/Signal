import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceDot,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatX, shortNumber, valueLabel } from "../../services/chartDataService";
import { Chart3D } from "./Chart3D.jsx";
import { CHART_COLORS, dateTicks, rangeColor } from "./chartStyle";

/*
 * Draws one chart with Recharts. It does no math: `spec` says what kind of
 * chart this is and `data` holds the points from chartDataService.
 *
 * `compact` is the small, axis-free picture on the Projects page.
 */
const COLORS = CHART_COLORS;
const HIGHLIGHT = "#e9a21b";
const INK = "#10211c";
const TICK = { fill: "#55645f", fontSize: 13 };
const GRID = "#d6ddda";

export function DatasetChart({ spec, data, compact = false }) {
  // Recharts only draws in 2D, so 3D charts have their own canvas.
  if (spec.type === "scatter3d") return <Chart3D spec={spec} data={data} compact={compact} />;

  const draw = { pie: drawPie, scatter: drawScatter, range: drawRange, line: drawLine }[spec.type] || drawBar;

  return (
    <div className="chart" role="img" aria-label={`${spec.title}, ${spec.type} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        {draw({ spec, data, compact })}
      </ResponsiveContainer>
    </div>
  );
}

const margin = (compact) => (compact ? { top: 6, right: 6, bottom: 6, left: 6 } : { top: 30, right: 0, bottom: 4, left: 4 });

// Pieces every chart with an x and y axis shares.
// `startsAtZero` keeps bar lengths honest: a bar cut off at the bottom would
// exaggerate differences.
function frame({ data, compact, isContinuous, startsAtZero }) {
  const ticks = dateTicks(data.points);

  return [
    !compact && <CartesianGrid key="grid" vertical={false} stroke={GRID} />,
    <XAxis
      key="x"
      dataKey="x"
      hide={compact}
      axisLine={false}
      tickLine={false}
      tick={ticks ? <DateTick format={ticks.format} /> : TICK}
      tickMargin={10}
      ticks={ticks?.values}
      interval={ticks ? 0 : "preserveStartEnd"}
      minTickGap={24}
      tickFormatter={formatX}
      scale={isContinuous ? "point" : "auto"}
    />,
    <YAxis
      key="y"
      hide={compact}
      orientation="right"
      axisLine={false}
      tickLine={false}
      tick={TICK}
      width={56}
      tickFormatter={shortNumber}
      tickCount={6}
      domain={startsAtZero ? [(min) => Math.min(0, min), "auto"] : ["auto", "auto"]}
    />,
    !compact && (
      <Tooltip
        key="tooltip"
        isAnimationActive={false}
        cursor={isContinuous ? { stroke: INK } : { fill: "rgba(16, 33, 28, 0.06)" }}
        content={<ChartTooltip />}
      />
    ),
    !compact && data.series.length > 1 && <Legend key="legend" verticalAlign="top" align="left" iconType="circle" />,
  ];
}

// Text categories read best as horizontal bars, with the value at the end.
function drawBar({ spec, data, compact }) {
  const isHistogram = spec.type === "histogram";
  const isText = !isHistogram && data.points.every((point) => typeof point.x === "string" && !/^\d{4}(-\d{2}|$)/.test(point.x));
  const isSingle = data.series.length === 1;

  if (isText && data.points.length <= 16) {
    const longest = Math.max(...data.points.map((point) => String(point.x).length));
    return (
      <BarChart data={data.points} layout="vertical" margin={{ ...margin(compact), right: 64 }}>
        <XAxis type="number" hide domain={[(min) => Math.min(0, min), "auto"]} />
        <YAxis
          type="category"
          dataKey="x"
          hide={compact}
          axisLine={false}
          tickLine={false}
          interval={0}
          width={Math.min(180, longest * 8 + 16)}
          tick={{ fill: INK, fontSize: 14 }}
        />
        {!compact && <Tooltip isAnimationActive={false} cursor={{ fill: "rgba(16, 33, 28, 0.06)" }} content={<ChartTooltip />} />}
        {!compact && !isSingle && <Legend verticalAlign="top" align="left" iconType="circle" />}
        {data.series.map((series, index) => (
          <Bar key={series.key} dataKey={series.key} name={series.label} fill={COLORS[index]} radius={3} maxBarSize={44} isAnimationActive={false}>
            {!compact && isSingle && <LabelList position="right" formatter={shortNumber} fill={INK} fontSize={14} />}
          </Bar>
        ))}
      </BarChart>
    );
  }

  return (
    <BarChart data={data.points} margin={margin(compact)} barCategoryGap={isHistogram ? 1 : "12%"}>
      {frame({ data, compact, startsAtZero: true })}
      {data.series.map((series, index) => (
        <Bar key={series.key} dataKey={series.key} name={series.label} fill={COLORS[index]} radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {/* The highest bar stands out, so the eye lands there first. */}
          {isSingle &&
            data.peak &&
            data.points.map((point, place) => <Cell key={point.x} fill={place === data.peak.index ? HIGHLIGHT : COLORS[0]} />)}
        </Bar>
      ))}
      {!compact && isSingle && data.peak && <PeakLabel peak={data.peak} />}
    </BarChart>
  );
}

// Date labels start at their point, so the first one is never cut off.
function DateTick({ x, y, payload, format }) {
  return (
    <text x={x} y={y + 10} fill={TICK.fill} fontSize={TICK.fontSize}>
      {format(payload.value)}
    </text>
  );
}

function drawLine({ data, compact }) {
  // A line breaks where a series has no data, instead of inventing a path
  // across the gap. Dots keep lone points visible.
  const hasGap = (key) => data.points.some((point) => point[key] === undefined);

  return (
    <LineChart data={data.points} margin={margin(compact)}>
      {frame({ data, compact, isContinuous: true })}
      {data.series.map((series, index) => (
        <Line
          key={series.key}
          dataKey={series.key}
          name={series.label}
          stroke={COLORS[index]}
          strokeWidth={data.points.length > 400 ? 1.25 : 2.25}
          dot={data.points.length === 1 || hasGap(series.key) ? { r: 2.5, fill: COLORS[index], strokeWidth: 0 } : false}
          isAnimationActive={false}
        />
      ))}
      {!compact && data.peak && <PeakLabel peak={data.peak} />}
    </LineChart>
  );
}

// Each bar spans low to high and is colored by its midpoint, cool to warm.
function drawRange({ data, compact }) {
  const middles = data.points.map((point) => (point.low + point.high) / 2);
  const lowest = Math.min(...middles);
  const spread = Math.max(...middles) - lowest || 1;

  // Drawn as plain lines: they stay sharp with a thousand or more bars.
  const shape = ({ x, y, width, height, payload }) => (
    <line
      x1={x + width / 2}
      x2={x + width / 2}
      y1={y}
      y2={y + Math.max(Math.abs(height), 1)}
      stroke={rangeColor(((payload.low + payload.high) / 2 - lowest) / spread)}
      strokeWidth={Math.max(width * 0.9, 1.1)}
    />
  );

  return (
    <BarChart data={data.points} margin={margin(compact)} barCategoryGap={0}>
      {frame({ data, compact })}
      <Bar dataKey={(point) => [point.low, point.high]} name="Range" shape={shape} isAnimationActive={false} />
      {!compact && data.peak && <PeakLabel peak={data.peak} />}
    </BarChart>
  );
}

function drawScatter({ spec, data, compact }) {
  return (
    <ScatterChart margin={margin(compact)}>
      {!compact && <CartesianGrid vertical={false} stroke={GRID} />}
      <XAxis
        type="number"
        dataKey="x"
        name={spec.x}
        hide={compact}
        axisLine={false}
        tickLine={false}
        tick={TICK}
        height={46}
        domain={["auto", "auto"]}
        tickFormatter={shortNumber}
        label={{ value: spec.x, position: "insideBottom", ...TICK }}
      />
      <YAxis
        type="number"
        dataKey="y"
        name={spec.y}
        hide={compact}
        orientation="right"
        axisLine={false}
        tickLine={false}
        tick={TICK}
        width={56}
        domain={["auto", "auto"]}
        tickFormatter={shortNumber}
      />
      {!compact && <Tooltip isAnimationActive={false} cursor={false} content={<ScatterTooltip spec={spec} />} />}
      {!compact && spec.groupBy && <Legend verticalAlign="top" align="left" iconType="circle" />}
      {data.series.map((series, index) => (
        <Scatter
          key={series.key}
          name={series.label}
          data={series.points}
          fill={COLORS[index]}
          fillOpacity={0.6}
          shape={<Dot />}
          isAnimationActive={false}
        />
      ))}
    </ScatterChart>
  );
}

function Dot({ cx, cy, fill, fillOpacity }) {
  return <circle cx={cx} cy={cy} r={3.5} fill={fill} fillOpacity={fillOpacity} />;
}

function drawPie({ data, compact }) {
  const slices = data.points.map((point, index) => ({
    name: formatX(point.x),
    value: point.total,
    fill: COLORS[index % COLORS.length],
  }));

  return (
    <PieChart>
      <Pie
        data={slices}
        dataKey="value"
        nameKey="name"
        innerRadius="46%"
        outerRadius={compact ? "94%" : "74%"}
        paddingAngle={1}
        isAnimationActive={false}
        label={compact ? false : ({ name, percent }) => `${name} ${Math.round(percent * 100)}%`}
      />
      {!compact && <Tooltip isAnimationActive={false} formatter={(value) => shortNumber(value)} />}
    </PieChart>
  );
}

// Marks and names the highest point.
function PeakLabel({ peak }) {
  return (
    <ReferenceDot
      x={peak.x}
      y={peak.value}
      r={3}
      fill={INK}
      stroke="none"
      ifOverflow="visible"
      label={<PeakText text={`${shortNumber(peak.value)}, ${formatX(peak.x)}`} />}
    />
  );
}

// Flips to the left near the right edge so the text is never cut off.
function PeakText({ viewBox, text }) {
  const chartWidth = document.querySelector(".chart-stage")?.clientWidth || 1000;
  const x = viewBox.x + viewBox.width / 2;
  const anchor = x > chartWidth - 180 ? "end" : x < 80 ? "start" : "middle";
  return (
    <text x={x} y={viewBox.y - 10} textAnchor={anchor} fill={INK} fontSize={13} fontWeight={600}>
      {text}
    </text>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="chart-tooltip">
      <strong>{formatX(label)}</strong>
      {payload.map((item) => (
        <span key={item.name}>
          {Array.isArray(item.value)
            ? `Low ${shortNumber(item.value[0])}, high ${shortNumber(item.value[1])}`
            : `${item.name}: ${shortNumber(item.value)}`}
        </span>
      ))}
    </div>
  );
}

function ScatterTooltip({ active, payload, spec }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className="chart-tooltip">
      <span>{`${spec.x}: ${shortNumber(point.x)}`}</span>
      <span>{`${valueLabel(spec)}: ${shortNumber(point.y)}`}</span>
    </div>
  );
}
