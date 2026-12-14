'use client';

import { useState } from 'react';
import type { ShowcaseMovie } from '@/lib/catalog';

interface MoviePosterProps {
  movie: ShowcaseMovie;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function MoviePoster({ movie, size = 'md', className = '' }: MoviePosterProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const sizeClasses = {
    sm: 'w-14 h-20 rounded-md',
    md: 'w-24 h-36 rounded-lg',
    lg: 'w-40 h-60 rounded-xl',
  }[size];

  const tmdbSize = size === 'lg' ? 'w500' : 'w342';
  const posterSrc =
    movie.poster_url ||
    (movie.tmdb_id ? `/api/movies/poster/${movie.tmdb_id}?size=${tmdbSize}` : null);

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden border border-white/10 p-2.5 select-none ${sizeClasses} ${className}`}
      style={{
        background: `linear-gradient(165deg, ${movie.accentFrom} 0%, #111114 68%, ${movie.accentTo}99 100%)`,
      }}
    >
      {/* Stylized fallback artwork (visible while poster loads or if offline) */}
      <div className="pointer-events-none absolute inset-0 opacity-25">
        {movie.reelTheme === 'kubrick' && (
          <svg viewBox="0 0 120 180" className="h-full w-full">
            <circle cx="60" cy="64" r="34" fill="none" stroke="#e8a838" strokeWidth="1" />
            <rect x="49" y="34" width="22" height="60" fill="#09090b" stroke="#fff" strokeOpacity="0.25" />
            <circle cx="60" cy="118" r="7" fill="#d9463e" />
          </svg>
        )}
        {movie.reelTheme === 'matrix' && (
          <svg viewBox="0 0 120 180" className="h-full w-full">
            {[24, 48, 72, 96].map((x, idx) => (
              <line
                key={x}
                x1={x}
                y1={14 + idx * 8}
                x2={x}
                y2={146 - idx * 8}
                stroke="#38d9a9"
                strokeWidth="1.5"
                strokeDasharray="5 7"
              />
            ))}
          </svg>
        )}
        {movie.reelTheme === 'noir' && (
          <svg viewBox="0 0 120 180" className="h-full w-full">
            <polygon points="14,158 60,54 106,158" fill="none" stroke="#f5f2eb" strokeWidth="1" strokeOpacity="0.5" />
            <circle cx="84" cy="48" r="14" fill="#e8a838" opacity="0.4" />
          </svg>
        )}
        {movie.reelTheme === 'jurassic' && (
          <svg viewBox="0 0 120 180" className="h-full w-full">
            <circle cx="60" cy="76" r="32" fill="none" stroke="#e8a838" strokeWidth="1.4" />
            <circle cx="60" cy="76" r="18" fill="none" stroke="#e8a838" strokeWidth="0.9" strokeDasharray="3 4" />
          </svg>
        )}
        {movie.reelTheme === 'jaws' && (
          <svg viewBox="0 0 120 180" className="h-full w-full">
            <path d="M0 105 Q30 95 60 105 T120 105" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
            <polygon points="56,104 68,68 78,104" fill="#09090b" stroke="#94a3b8" strokeWidth="1" />
          </svg>
        )}
        {movie.reelTheme === 'shining' && (
          <svg viewBox="0 0 120 180" className="h-full w-full">
            <polygon points="60,32 94,54 94,98 60,120 26,98 26,54" fill="none" stroke="#e8a838" strokeWidth="1.4" />
          </svg>
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between font-mono text-[9px] tracking-wider text-white/60">
        <span>{movie.year}</span>
        {size === 'lg' && <span>{movie.runtime_minutes}m</span>}
      </div>

      <div className="relative z-10">
        <div
          className={`font-semibold leading-tight text-[#f5f2eb] ${
            size === 'sm' ? 'text-[10px]' : size === 'md' ? 'text-[11px]' : 'text-sm'
          }`}
        >
          {movie.title}
        </div>
        {size === 'lg' && (
          <div className="mt-1 text-[10px] text-white/55">{movie.director}</div>
        )}
      </div>

      {/* Official TMDB Movie Poster layered cleanly over fallback */}
      {posterSrc && !imgFailed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterSrc}
          alt={movie.title}
          loading="lazy"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`absolute inset-0 z-20 h-full w-full object-cover transition-opacity duration-300 ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
