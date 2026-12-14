'use client';

import { useState } from 'react';

interface StarRatingProps {
  value: number;
  count?: number;
  interactive?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onChange?: (score: number) => void;
}

export function StarRating({
  value,
  count,
  interactive = false,
  size = 'md',
  onChange,
}: StarRatingProps) {
  const [hoverScore, setHoverScore] = useState<number | null>(null);
  const displayValue = hoverScore ?? value;

  const px = size === 'sm' ? 14 : size === 'lg' ? 26 : 18;

  return (
    <div className="inline-flex items-center gap-1.5">
      <div
        className="inline-flex items-center gap-0.5"
        onMouseLeave={() => interactive && setHoverScore(null)}
        role={interactive ? 'radiogroup' : undefined}
        aria-label="Star rating"
      >
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const fill =
            displayValue >= starIndex
              ? 'full'
              : displayValue >= starIndex - 0.5
                ? 'half'
                : 'empty';

          return (
            <div
              key={starIndex}
              className={`relative ${interactive ? 'cursor-pointer transition-transform hover:scale-110' : ''}`}
              style={{ width: px, height: px }}
            >
              <svg width={px} height={px} viewBox="0 0 24 24" className="block">
                <defs>
                  <linearGradient id={`half-${starIndex}-${size}`}>
                    <stop offset="50%" stopColor="#e8a838" />
                    <stop offset="50%" stopColor="rgba(255,255,255,0.16)" />
                  </linearGradient>
                </defs>
                <path
                  d="M12 2.4l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.3l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"
                  fill={
                    fill === 'full'
                      ? '#e8a838'
                      : fill === 'half'
                        ? `url(#half-${starIndex}-${size})`
                        : 'rgba(255,255,255,0.16)'
                  }
                />
              </svg>

              {interactive && (
                <>
                  <button
                    type="button"
                    aria-label={`Rate ${starIndex - 0.5} stars`}
                    className="absolute inset-y-0 left-0 w-1/2 bg-transparent"
                    onMouseEnter={() => setHoverScore(starIndex - 0.5)}
                    onClick={() => onChange?.(starIndex - 0.5)}
                  />
                  <button
                    type="button"
                    aria-label={`Rate ${starIndex} stars`}
                    className="absolute inset-y-0 right-0 w-1/2 bg-transparent"
                    onMouseEnter={() => setHoverScore(starIndex)}
                    onClick={() => onChange?.(starIndex)}
                  />
                </>
              )}
            </div>
          );
        })}
      </div>

      <span className="font-mono text-xs font-medium text-[#c4c1ba]">
        {displayValue > 0 ? displayValue.toFixed(1) : 'New'}
      </span>
      {typeof count === 'number' && count > 0 && (
        <span className="text-xs text-zinc-500">({count})</span>
      )}
    </div>
  );
}
