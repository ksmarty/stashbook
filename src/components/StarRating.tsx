import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Star } from 'lucide-react';

type StarRatingProps = {
  value: number;
  onChange?: (value: number) => void;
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
  return Math.min(5, Math.max(0.5, Math.ceil(raw * 2) / 2));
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
  const display = hover ?? value;
  const interactive = typeof onChange === 'function';

  const stars = Array.from({ length: 5 }, (_, index) => {
    const starNumber = index + 1;
    const fill = display >= starNumber ? 100 : display >= starNumber - 0.5 ? 50 : 0;
    return <StarGlyph key={starNumber} fill={fill} size={size} />;
  });

  if (!interactive) {
    const readable = value > 0 ? `${value} out of 5 stars` : 'Unrated';
    return (
      <span className="star-rating-display" role="img" aria-label={`${label}: ${readable}`}>
        <span className="star-row">{stars}</span>
        {showValue && <span className="star-value">{value > 0 ? value.toFixed(1) : '—'}</span>}
      </span>
    );
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = value <= 0 ? 0.5 : clampHalf(value + 0.5);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = clampHalf(value - 0.5);
    else if (event.key === 'Home') next = 0.5;
    else if (event.key === 'End') next = 5;
    else if (event.key === 'Delete' || event.key === 'Backspace' || event.key === '0') next = 0;
    if (next !== null) {
      event.preventDefault();
      onChange(clampHalf(next));
    }
  };

  return (
    <div className="star-input-wrap">
      <div
        ref={sliderRef}
        className="star-input"
        role="slider"
        tabIndex={0}
        aria-label={`${label}. Use arrow keys to change by half a star.`}
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={value}
        aria-valuetext={value > 0 ? `${value} out of 5 stars` : 'Unrated'}
        onClick={(event) => {
          // Keyboard-generated clicks (Enter/Space) carry clientX 0 and would
          // otherwise jump the rating to 0.5. Arrow/Home/End keys handle input.
          if (event.detail === 0) return;
          onChange(valueFromPointer(event.currentTarget, event.clientX));
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') setHover(valueFromPointer(event.currentTarget, event.clientX));
        }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={handleKeyDown}
      >
        {stars}
      </div>
      <span className="star-input-readout" aria-hidden="true">
        {value > 0 ? `${value.toFixed(1).replace(/\.0$/, '')} / 5` : 'Not rated'}
      </span>
    </div>
  );
}
