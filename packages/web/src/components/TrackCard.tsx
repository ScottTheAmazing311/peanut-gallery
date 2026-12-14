import Link from 'next/link';
import type { RichTrack } from '@/lib/catalog';
import { MoviePoster } from './MoviePoster';
import { StarRating } from './StarRating';

interface TrackCardProps {
  track: RichTrack;
}

export function TrackCard({ track }: TrackCardProps) {
  return (
    <div className="group flex gap-4 rounded-xl border border-[#232329] bg-[#131316] p-3.5 transition-colors hover:border-[#3a3a44]">
      <Link href={`/watch/${track.id}`} className="shrink-0">
        <MoviePoster movie={track.movie} size="md" />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-[#8e8c87]">
            <Link
              href={`/movie/${track.movie.tmdb_id}`}
              className="truncate hover:text-[#f5f2eb]"
            >
              {track.movie.title} ({track.movie.year})
            </Link>
            {track.is_local && (
              <span className="shrink-0 text-[10px] font-medium text-[#e8a838]">Yours</span>
            )}
          </div>

          <Link href={`/watch/${track.id}`}>
            <h3 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-[#f5f2eb] transition-colors group-hover:text-[#e8a838]">
              {track.title}
            </h3>
          </Link>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#a6a39d]">
            {track.creators.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c.color }} />
                {c.speaker_label}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#1e1e23] pt-2.5 text-xs">
          <div className="flex items-center gap-2.5 text-[#8e8c87]">
            <StarRating value={track.avg_rating} size="sm" />
            <span>·</span>
            <span>{track.has_audio ? 'Audio + Text' : 'Text'}</span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={`/track/${track.id}`}
              className="text-[#8e8c87] transition-colors hover:text-[#f5f2eb]"
            >
              Details
            </Link>
            <Link
              href={`/watch/${track.id}`}
              className="font-medium text-[#f5f2eb] transition-colors hover:text-[#e8a838]"
            >
              Watch →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
