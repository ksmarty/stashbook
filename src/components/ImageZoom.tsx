import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { ProductImage } from './ProductImage';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

type View = { scale: number; x: number; y: number };
type Point = { x: number; y: number };
type Pinch = {
  distance: number;
  scale: number;
  originX: number;
  originY: number;
  midX: number;
  midY: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

type ImageZoomProps = {
  src: string;
  alt: string;
  onClose: () => void;
};

export function ImageZoom({ src, alt, onClose }: ImageZoomProps) {
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const viewRef = useRef<View>(view);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const pointersRef = useRef<Map<number, Point>>(new Map());
  const pinchRef = useRef<Pinch | null>(null);
  const dragRef = useRef<{ id: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const lastTapRef = useRef<{ at: number; x: number; y: number } | null>(null);

  const clampView = useCallback((next: View): View => {
    const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE);
    if (scale === 1) return { scale: 1, x: 0, y: 0 };

    const stage = stageRef.current;
    if (!stage) return { scale, x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    const image = imageRef.current;
    let width = rect.width;
    let height = rect.height;
    if (image && image.naturalWidth > 0 && image.naturalHeight > 0) {
      const fit = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
      width = image.naturalWidth * fit;
      height = image.naturalHeight * fit;
    }
    const maxX = Math.max(0, (width * scale - rect.width) / 2);
    const maxY = Math.max(0, (height * scale - rect.height) / 2);
    return { scale, x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) };
  }, []);

  const applyView = useCallback(
    (next: View) => {
      const clamped = clampView(next);
      viewRef.current = clamped;
      setView(clamped);
    },
    [clampView],
  );

  const zoomAt = useCallback(
    (clientX: number, clientY: number, targetScale: number) => {
      const stage = stageRef.current;
      const current = viewRef.current;
      if (!stage) return;
      const nextScale = clamp(targetScale, MIN_SCALE, MAX_SCALE);
      if (nextScale === 1) {
        applyView({ scale: 1, x: 0, y: 0 });
        return;
      }
      const rect = stage.getBoundingClientRect();
      const pointX = clientX - rect.left - rect.width / 2;
      const pointY = clientY - rect.top - rect.height / 2;
      const ratio = nextScale / current.scale;
      applyView({
        scale: nextScale,
        x: pointX - (pointX - current.x) * ratio,
        y: pointY - (pointY - current.y) * ratio,
      });
    },
    [applyView],
  );

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === '+' || event.key === '=') {
        const stage = stageRef.current;
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, viewRef.current.scale * 1.35);
      }
      if (event.key === '-') {
        const stage = stageRef.current;
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, viewRef.current.scale / 1.35);
      }
      if (event.key === '0') {
        applyView({ scale: 1, x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const stage = stageRef.current;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomAt(event.clientX, event.clientY, viewRef.current.scale * factor);
    };
    stage?.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      stage?.removeEventListener('wheel', handleWheel);
      document.body.style.overflow = previousOverflow;
    };
  }, [applyView, onClose, zoomAt]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 1) {
      const current = viewRef.current;
      dragRef.current = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: current.x,
        originY: current.y,
        moved: false,
      };
    } else if (pointersRef.current.size === 2) {
      dragRef.current = null;
      const [first, second] = [...pointersRef.current.values()];
      if (!first || !second) return;
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const mid = midpoint(first, second);
      pinchRef.current = {
        distance: Math.max(1, distance(first, second)),
        scale: viewRef.current.scale,
        originX: viewRef.current.x,
        originY: viewRef.current.y,
        midX: mid.x - rect.left - rect.width / 2,
        midY: mid.y - rect.top - rect.height / 2,
      };
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [first, second] = [...pointersRef.current.values()];
      if (!first || !second) return;
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const pinch = pinchRef.current;
      const mid = midpoint(first, second);
      const midX = mid.x - rect.left - rect.width / 2;
      const midY = mid.y - rect.top - rect.height / 2;
      const nextScale = pinch.scale * (distance(first, second) / pinch.distance);
      const ratio = nextScale / pinch.scale;
      applyView({
        scale: nextScale,
        x: midX - (pinch.midX - pinch.originX) * ratio,
        y: midY - (pinch.midY - pinch.originY) * ratio,
      });
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (viewRef.current.scale > 1) {
      applyView({ scale: viewRef.current.scale, x: drag.originX + dx, y: drag.originY + dy });
    }
  };

  const finishPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const point = pointersRef.current.get(event.pointerId);
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;

    const drag = dragRef.current;
    const wasTap = event.type === 'pointerup' && drag?.id === event.pointerId && !drag.moved && event.button === 0;
    dragRef.current = null;

    if (pointersRef.current.size === 1) {
      const [remainingId, remainingPoint] = [...pointersRef.current.entries()][0] ?? [];
      if (remainingId !== undefined && remainingPoint) {
        dragRef.current = {
          id: remainingId,
          startX: remainingPoint.x,
          startY: remainingPoint.y,
          originX: viewRef.current.x,
          originY: viewRef.current.y,
          moved: true,
        };
      }
    }

    if (!wasTap || !point) return;
    const now = Date.now();
    const last = lastTapRef.current;
    if (last && now - last.at < 320 && Math.hypot(last.x - point.x, last.y - point.y) < 32) {
      lastTapRef.current = null;
      const current = viewRef.current;
      if (current.scale > 1) applyView({ scale: 1, x: 0, y: 0 });
      else zoomAt(point.x, point.y, DOUBLE_TAP_SCALE);
    } else {
      lastTapRef.current = { at: now, x: point.x, y: point.y };
    }
  };

  const zoomAtCenter = (targetScale: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, targetScale);
  };

  return createPortal(
    <div
      className="image-zoom-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Zoomed image: ${alt}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="image-zoom-topbar">
        <p className="image-zoom-caption">{alt}</p>
        <button type="button" className="icon-btn image-zoom-close" aria-label="Close zoomed image" onClick={onClose} autoFocus>
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div
        ref={stageRef}
        className="image-zoom-stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
      >
        <img
          ref={imageRef}
          className="image-zoom-img"
          src={src}
          alt={alt}
          draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        />
      </div>

      <div className="image-zoom-controls" role="group" aria-label="Image zoom controls">
        <button
          type="button"
          className="icon-btn image-zoom-control"
          aria-label="Zoom out"
          disabled={view.scale <= MIN_SCALE}
          onClick={() => zoomAtCenter(view.scale / 1.4)}
        >
          <ZoomOut size={18} aria-hidden="true" />
        </button>
        <span className="image-zoom-level" aria-live="polite">
          {Math.round(view.scale * 100)}%
        </span>
        <button
          type="button"
          className="icon-btn image-zoom-control"
          aria-label="Zoom in"
          disabled={view.scale >= MAX_SCALE}
          onClick={() => zoomAtCenter(view.scale * 1.4)}
        >
          <ZoomIn size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn image-zoom-control"
          aria-label="Reset zoom"
          disabled={view.scale <= MIN_SCALE}
          onClick={() => applyView({ scale: 1, x: 0, y: 0 })}
        >
          <RotateCcw size={18} aria-hidden="true" />
        </button>
      </div>
    </div>,
    document.body,
  );
}

type ZoomableImageProps = {
  src: string;
  zoomSrc?: string;
  alt: string;
  eager?: boolean;
};

export function ZoomableImage({ src, zoomSrc, alt, eager = false }: ZoomableImageProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="image-zoom-trigger" onClick={() => setOpen(true)} aria-label={`Zoom image: ${alt}`}>
        <ProductImage src={src} alt={alt} eager={eager} />
        <span className="image-zoom-badge" aria-hidden="true">
          <Maximize2 size={14} />
        </span>
      </button>
      {open && <ImageZoom src={zoomSrc ?? src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}
