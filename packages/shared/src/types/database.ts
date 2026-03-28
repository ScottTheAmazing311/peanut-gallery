export interface User {
  id: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
}

export interface Movie {
  id: string;
  tmdb_id: number;
  title: string;
  year: number;
  poster_url: string | null;
  backdrop_url: string | null;
  runtime_minutes: number;
  created_at: string;
}

export interface CommentaryTrack {
  id: string;
  movie_id: string;
  title: string;
  description: string | null;
  has_audio: boolean;
  status: 'draft' | 'published';
  duration_ms: number;
  avg_rating: number;
  rating_count: number;
  created_at: string;
}

export interface TrackCreator {
  id: string;
  track_id: string;
  user_id: string;
  speaker_label: string;
  color: string;
  role: 'owner' | 'collaborator';
}

export interface TextEvent {
  id: string;
  track_id: string;
  creator_id: string;
  timestamp_ms: number;
  duration_ms: number;
  text: string;
  position_type: 'fixed' | 'free';
  x_percent: number | null;
  y_percent: number | null;
  created_at: string;
}

export interface AudioTrack {
  id: string;
  track_id: string;
  storage_path: string;
  file_size_bytes: number;
  format: string;
  created_at: string;
}

export interface Rating {
  id: string;
  track_id: string;
  user_id: string;
  score: number;
  created_at: string;
}
