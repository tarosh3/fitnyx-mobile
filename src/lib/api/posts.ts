import { fetchWithAuth } from '@/src/lib/api';
import type { FriendUser } from '@/src/lib/api/friends';

// Mirrors backend internal/service/post_service.go + internal/handlers/post_handler.go.

export type PostKind = 'roam' | 'workout';
export type FeedFilter = PostKind | 'prs';
export type PostVisibility = 'friends' | 'only_me';
export type ReportReason = 'spam' | 'abuse' | 'nudity' | 'other';

/** Someone on a post or comment. `name` is null unless they're you or your friend. */
export interface PostAuthor {
  id: string;
  username: string;
  name: string | null;
  avatar_url: string;
}

/** A Roam as a post shows it. The route has both ends trimmed (200 m) and is '' when the map is hidden. */
export interface PostRoam {
  activity_type: 'run' | 'walk' | 'cycle';
  name: string | null;
  started_at: string;
  distance_m: number;
  moving_time_sec: number;
  avg_speed_mps: number;
  avg_pace_sec_per_km: number | null;
  elevation_gain_m: number | null;
  route_polyline: string;
}

/** One exercise of a posted workout and its best set. */
export interface PostLift {
  name: string;
  tracking_type: string;
  sets: number;
  best_weight_kg: number | null;
  best_reps: number;
  best_assist_kg: number | null;
  best_duration_sec: number | null;
  best_distance_m: number | null;
}

/** `name` is the plan day's or plan's title, '' for a workout without a plan. */
export interface PostWorkout {
  name: string;
  started_at: string;
  duration_sec: number;
  volume_kg: number;
  sets: number;
  exercise_count: number;
  grit: number | null;
  top: PostLift[];
  /** The rest of the exercises after `top`. Missing on posts saved before 2026-12-16 and when `top` has them all. */
  more?: PostLift[];
}

export interface PostComment {
  id: string;
  post_id: string;
  author: PostAuthor;
  body: string;
  created_at: string;
}

export interface Post {
  id: string;
  kind: PostKind;
  author: PostAuthor;
  mine: boolean;
  /** The Roam's or workout's id. */
  source_id: string;
  /** null = the source's default name. */
  title: string | null;
  caption: string;
  visibility: PostVisibility;
  show_map: boolean;
  pr_count: number;
  props_count: number;
  comment_count: number;
  gave_props: boolean;
  created_at: string;
  roam?: PostRoam;
  workout?: PostWorkout;
  /** The newest two comments, oldest first. */
  preview_comments: PostComment[];
  /** The newest few people who gave props, never you. Missing on posts saved before 2026-12-16. */
  props_from?: PostAuthor[];
}

export interface PostPage {
  data: Post[];
  next_cursor: string | null;
}

export interface CommentPage {
  data: PostComment[];
  next_cursor: string | null;
}

export interface CreatePostInput {
  client_post_id: string;
  kind: PostKind;
  source_id: string;
  title?: string;
  caption?: string;
  visibility?: PostVisibility;
  show_map?: boolean;
}

export interface UpdatePostInput {
  title?: string;
  caption?: string;
  visibility?: PostVisibility;
  show_map?: boolean;
}

/** Error codes the backend sends with 4xx answers. */
export type PostErrorCode =
  | 'NOT_FOUND' | 'SOURCE_NOT_FOUND' | 'COMMENT_NOT_FOUND' | 'USER_NOT_FOUND' | 'ALREADY_POSTED'
  | 'BAD_KIND' | 'BAD_VISIBILITY' | 'BAD_ID' | 'BAD_REPORT' | 'BAD_REASON' | 'SELF'
  | 'TITLE_TOO_LONG' | 'CAPTION_TOO_LONG' | 'COMMENT_EMPTY' | 'COMMENT_TOO_LONG' | 'NOTE_TOO_LONG';

const qs = (params: Record<string, string | number | null | undefined>) => {
  const parts = Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

export async function getFeed(before?: string | null, limit?: number, filter?: FeedFilter): Promise<PostPage> {
  return fetchWithAuth(`/feed${qs({ before, limit, filter })}`);
}

/** A user's posts (your own when userId is left out). */
export async function getUserPosts(userId?: string, before?: string | null): Promise<PostPage> {
  return fetchWithAuth(`/posts${qs({ user_id: userId, before })}`);
}

export async function getPost(id: string): Promise<Post> {
  return fetchWithAuth(`/posts/${id}`);
}

/** 201 new, 200 a replay. A source posted already throws 409 `ALREADY_POSTED` with `data.post`. */
export async function createPost(input: CreatePostInput): Promise<Post> {
  return fetchWithAuth('/posts', { method: 'POST', body: JSON.stringify(input) });
}

export async function updatePost(id: string, input: UpdatePostInput): Promise<Post> {
  return fetchWithAuth(`/posts/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export async function deletePost(id: string): Promise<void> {
  await fetchWithAuth(`/posts/${id}`, { method: 'DELETE' });
}

/** Idempotent: PUT gives props, DELETE takes them back. */
export async function setPostProps(id: string, on: boolean): Promise<{ gave_props: boolean; props_count: number }> {
  return fetchWithAuth(`/posts/${id}/props`, { method: on ? 'PUT' : 'DELETE' });
}

export async function getPostProps(id: string): Promise<FriendUser[]> {
  const res: { users: FriendUser[] } = await fetchWithAuth(`/posts/${id}/props`);
  return res.users;
}

export async function getComments(postId: string, after?: string | null): Promise<CommentPage> {
  return fetchWithAuth(`/posts/${postId}/comments${qs({ after })}`);
}

/** Idempotent on client_comment_id. */
export async function addComment(postId: string, clientCommentId: string, body: string): Promise<PostComment> {
  return fetchWithAuth(`/posts/${postId}/comments`, { method: 'POST', body: JSON.stringify({ client_comment_id: clientCommentId, body }) });
}

export async function deleteComment(postId: string, commentId: string): Promise<void> {
  await fetchWithAuth(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE' });
}

export async function reportContent(input: { post_id?: string; comment_id?: string; reason: ReportReason; note?: string }): Promise<void> {
  await fetchWithAuth('/content-reports', { method: 'POST', body: JSON.stringify(input) });
}

/** Reasons for reporting an answer from Filo. */
export type AIReportReason = 'unsafe' | 'abuse' | 'nudity' | 'other';

/** Sends a copy of the answer: the chat can be cleared, the report must still make sense. */
export async function reportFiloAnswer(text: string, reason: AIReportReason): Promise<void> {
  await fetchWithAuth('/content-reports', { method: 'POST', body: JSON.stringify({ ai_text: text.slice(0, 4000), reason }) });
}

export async function getMutes(): Promise<string[]> {
  const res: { user_ids: string[] } = await fetchWithAuth('/friends/mutes');
  return res.user_ids;
}

export async function setMuted(userId: string, muted: boolean): Promise<void> {
  await fetchWithAuth(`/friends/mutes/${userId}`, { method: muted ? 'PUT' : 'DELETE' });
}
