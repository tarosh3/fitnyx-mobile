import { activityTitle } from '@/src/features/roam/activityName';
import { ACTIVITY_LABEL } from '@/src/features/roam/components/ActivityTypeIcon';
import { formatClock } from '@/src/features/progress/records';
import type { ActivitySummary } from '@/src/lib/api/activities';
import type { Post, PostComment, PostKind, PostLift, PostVisibility, UpdatePostInput } from '@/src/lib/api/posts';
import type { HistorySession } from '@/src/lib/api/workoutSessions';
import type { PendingPostChanges } from './queue';

/** Mirrors backend internal/social (limits in characters). */
export const MAX_TITLE = 80;
export const MAX_CAPTION = 2000;
export const MAX_COMMENT = 500;

/** One tap sends these under a post. Short, warm, a little Hinglish. */
export const QUICK_REPLIES = ['Strong!', 'Kya baat!', 'Beast mode', 'Inspiring', 'Next time I’m in'];

/** "Asha Rao", else "@asha". */
export function displayName(a: { name: string | null; username: string }): string {
  return a.name?.trim() || `@${a.username}`;
}

/** What the post is of: "Stride", "Ride", "Workout". */
export function kindLabel(post: Pick<Post, 'kind' | 'roam'>): string {
  return post.kind === 'roam' && post.roam ? ACTIVITY_LABEL[post.roam.activity_type] : 'Workout';
}

/** The title shown: the post's own, else the Roam's name / default, else the workout's plan name. */
export function postTitle(post: Pick<Post, 'title' | 'kind' | 'roam' | 'workout'>): string {
  if (post.title?.trim()) return post.title.trim();
  if (post.roam) return activityTitle(post.roam);
  return post.workout?.name?.trim() || 'Workout';
}

/** A title worth posting, made from what happened: "Leg day · 2 PRs". */
export function smartTitle(base: string, prCount: number): string {
  const name = base.trim() || 'Workout';
  return prCount > 0 ? `${name} · ${prCount} PR${prCount === 1 ? '' : 's'}`.slice(0, MAX_TITLE) : name.slice(0, MAX_TITLE);
}

/** Smart titles already include the record count. Keep that number in the
 * badge once, without rewriting custom titles or the original post. */
export function coverTitle(post: Pick<Post, 'title' | 'kind' | 'roam' | 'workout' | 'pr_count'>): string {
  const title = postTitle(post);
  if (!post.pr_count) return title;
  const suffix = ` · ${post.pr_count} PR${post.pr_count === 1 ? '' : 's'}`;
  return title.endsWith(suffix) && title.length > suffix.length ? title.slice(0, -suffix.length) : title;
}

export interface Stat { value: string; label: string }

const km = (m: number) => (m / 1000).toFixed(m >= 100000 ? 0 : m >= 10000 ? 1 : 2);
const minutes = (sec: number) => {
  if (sec >= 3600) return formatClock(sec);
  return sec < 60 ? `${Math.max(0, Math.round(sec))} s` : `${Math.round(sec / 60)} min`;
};

/** About more than three lines on a card: show three and "Read more". */
export function isLongCaption(caption: string): boolean {
  return caption.length > 150 || caption.split('\n').length > 3;
}

