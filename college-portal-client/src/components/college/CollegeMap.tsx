import { useEffect, useRef, useState } from "react";
import type { AuditoriumDto, CollegeMapDto } from "../../types";

export interface PreviewRect {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

interface CollegeMapProps {
  map: CollegeMapDto;
  selectedId?: string | null;
  highlightIds?: string[];
  activeBuildingId?: string | null;
  activeFloor?: number | "none" | null;
  onSelect: (auditorium: AuditoriumDto) => void;
  previewRect?: PreviewRect | null;
  onMapClick?: (x: number, y: number) => void;
  onPreviewDrag?: (x: number, y: number) => void;
  /** Height cap of the scroll viewport, e.g. a tighter cap in form mode. */
  viewportClassName?: string;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
// Movement threshold (px) distinguishing a tap/click from a pan gesture.
const TAP_THRESHOLD = 8;

// Current zoom plus the translate that positions the scaled map inside the
// viewport. Translation is kept in CSS pixels of the unscaled viewport.
interface MapView {
  z: number;
  x: number;
  y: number;
}

export function CollegeMap({
  map,
  selectedId,
  highlightIds = [],
  activeBuildingId,
  activeFloor = null,
  onSelect,
  previewRect = null,
  onMapClick,
  onPreviewDrag,
  viewportClassName = "",
}: CollegeMapProps) {
  const aspect = map.mapWidth / map.mapHeight;
  const highlighted = new Set(highlightIds);
  const containerRef = useRef<HTMLDivElement>(null);
  const outerRef = useRef<HTMLDivElement>(null);

  // The map always fits the viewport at zoom = 1 (the viewport itself uses the
  // map's aspect ratio), so zooming only scales the map width. The offset is a
  // plain translate: that keeps the point under the cursor exactly in place
  // even while the map is smaller than the viewport, which scrolling over
  // content could never do.
  const [view, setView] = useState<MapView>({ z: 1, x: 0, y: 0 });
  const viewRef = useRef<MapView>(view);
  const [panning, setPanning] = useState(false);

  const dragState = useRef<{
    startX: number;
    startY: number;
    rectX: number;
    rectY: number;
  } | null>(null);
  const pendingTap = useRef<{ x: number; y: number } | null>(null);
  const pinchRef = useRef<{ dist: number } | null>(null);
  const mousePanRef = useRef<{
    id: number;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const touchPanRef = useRef<{ x: number; y: number } | null>(null);
  // A drag that pans the map must not also select or place an auditorium.
  const suppressClickRef = useRef(false);

  const applyView = (next: MapView) => {
    viewRef.current = next;
    setView(next);
  };

  // Pointer capture can fail for pointers that are already gone (or with
  // synthetic events), which must not break the gesture.
  const capturePointer = (pointerId: number, capture: boolean) => {
    const el = outerRef.current;
    if (!el) return;
    try {
      if (capture) el.setPointerCapture(pointerId);
      else if (el.hasPointerCapture(pointerId)) {
        el.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore: the pointer is no longer active
    }
  };

  // The map keeps its aspect ratio, so its untransformed size follows from the
  // rendered box divided by the current zoom.
  const baseSize = () => {
    const inner = containerRef.current;
    if (!inner) return null;
    const z = viewRef.current.z;
    const r = inner.getBoundingClientRect();
    return { width: r.width / z, height: r.height / z };
  };

  // Centre the map while it is smaller than the viewport, otherwise clamp the
  // offset so no empty gap appears at the edges.
  const constrain = (
    z: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): MapView => {
    const scaledW = width * z;
    const scaledH = height * z;
    return {
      z,
      x:
        scaledW <= width
          ? (width - scaledW) / 2
          : clamp(x, width - scaledW, 0),
      y:
        scaledH <= height
          ? (height - scaledH) / 2
          : clamp(y, height - scaledH, 0),
    };
  };

  // Zoom keeping the point under the cursor / pinch midpoint fixed.
  const zoomAt = (nextZoom: number, clientX: number, clientY: number) => {
    const inner = containerRef.current;
    if (!inner) return;
    const z = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    const current = viewRef.current;
    const rect = inner.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const width = rect.width / current.z;
    const height = rect.height / current.z;
    // Distance from the cursor to the map's top-left corner, measured in client
    // pixels. Using the map box itself (instead of the viewport's border box)
    // keeps the anchor exact even with fractional borders.
    const dx = clientX - rect.left;
    const dy = clientY - rect.top;
    const fx = dx / rect.width;
    const fy = dy / rect.height;
    applyView(
      constrain(
        z,
        dx + current.x - fx * width * z,
        dy + current.y - fy * height * z,
        width,
        height,
      ),
    );
  };

  const panBy = (dx: number, dy: number) => {
    const size = baseSize();
    if (!size) return false;
    const current = viewRef.current;
    const next = constrain(
      current.z,
      current.x + dx,
      current.y + dy,
      size.width,
      size.height,
    );
    if (next.x === current.x && next.y === current.y) return false;
    applyView(next);
    return true;
  };

  // Mouse / pen panning. Touch is handled by the touch listeners below so that
  // a single finger can both pan the map and place an auditorium.
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    suppressClickRef.current = false;
    mousePanRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const pan = mousePanRef.current;
    if (!pan || pan.id !== e.pointerId) return;
    if (!pan.moved) {
      if (Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < TAP_THRESHOLD) {
        return;
      }
      pan.moved = true;
      capturePointer(e.pointerId, true);
      setPanning(true);
      // Pan by the full distance already travelled so the map does not lag
      // behind the cursor by the threshold.
      panBy(e.clientX - pan.x, e.clientY - pan.y);
      pan.lastX = e.clientX;
      pan.lastY = e.clientY;
      return;
    }
    panBy(e.clientX - pan.lastX, e.clientY - pan.lastY);
    pan.lastX = e.clientX;
    pan.lastY = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const pan = mousePanRef.current;
    if (!pan || pan.id !== e.pointerId) return;
    mousePanRef.current = null;
    if (!pan.moved) return;
    suppressClickRef.current = true;
    setPanning(false);
    capturePointer(e.pointerId, false);
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    e.stopPropagation();
    e.preventDefault();
  };

  // Ctrl/Cmd + wheel (trackpad pinch) zooms around the cursor, a plain wheel
  // pans a zoomed map. Native, non-passive listeners so preventDefault really
  // stops the browser's own page zoom and scroll.
  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0025);
        zoomAt(viewRef.current.z * factor, e.clientX, e.clientY);
        return;
      }
      const step = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      if (panBy(-e.deltaX * step, -e.deltaY * step)) e.preventDefault();
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        touchPanRef.current = null;
        const [t1, t2] = [e.touches[0], e.touches[1]];
        pinchRef.current = {
          dist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY),
        };
        return;
      }
      pinchRef.current = null;
      const touch = e.touches[0];
      // Dragging the placement preview is handled by the rect itself.
      if ((e.target as Element | null)?.closest?.("[data-map-preview]")) {
        touchPanRef.current = null;
        return;
      }
      touchPanRef.current = touch
        ? { x: touch.clientX, y: touch.clientY }
        : null;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 && pinchRef.current) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(
          t2.clientX - t1.clientX,
          t2.clientY - t1.clientY,
        );
        const previous = pinchRef.current;
        pinchRef.current = { dist };
        if (previous.dist > 0 && dist > 0) {
          zoomAt(
            viewRef.current.z * (dist / previous.dist),
            (t1.clientX + t2.clientX) / 2,
            (t1.clientY + t2.clientY) / 2,
          );
        }
        return;
      }
      const touch = e.touches[0];
      const pan = touchPanRef.current;
      if (e.touches.length !== 1 || !touch || !pan) return;
      // Only swallow the gesture when the map actually moved, so a normal page
      // scroll still works while the map is at zoom = 1.
      if (panBy(touch.clientX - pan.x, touch.clientY - pan.y)) {
        e.preventDefault();
      }
      touchPanRef.current = { x: touch.clientX, y: touch.clientY };
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinchRef.current = null;
      if (e.touches.length === 0) {
        touchPanRef.current = null;
        return;
      }
      const touch = e.touches[0];
      touchPanRef.current = touch
        ? { x: touch.clientX, y: touch.clientY }
        : null;
    };

    outer.addEventListener("wheel", handleWheel, { passive: false });
    outer.addEventListener("touchstart", handleTouchStart, { passive: true });
    outer.addEventListener("touchmove", handleTouchMove, { passive: false });
    outer.addEventListener("touchend", handleTouchEnd, { passive: true });
    outer.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    return () => {
      outer.removeEventListener("wheel", handleWheel);
      outer.removeEventListener("touchstart", handleTouchStart);
      outer.removeEventListener("touchmove", handleTouchMove);
      outer.removeEventListener("touchend", handleTouchEnd);
      outer.removeEventListener("touchcancel", handleTouchEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the map inside the viewport when the column resizes (window resize,
  // layout breakpoint changes, the auditorium form opening, ...).
  useEffect(() => {
    const el = outerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const size = baseSize();
      if (!size) return;
      const current = viewRef.current;
      const next = constrain(
        current.z,
        current.x,
        current.y,
        size.width,
        size.height,
      );
      if (
        next.x !== current.x ||
        next.y !== current.y ||
        next.z !== current.z
      ) {
        applyView(next);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toMapCoords = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(((clientX - r.left) / r.width) * map.mapWidth),
      y: Math.round(((clientY - r.top) / r.height) * map.mapHeight),
    };
  };

  const handleBackgroundPointerDown = (e: React.PointerEvent) => {
    if (!onMapClick) return;
    // Placement happens on pointerup so that touch panning across the map
    // does not accidentally move the auditorium.
    pendingTap.current = { x: e.clientX, y: e.clientY };
  };

  const handleBackgroundPointerUp = (e: React.PointerEvent) => {
    const start = pendingTap.current;
    pendingTap.current = null;
    if (!onMapClick || !start) return;
    if (
      Math.abs(e.clientX - start.x) > TAP_THRESHOLD ||
      Math.abs(e.clientY - start.y) > TAP_THRESHOLD
    )
      return;
    const p = toMapCoords(e.clientX, e.clientY);
    if (p) onMapClick(p.x, p.y);
  };

  const handleBackgroundPointerCancel = () => {
    pendingTap.current = null;
  };

  const handlePreviewPointerDown = (e: React.PointerEvent) => {
    if (!previewRect || !onPreviewDrag) return;
    e.stopPropagation();
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // ignore: the pointer is no longer active
    }
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      rectX: previewRect.x,
      rectY: previewRect.y,
    };
  };

  const handlePreviewPointerMove = (e: React.PointerEvent) => {
    if (!dragState.current || !onPreviewDrag || !previewRect) return;
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx =
      ((e.clientX - dragState.current.startX) / r.width) * map.mapWidth;
    const dy =
      ((e.clientY - dragState.current.startY) / r.height) * map.mapHeight;
    const nx = clamp(
      dragState.current.rectX + dx,
      0,
      map.mapWidth - previewRect.width,
    );
    const ny = clamp(
      dragState.current.rectY + dy,
      0,
      map.mapHeight - previewRect.height,
    );
    onPreviewDrag(Math.round(nx), Math.round(ny));
  };

  const handlePreviewPointerUp = (e: React.PointerEvent) => {
    dragState.current = null;
    try {
      const el = e.currentTarget as Element;
      if (el.hasPointerCapture?.(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore: the pointer is no longer active
    }
  };

  return (
    <div
      ref={outerRef}
      className={`relative mx-auto select-none overflow-hidden rounded-2xl border border-dark-border bg-dark-surface ${viewportClassName}`}
      style={{
        // The viewport hugs the map and is capped by a share of the screen
        // height, so the whole map is visible at zoom = 1 without stretching.
        width: `min(100%, calc(var(--map-max-h, 72vh) * ${aspect}))`,
        aspectRatio: `${map.mapWidth} / ${map.mapHeight}`,
        touchAction: view.z > 1 ? "none" : "pan-y",
        cursor: view.z > 1 ? (panning ? "grabbing" : "grab") : undefined,
      }}
      onClickCapture={handleClickCapture}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div
        ref={containerRef}
        className="absolute left-0 top-0"
        style={{
          width: `calc(100% * ${view.z})`,
          aspectRatio: `${map.mapWidth} / ${map.mapHeight}`,
          transform: `translate3d(${view.x}px, ${view.y}px, 0)`,
          willChange: "transform",
        }}
      >
        <img
          src="/college-map.png"
          alt="Схема территории колледжа"
          className="absolute inset-0 h-full w-full select-none object-contain"
          draggable={false}
        />
        <svg
          viewBox={`0 0 ${map.mapWidth} ${map.mapHeight}`}
          className="absolute inset-0 h-full w-full"
          preserveAspectRatio="xMidYMid meet"
        >
          <rect
            width={map.mapWidth}
            height={map.mapHeight}
            fill="transparent"
            pointerEvents={onMapClick ? "all" : "none"}
            style={{ cursor: onMapClick ? "crosshair" : "default" }}
            onPointerDown={handleBackgroundPointerDown}
            onPointerUp={handleBackgroundPointerUp}
            onPointerCancel={handleBackgroundPointerCancel}
          />

          {map.auditoriums.map((a) => {
            const isSelected = a.id === selectedId;
            const isHighlighted = highlighted.has(a.id);
            const buildingMismatch =
              Boolean(activeBuildingId) && a.buildingId !== activeBuildingId;
            const floorMismatch =
              activeFloor != null &&
              (activeFloor === "none"
                ? a.floor != null
                : a.floor !== activeFloor);
            const dimmed = buildingMismatch || floorMismatch;

            const fill = isSelected
              ? "rgba(245, 158, 11, 0.65)"
              : isHighlighted
                ? "rgba(34, 197, 94, 0.6)"
                : "rgba(96, 165, 250, 0.3)";
            const stroke = isSelected
              ? "#f59e0b"
              : isHighlighted
                ? "#22c55e"
                : "#60a5fa";

            return (
              <g
                key={a.id}
                onClick={() => onSelect(a)}
                className="cursor-pointer"
                style={{
                  opacity: dimmed ? 0.08 : 1,
                  transition: "opacity 200ms",
                }}
              >
                <title>
                  {`Ауд. ${a.number}${a.displayName ? ` — ${a.displayName}` : ""} (${a.buildingName})`}
                </title>
                <rect
                  x={a.x}
                  y={a.y}
                  width={a.width}
                  height={a.height}
                  rx={8}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected || isHighlighted ? 6 : 3}
                />
                {a.width >= 90 && a.height >= 40 && (
                  <text
                    x={a.x + a.width / 2}
                    y={a.y + a.height / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={34}
                    fontWeight={700}
                    fill="#e5e7eb"
                    pointerEvents="none"
                  >
                    {a.number}
                  </text>
                )}
              </g>
            );
          })}

          {previewRect && (
            <g style={{ cursor: onPreviewDrag ? "move" : "default" }}>
              <rect
                x={previewRect.x}
                y={previewRect.y}
                width={previewRect.width}
                height={previewRect.height}
                rx={8}
                data-map-preview=""
                fill="rgba(245, 158, 11, 0.35)"
                stroke="#f59e0b"
                strokeWidth={6}
                strokeDasharray="16 10"
                style={{ touchAction: "none" }}
                onPointerDown={handlePreviewPointerDown}
                onPointerMove={handlePreviewPointerMove}
                onPointerUp={handlePreviewPointerUp}
              />
              {previewRect.label && (
                <text
                  x={previewRect.x + previewRect.width / 2}
                  y={previewRect.y + previewRect.height / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={34}
                  fontWeight={700}
                  fill="#fef3c7"
                  pointerEvents="none"
                >
                  {previewRect.label}
                </text>
              )}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
