import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Star } from 'lucide-react';

type StarRatingProps = {
  value: number | null;
  onChange?: (value: number | null) => void;
  size?: number;
  label?: string;
  showValue?: boolean;
};

function clampHalf(value: number): number {
  return Math.min(5, Math.max(0, Math.round(value * 2) / 2));
}

function valueFromPointer(element: HTMLElement, clientX: number): number {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0) return 0.5;
  const ratio = (clientX - rect.left) / rect.width;
  const raw = ratio * 5;
  return Math.min(5, Math.max(0, Math.round(raw * 2) / 2));
}

function StarGlyph({ fill, size }: { fill: number; size: number }) {
  return (
    <span className="star-glyph" style={{ width: size, height: size }} aria-hidden="true">
      <Star size={size} className="star-outline" strokeWidth={1.6} />
      <span className="star-fill" style={{ width: `${fill}%` }}>
        <Star size={size} className="star-solid" fill="currentColor" strokeWidth={1.6} />
      </span>
    </span>
  );
}

export function StarRating({ value, onChange, size = 22, label = 'Rating', showValue = false }: StarRatingProps) {
  const [hover, setHover] = useState<number | null>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const dragPointerRef = useRef<number | null>(null);
  const display = hover ?? value ?? 0;
  const interactive = typeof onChange === 'function';

  const stars = Array.from({ length: 5 }, (_, index) => {
    const starNumber = index + 1;
    const fill = display >= starNumber ? 100 : display >= starNumber - 0.5 ? 50 : 0;
    return <StarGlyph key={starNumber} fill={fill} size={size} />;
  });

  if (!interactive) {
    const readable = value === null ? 'Unrated' : `${value} out of 5 stars`;
    return (
      <span className="star-rating-display" role="img" aria-label={`${label}: ${readable}`}>
        <span className="star-row">{stars}</span>
        {showValue && <span className="star-value">{value === null ? '—' : value.toFixed(1)}</span>}
      </span>
    );
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null | undefined;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      next = value === null ? 0.5 : clampHalf(value + 0.5);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      next = value === null ? 0 : clampHalf(value - 0.5);
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = 5;
    } else if (event.key === '0') {
      next = 0;
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      next = null;
    }
    if (next !== undefined) {
      event.preventDefault();
      onChange(next);
    }
  };

  const applyPointer = (element: HTMLElement, clientX: number) => {
    onChange(valueFromPointer(element, clientX));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    draggingRef.current = true;
    dragPointerRef.current = event.pointerId;
    setHover(null);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is an enhancement; dragging still works without it.
    }
    applyPointer(event.currentTarget, event.clientX);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) {
      if (dragPointerRef.current !== event.pointerId) return;
      applyPointer(event.currentTarget, event.clientX);
      return;
    }
    if (event.pointerType === 'mouse') {
      setHover(valueFromPointer(event.currentTarget, event.clientX));
    }
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>, commit: boolean) => {
    if (!draggingRef.current || dragPointerRef.current !== event.pointerId) return;
    draggingRef.current = false;
    dragPointerRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // A browser-managed cancel may have released capture already.
    }
    if (commit) applyPointer(event.currentTarget, event.clientX);
  };

  return (
    <div className="star-input-wrap">
      <div
        ref={sliderRef}
        className="star-input"
        role="slider"
        tabIndex={0}
        aria-label={`${label}. Swipe across the stars or use arrow keys to change by half a star. Press Home for zero stars or Delete to clear the rating.`}
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={value ?? 0}
        aria-valuetext={value === null ? 'Unrated' : `${value} out of 5 stars`}
        onClick={(event) => {
          // A click that follows a drag would only repeat the pointer-up value.
          // Keyboard-generated clicks (Enter/Space) carry detail 0 and would
          // otherwise jump the rating; arrows, Home, End, 0 and Delete handle keys.
          if (event.detail === 0 || draggingRef.current) return;
          applyPointer(event.currentTarget, event.clientX);
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => finishDrag(event, true)}
        onPointerCancel={(event) => finishDrag(event, false)}
        onPointerLeave={() => {
          if (!draggingRef.current) setHover(null);
        }}
        onKeyDown={handleKeyDown}
      >
        {stars}
      </div>
      <span className="star-input-readout" aria-hidden="true">
        {value === null ? 'Not rated' : `${value.toFixed(1).replace(/\.0$/, '')} / 5`}
      </span>
    </div>
  );
}