/** How long ago a post or comment was made. Spelled out: a bare "3m" next to distances reads as metres. */
export function postAge(iso: string, now = new Date()): string {
  const sec = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h ago`;
  if (sec < 7 * 86400) return `${Math.floor(sec / 86400)} d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
const volume = (kg: number) => `${Math.round(kg).toLocaleString('en-US')} kg`;

/** The three numbers on a card. */
export function postStats(post: Pick<Post, 'roam' | 'workout'>): Stat[] {
  if (post.roam) {
    const r = post.roam;
    const ride = r.activity_type === 'cycle';
    const speed = r.moving_time_sec > 0 ? (r.distance_m / 1000) / (r.moving_time_sec / 3600) : 0;
    return [
      { value: `${km(r.distance_m)} km`, label: 'Distance' },
      ride
        ? { value: speed ? `${speed.toFixed(1)} km/h` : '—', label: 'Speed' }
        : { value: r.avg_pace_sec_per_km ? `${formatClock(r.avg_pace_sec_per_km)} /km` : '—', label: 'Pace' },
      { value: minutes(r.moving_time_sec), label: 'Time' },
    ];
  }
  const w = post.workout;
  if (!w) return [];
  return [
    { value: minutes(w.duration_sec), label: 'Time' },
    w.volume_kg > 0 ? { value: volume(w.volume_kg), label: 'Volume' } : { value: String(w.exercise_count), label: 'Exercises' },
    { value: String(w.sets), label: 'Sets' },
  ];
}

/** The picture's numbers: the one that matters most, then the other two. */
export function heroStats(post: Pick<Post, 'roam' | 'workout'>): { main: Stat; rest: Stat[] } | null {
  const all = postStats(post);
  if (!all.length) return null;
  const main = post.roam ? 0 : 1; // distance; volume (or exercises)
  return { main: all[main], rest: all.filter((_, i) => i !== main) };
}

/** Every exercise of a posted workout, the best first. */
export function postLifts(post: Pick<Post, 'workout'>): PostLift[] {
  return [...(post.workout?.top ?? []), ...(post.workout?.more ?? [])];
}

/** The one thing worth shouting about, or null: records first, then Grit, then a big day. */
export function postHighlight(post: Pick<Post, 'pr_count' | 'roam' | 'workout'>): string | null {
  if (post.pr_count > 0) return `${post.pr_count} new PR${post.pr_count === 1 ? '' : 's'}`;
  if (post.workout?.grit) return `${post.workout.grit} Grit`;
  if (post.roam && post.roam.distance_m >= 21097) return 'Half marathon distance';
  if (post.roam && post.roam.distance_m >= 10000) return '10K+';
  if (post.roam?.elevation_gain_m && post.roam.elevation_gain_m >= 200) return `${Math.round(post.roam.elevation_gain_m)} m climbed`;
  return null;
}

/** A lift's best set in words: "100 kg × 6", "12 reps · 15 kg help", "1:00", "3.20 km". */
export function describeLift(l: PostLift): string {
  switch (l.tracking_type) {
    case 'assisted_reps':
      return l.best_assist_kg ? `${l.best_reps} reps · ${l.best_assist_kg} kg help` : `${l.best_reps} reps`;
    case 'duration':
      return l.best_duration_sec ? formatClock(l.best_duration_sec) : '—';
    case 'cardio':
      if (l.best_distance_m) return `${km(l.best_distance_m)} km`;
      return l.best_duration_sec ? formatClock(l.best_duration_sec) : '—';
    case 'weight_distance':
      return `${l.best_weight_kg ?? 0} kg · ${Math.round(l.best_distance_m ?? 0)} m`;
    default:
      return l.best_weight_kg ? `${l.best_weight_kg} kg × ${l.best_reps}` : `${l.best_reps} reps`;
  }
}

/** "Asha gave props", "Asha, Ravi and 3 others gave props". */
export function propsLine(names: string[], total: number): string {
  if (total <= 0) return 'Be the first to give props';
  const shown = names.slice(0, 2);
  const rest = total - shown.length;
  if (!shown.length) return `${total} ${total === 1 ? 'person' : 'people'} gave props`;
  if (rest <= 0) return `${shown.join(' and ')} gave props`;
  return `${shown.join(', ')} and ${rest} other${rest === 1 ? '' : 's'} gave props`;
}

/** A comment written on this phone and not sent yet looks like a sent one, by its client id. */
export function pendingComment(postId: string, me: PostComment['author'], c: { clientCommentId: string; body: string }, at: string): PostComment {
  return { id: c.clientCommentId, post_id: postId, author: me, body: c.body, created_at: at };
}

/** Applies taps and comments still in the offline queue to a post from the server. */
export function withPending(post: Post, pending: PendingPostChanges): Post {
  let next = post;
  const props = pending.props.get(post.id);
  if (props != null && props !== post.gave_props) {
    next = { ...next, gave_props: props, props_count: Math.max(0, next.props_count + (props ? 1 : -1)) };
  }
  const deleted = next.preview_comments.filter((c) => pending.deletedComments.has(c.id)).length;
  // A copy saved on this phone may already hold the waiting comment (under its client id).
  const queued = (pending.comments.get(post.id) ?? []).filter((q) => !next.preview_comments.some((c) => c.id === q.clientCommentId)).length;
  if (deleted || queued) {
    next = {
      ...next,
      comment_count: Math.max(0, next.comment_count - deleted + queued),
      preview_comments: next.preview_comments.filter((c) => !pending.deletedComments.has(c.id)),
    };
  }
  return next;
}

/** What a list of posts has loaded so far, and where its next page starts (null = the end). */
export interface LoadedPosts { posts: Post[]; cursor: string | null }

/**
 * A fresh first page over what was loaded. Older pages stay, so a refresh doesn't
 * cut the list short under someone who scrolled down. If the new page doesn't reach
 * the old posts there would be a hole between them: start over from the new page.
 */
export function refreshedPages(prev: LoadedPosts | null, fresh: LoadedPosts): LoadedPosts {
  const ids = new Set(fresh.posts.map((p) => p.id));
  if (!prev || !fresh.cursor || !prev.posts.some((p) => ids.has(p.id))) return fresh;
  const oldest = fresh.posts[fresh.posts.length - 1].created_at;
  const older = prev.posts.filter((p) => !ids.has(p.id) && p.created_at <= oldest);
  return older.length ? { posts: [...fresh.posts, ...older], cursor: prev.cursor } : fresh;
}

/** The newest post's time: the feed is "seen" up to here. */
export function newestAt(posts: Post[]): string | null {
  return posts.reduce<string | null>((max, p) => (!max || p.created_at > max ? p.created_at : max), null);
}

/** Index of the first post the user had already seen, if newer ones from friends sit above it; else -1 (no "caught up" line). */
export function caughtUpIndex(posts: Post[], seenAt: string | null): number {
  if (!seenAt) return -1;
  const i = posts.findIndex((p) => p.created_at <= seenAt);
  return i > 0 && posts.slice(0, i).some((p) => !p.mine) ? i : -1;
}

/** Friends' posts newer than what the user last saw (the count on Home's Feed tab). */
export function unseenCount(posts: Post[], seenAt: string | null): number {
  return posts.filter((p) => !p.mine && (!seenAt || p.created_at > seenAt)).length;
}

/** A finished workout or Roam that can go to the feed. */
export interface Shareable {
  kind: PostKind;
  id: string;
  title: string;
  startedAt: string;
  /** "5.23 km · 31 min" / "6 exercises · 18 sets". */
  facts: string;
  activityType?: ActivitySummary['activity_type'];
  /** Your post of it, when it's already there. */
  postId?: string;
  /** Already shared, but still waiting on this phone for a connection. */
  queued?: boolean;
}

/** Your latest workouts and Roams, newest first, ready to pick from. Empty workouts are left out. */
export function shareables(sessions: HistorySession[], roams: ActivitySummary[], mine: Post[], waiting: ReadonlySet<string> = new Set(), limit = 12): Shareable[] {
  const posted = new Map(mine.filter((p) => p.mine).map((p) => [p.source_id, p.id]));
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  return [
    ...sessions.filter((s) => s.completed_at && s.total_sets > 0).map((s): Shareable => ({
      kind: 'workout', id: s.id, title: s.plan_name?.trim() || 'Workout', startedAt: s.started_at,
      facts: `${count(s.exercise_count, 'exercise')} · ${count(s.total_sets, 'set')}`, postId: posted.get(s.id),
    })),
    ...roams.map((r): Shareable => ({
      kind: 'roam', id: r.id, title: activityTitle(r), startedAt: r.started_at, activityType: r.activity_type,
      facts: `${km(r.distance_m)} km · ${r.moving_time_sec >= 3600 ? formatClock(r.moving_time_sec) : `${Math.max(1, Math.round(r.moving_time_sec / 60))} min`}`, postId: posted.get(r.id),
    })),
  ].sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()).slice(0, limit).map((s) => (waiting.has(s.id) ? { ...s, queued: true } : s));
}

