import Link from 'next/link';
import type { RichTrack } from '@/lib/catalog';
import { MoviePoster } from './MoviePoster';
import { StarRating } from './StarRating';

interface TrackCardProps {
  track: RichTrack;
}

export function TrackCard({ track }: TrackCardProps) {
  return (
    <Link
      href={`/watch/${track.id}`}
      className="group flex gap-4 rounded-2xl border border-[#272532] bg-[#16151c] p-3.5 transition-all hover:-translate-y-0.5 hover:border-[#e8a838]/45 hover:bg-[#1a1922]"
    >
      <div className="shrink-0">
        <MoviePoster movie={track.movie} size="md" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-[#9e9a92]">
            <span className="truncate">
              {track.movie.title} ({track.movie.year})
            </span>
            {track.is_local && (
              <span className="shrink-0 rounded-full bg-[#e8a838]/15 px-2 py-0.5 text-[10px] font-semibold text-[#e8a838]">
                Yours
              </span>
            )}
          </div>

          <h3 className="font-display mt-1 line-clamp-2 text-[16px] font-bold leading-snug text-[#f7f3ea] transition-colors group-hover:text-[#e8a838]">
            {track.title}
          </h3>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#b5b0a6]">
            {track.creators.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                {c.speaker_label}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#23212d] pt-2.5 text-xs">
          <div className="flex items-center gap-2 text-[#9e9a92]">
            <StarRating value={track.avg_rating} size="sm" />
            <span>·</span>
            <span>{track.has_audio ? 'Audio + Pop-Ups' : 'Pop-Ups'}</span>
          </div>

          <span className="font-semibold text-[#f7f3ea] transition-colors group-hover:text-[#e8a838]">
            Watch →
          </span>
        </div>
      </div>
    </Link>
  );
}
