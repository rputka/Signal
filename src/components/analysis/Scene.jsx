import { useEffect, useRef, useState } from "react";

/*
 * A small 3D scatter drawn on a canvas, with no 3D library. Each dot has a
 * position from -1 to 1 on each axis. The camera turns around the center of
 * the box (drag or arrow keys) and moves closer (scroll or + and -). Dots are
 * drawn far to near, so nearer dots cover farther ones.
 */
const INK = "#10211c";
const SOFT = "#55645f";
const GRID = "#d6ddda";
const FLAG = "#c4401c";
const DISTANCE = 4;
const START = { yaw: -0.6, pitch: 0.35, zoom: 1 };

// Corners of the box and the 12 edges between them.
const CORNERS = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
const EDGES = CORNERS.flatMap((a, i) =>
  CORNERS.slice(i + 1)
    .filter((b) => a.filter((value, axis) => value !== b[axis]).length === 1)
    .map((b) => [a, b]),
);

// `compact` is the small picture on the Projects page: no labels, no controls.
export function Scene({ points, axes, flagged = null, label, describe, compact = false }) {
  const canvasRef = useRef(null);
  const projected = useRef([]);
  const drag = useRef(null);
  const [camera, setCamera] = useState(START);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hovered, setHovered] = useState(null);

  // Follow the size of the space the canvas is given.
  useEffect(() => {
    const canvas = canvasRef.current;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(canvas.parentElement);
    return () => observer.disconnect();
  }, []);

  // Scrolling zooms instead of moving the page. React's onWheel is passive,
  // so this listener is added directly.
  useEffect(() => {
    const canvas = canvasRef.current;
    const onWheel = (event) => {
      event.preventDefault();
      setCamera((current) => ({ ...current, zoom: clamp(current.zoom * Math.exp(-event.deltaY * 0.0015), 0.5, 4) }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const { width, height } = size;
    if (!width || !height) return;

    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const context = canvas.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const project = makeProjection(camera, width, height);

    // The box.
    context.lineWidth = 1;
    context.strokeStyle = GRID;
    for (const [a, b] of EDGES) line(context, project(a), project(b));

    // The three axes run from the same corner, each with its name at the end.
    const origin = [-1, -1, -1];
    context.strokeStyle = SOFT;
    context.lineWidth = 1.4;
    context.font = "600 13px 'Instrument Sans', system-ui, sans-serif";
    axes.forEach((axis, index) => {
      if (!axis.name || compact) return;
      const end = origin.map((value, place) => (place === index ? 1 : value));
      const from = project(origin);
      const to = project(end);
      line(context, from, to);

      context.fillStyle = INK;
      const away = project(end.map((value, place) => (place === index ? 1.18 : value * 1.08)));
      text(context, axis.name, away);
      context.fillStyle = SOFT;
      context.font = "12px 'Instrument Sans', system-ui, sans-serif";
      if (axis.low) text(context, axis.low, project(origin.map((value, place) => (place === index ? -1 : value * 1.1))));
      if (axis.high) text(context, axis.high, project(end.map((value, place) => (place === index ? 1 : value * 1.1))));
      context.font = "600 13px 'Instrument Sans', system-ui, sans-serif";
    });

    // The dots, far ones first.
    const placed = points.map((point) => ({ point, ...project(point.position) }));
    placed.sort((a, b) => a.depth - b.depth);
    for (const { point, x, y, scale } of placed) {
      const radius = point.radius * scale;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fillStyle = point.color;
      context.globalAlpha = 0.85;
      context.fill();
      context.globalAlpha = 1;
      context.lineWidth = 0.8;
      context.strokeStyle = "rgba(255, 255, 255, 0.9)";
      context.stroke();

      if (flagged?.has(point.row)) {
        context.beginPath();
        context.arc(x, y, radius + 3, 0, Math.PI * 2);
        context.lineWidth = 2;
        context.strokeStyle = FLAG;
        context.stroke();
      }
    }

    if (hovered) {
      const found = placed.find((item) => item.point.row === hovered.row);
      if (found) {
        context.beginPath();
        context.arc(found.x, found.y, found.point.radius * found.scale + 4, 0, Math.PI * 2);
        context.lineWidth = 2.5;
        context.strokeStyle = INK;
        context.stroke();
      }
    }

    // Kept for finding the dot under the pointer, nearest first.
    projected.current = placed.reverse();
  }, [points, axes, flagged, camera, size, hovered, compact]);

  function onPointerDown(event) {
    drag.current = { x: event.clientX, y: event.clientY, camera };
    event.currentTarget.setPointerCapture(event.pointerId);
    setHovered(null);
  }

  function onPointerMove(event) {
    if (drag.current) {
      const { x, y, camera: start } = drag.current;
      setCamera({
        ...start,
        yaw: start.yaw + (event.clientX - x) * 0.008,
        pitch: clamp(start.pitch + (event.clientY - y) * 0.008, -1.45, 1.45),
      });
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const found = projected.current.find((item) => Math.hypot(item.x - x, item.y - y) <= Math.max(item.point.radius * item.scale, 5) + 2);
    // Only re-render when the dot under the pointer changes.
    setHovered((current) =>
      found ? (current?.row === found.point.row ? current : { row: found.point.row, x: found.x, y: found.y, point: found.point }) : null,
    );
  }

  function onKeyDown(event) {
    const turns = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] };
    if (turns[event.key]) {
      event.preventDefault();
      const [yaw, pitch] = turns[event.key];
      setCamera((current) => ({ ...current, yaw: current.yaw + yaw, pitch: clamp(current.pitch + pitch, -1.45, 1.45) }));
    } else if (event.key === "+" || event.key === "=" || event.key === "-") {
      const factor = event.key === "-" ? 1 / 1.15 : 1.15;
      setCamera((current) => ({ ...current, zoom: clamp(current.zoom * factor, 0.5, 4) }));
    }
  }

  const tip = hovered && describe(hovered.point);

  return (
    <div className="scene">
      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
        role="img"
        aria-label={label}
        tabIndex={compact ? -1 : 0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => !drag.current && setHovered(null)}
        onKeyDown={onKeyDown}
      />
      {tip && (
        <div
          className="chart-tooltip scene-tooltip"
          style={{ left: hovered.x, top: hovered.y, transform: `translate(${hovered.x > size.width / 2 ? "calc(-100% - 14px)" : "14px"}, -50%)` }}
        >
          <strong>{tip.title}</strong>
          {tip.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      )}
      {!compact && (
        <button type="button" className="button button-quiet scene-reset" onClick={() => setCamera(START)}>
          Reset view
        </button>
      )}
    </div>
  );
}

// Turns a point in the box into a place on screen, with a little perspective.
function makeProjection({ yaw, pitch, zoom }, width, height) {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const unit = Math.min(width, height) * 0.25 * zoom;

  return ([x, y, z]) => {
    const x1 = x * cosYaw + z * sinYaw;
    const z1 = -x * sinYaw + z * cosYaw;
    const y2 = y * cosPitch - z1 * sinPitch;
    const z2 = y * sinPitch + z1 * cosPitch;
    const scale = DISTANCE / (DISTANCE - z2);
    return { x: width / 2 + x1 * unit * scale, y: height / 2 - y2 * unit * scale, depth: z2, scale };
  };
}

function line(context, a, b) {
  context.beginPath();
  context.moveTo(a.x, a.y);
  context.lineTo(b.x, b.y);
  context.stroke();
}

function text(context, value, { x, y }) {
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(value, x, y);
}

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}
