'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getCreatorById, type RichTrack, type ShowcaseCreatorProfile } from '@/lib/catalog';
import { getTracksForCreator } from '@/lib/store';
import { TrackCard } from '@/components/TrackCard';

export default function CreatorProfilePage() {
  const params = useParams<{ id: string }>();
  const [tracks, setTracks] = useState<RichTrack[]>([]);
  const profile: ShowcaseCreatorProfile = getCreatorById(params.id) || {
    id: params.id,
    display_name: 'Creator',
    handle: `@${params.id.slice(0, 12)}`,
    bio: 'Film commentator.',
    favorite_genre: 'Cinema',
    accent_color: '#e8a838',
    joined_year: 2026,
  };

  useEffect(() => {
    setTracks(getTracksForCreator(params.id));
  }, [params.id]);

  const avgRating =
    tracks.length > 0 ? tracks.reduce((sum, t) => sum + t.avg_rating, 0) / tracks.length : 0;

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6">
      <Link href="/browse" className="text-xs text-[#8e8c87] hover:text-[#f5f2eb]">
        ← Browse
      </Link>

      <section className="mt-6 flex flex-col justify-between gap-6 border-b border-[#1f1f24] pb-8 sm:flex-row sm:items-end">
        <div className="flex items-center gap-4">
          <div
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-semibold text-[#0b0b0d]"
            style={{ backgroundColor: profile.accent_color }}
          >
            {profile.display_name.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-[#f5f2eb]">{profile.display_name}</h1>
            <p className="text-xs text-[#8e8c87]">
              {profile.handle} · Joined {profile.joined_year}
            </p>
            <p className="mt-1.5 max-w-xl text-sm text-[#a6a39d]">{profile.bio}</p>
          </div>
        </div>

        <div className="flex items-center gap-6 text-sm">
          <div>
            <div className="font-semibold text-[#f5f2eb]">{tracks.length}</div>
            <div className="text-xs text-[#767470]">Tracks</div>
          </div>
          <div>
            <div className="font-semibold text-[#f5f2eb]">
              {avgRating > 0 ? avgRating.toFixed(1) : '—'}
            </div>
            <div className="text-xs text-[#767470]">Avg rating</div>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="mb-5 text-lg font-semibold text-[#f5f2eb]">Published tracks</h2>
        {tracks.length === 0 ? (
          <p className="text-sm text-[#8e8c87]">No published tracks yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {tracks.map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
