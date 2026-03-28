import type { CommentaryTrack, Movie, TextEvent, TrackCreator, AudioTrack } from './database';

export interface TrackDetail extends CommentaryTrack {
  movie: Movie;
  creators: TrackCreator[];
  text_events: TextEvent[];
  audio_tracks: AudioTrack[];
}

export interface TrackListItem extends CommentaryTrack {
  movie: Pick<Movie, 'id' | 'tmdb_id' | 'title' | 'year' | 'poster_url'>;
  creators: Pick<TrackCreator, 'id' | 'user_id' | 'speaker_label' | 'color'>[];
}

export interface TMDBSearchResult {
  id: number;
  title: string;
  release_date: string;
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  runtime?: number;
}

export interface TranscriptSegment {
  start_ms: number;
  end_ms: number;
  text: string;
  speaker: string;
}

export interface GeneratedBubble {
  text: string;
  timestamp_ms: number;
  duration_ms: number;
  speaker: string;
}