export function postErrorMessage(error: unknown): string {
  const e = error as { status?: number; code?: string };
  if (!e?.status) return 'You’re offline. Try again when you’re connected.';
  switch (e.code) {
    case 'NOT_FOUND': return 'This post isn’t available any more.';
    case 'SOURCE_NOT_FOUND': return 'Save it first, then post it.';
    case 'TITLE_TOO_LONG': return `Keep the title under ${MAX_TITLE} characters.`;
    case 'CAPTION_TOO_LONG': return `Keep the caption under ${MAX_CAPTION} characters.`;
    case 'COMMENT_TOO_LONG': return `Keep comments under ${MAX_COMMENT} characters.`;
    case 'COMMENT_EMPTY': return 'Write something first.';
    case 'COMMENT_REPEAT': return 'You just said that. Try other words.';
  }
  if (e.status === 429) return 'Slow down a little — try again in a while.';
  return 'Something went wrong. Try again.';
}

export interface PostDraft {
  title: string;
  caption: string;
  visibility: PostVisibility;
  showMap: boolean;
}

/** Only what changed, so a save never overwrites fields with the same value. */
export function draftChanges(before: PostDraft, after: PostDraft): UpdatePostInput {
  const out: UpdatePostInput = {};
  if (after.title.trim() !== before.title.trim()) out.title = after.title.trim();
  if (after.caption.trim() !== before.caption.trim()) out.caption = after.caption.trim();
  if (after.visibility !== before.visibility) out.visibility = after.visibility;
  if (after.showMap !== before.showMap) out.show_map = after.showMap;
  return out;
}
