import type { Post } from '@/src/lib/api/posts';
import {
  refreshedPages, shareables, unseenCount,
  caughtUpIndex, coverTitle, describeLift, draftChanges, displayName, newestAt, postAge, postErrorMessage, postHighlight, postStats, postTitle,
  propsLine, smartTitle, withPending,
} from '../model';
import { pendingFrom } from '../queue';

const author = { id: 'u2', username: 'asha', name: 'Asha Rao', avatar_url: '' };

function post(over: Partial<Post> = {}): Post {
  return {
    id: 'p1', kind: 'workout', author, mine: false, source_id: 's1', title: null, caption: '', visibility: 'friends', show_map: true,
    pr_count: 0, props_count: 2, comment_count: 1, gave_props: false, created_at: '2026-12-08T10:00:00Z',
    workout: { name: 'Leg day', started_at: '2026-12-08T09:00:00Z', duration_sec: 3600, volume_kg: 5400, sets: 18, exercise_count: 6, grit: null, top: [] },
    preview_comments: [{ id: 'c1', post_id: 'p1', author, body: 'Strong!', created_at: '2026-12-08T10:05:00Z' }],
    ...over,
  };
}

const roam = (distance_m: number, extra: Partial<NonNullable<Post['roam']>> = {}) => post({
  kind: 'roam', workout: undefined,
  roam: { activity_type: 'run', name: null, started_at: '2026-12-08T06:30:00Z', distance_m, moving_time_sec: 1800, avg_speed_mps: 2.8, avg_pace_sec_per_km: 330, elevation_gain_m: null, route_polyline: '', ...extra },
});

describe('feed model', () => {
  it('names people by name, else @username', () => {
    expect(displayName(author)).toBe('Asha Rao');
    expect(displayName({ name: '  ', username: 'ravi' })).toBe('@ravi');
  });

  it('titles a post by its own title, else the source', () => {
    expect(postTitle(post())).toBe('Leg day');
    expect(postTitle(post({ title: 'Squats felt light' }))).toBe('Squats felt light');
    expect(postTitle(post({ workout: { ...post().workout!, name: '' } }))).toBe('Workout');
  });

  it('avoids repeating a PR badge in the cover without changing the posted title', () => {
    const p = post({ title: 'Leg day · 2 PRs', pr_count: 2 });
    expect(coverTitle(p)).toBe('Leg day');
    expect(postTitle(p)).toBe('Leg day · 2 PRs');
    expect(coverTitle(post({ title: 'Leg day · 2 PRs last time', pr_count: 2 }))).toBe('Leg day · 2 PRs last time');
    expect(coverTitle(post({ title: 'Pull day · 1 PR', pr_count: 1 }))).toBe('Pull day');
  });

  it('makes a smart title from records, within the limit', () => {
    expect(smartTitle('Leg day', 0)).toBe('Leg day');
    expect(smartTitle('Leg day', 1)).toBe('Leg day · 1 PR');
    expect(smartTitle('Leg day', 2)).toBe('Leg day · 2 PRs');
    expect(smartTitle('x'.repeat(100), 2)).toHaveLength(80);
    expect(smartTitle(' ', 0)).toBe('Workout');
  });

  it('shows three numbers: time, volume (or exercises), sets for a workout', () => {
    expect(postStats(post())).toEqual([
      { value: '1:00:00', label: 'Time' }, { value: '5,400 kg', label: 'Volume' }, { value: '18', label: 'Sets' },
    ]);
    const bodyweight = post({ workout: { ...post().workout!, volume_kg: 0, duration_sec: 1500 } });
    expect(postStats(bodyweight).map((s) => s.value)).toEqual(['25 min', '6', '18']);
  });

  it('shows distance, pace (speed for a ride) and time for a Roam', () => {
    expect(postStats(roam(5230)).map((s) => s.value)).toEqual(['5.23 km', '5:30 /km', '30 min']);
    expect(postStats(roam(15000, { activity_type: 'cycle' }))[1]).toEqual({ value: '30.0 km/h', label: 'Speed' });
    expect(postStats(roam(75, { moving_time_sec: 25 }))[2].value).toBe('25 s');
  });

  it('spells out how long ago, so it never reads as metres', () => {
    const now = new Date('2026-12-09T12:00:00Z');
    expect(postAge('2026-12-09T11:59:30Z', now)).toBe('just now');
    expect(postAge('2026-12-09T11:57:00Z', now)).toBe('3 min ago');
    expect(postAge('2026-12-09T09:00:00Z', now)).toBe('3 h ago');
    expect(postAge('2026-12-07T12:00:00Z', now)).toBe('2 d ago');
    expect(postAge('2026-11-20T12:00:00Z', now)).toBe('20 Nov');
  });

  it('highlights records first, then Grit, then a big day', () => {
    expect(postHighlight(post({ pr_count: 2 }))).toBe('2 new PRs');
    expect(postHighlight(post({ workout: { ...post().workout!, grit: 84 } }))).toBe('84 Grit');
    expect(postHighlight(roam(21100))).toBe('Half marathon distance');
    expect(postHighlight(roam(10000))).toBe('10K+');
    expect(postHighlight(roam(3000, { elevation_gain_m: 240 }))).toBe('240 m climbed');
    expect(postHighlight(post())).toBeNull();
  });

  it('describes a lift by its tracking type', () => {
    const base = { name: 'X', sets: 3, best_weight_kg: null, best_reps: 0, best_assist_kg: null, best_duration_sec: null, best_distance_m: null };
    expect(describeLift({ ...base, tracking_type: 'weight_reps', best_weight_kg: 100, best_reps: 6 })).toBe('100 kg × 6');
    expect(describeLift({ ...base, tracking_type: 'reps', best_reps: 15 })).toBe('15 reps');
    expect(describeLift({ ...base, tracking_type: 'assisted_reps', best_reps: 8, best_assist_kg: 20 })).toBe('8 reps · 20 kg help');
    expect(describeLift({ ...base, tracking_type: 'assisted_reps', best_reps: 8, best_assist_kg: 0 })).toBe('8 reps');
    expect(describeLift({ ...base, tracking_type: 'duration', best_duration_sec: 60 })).toBe('1:00');
    expect(describeLift({ ...base, tracking_type: 'cardio', best_distance_m: 3200 })).toBe('3.20 km');
  });

  it('says who gave props', () => {
    expect(propsLine([], 0)).toBe('Be the first to give props');
    expect(propsLine(['Asha'], 1)).toBe('Asha gave props');
    expect(propsLine(['Asha', 'Ravi'], 2)).toBe('Asha and Ravi gave props');
    expect(propsLine(['Asha', 'Ravi'], 5)).toBe('Asha, Ravi and 3 others gave props');
    expect(propsLine([], 3)).toBe('3 people gave props');
  });

  it('applies queued taps and comments on top of the server copy', () => {
    const pending = pendingFrom([
      { id: 'a', type: 'SET_PROPS', payload: { postId: 'p1', on: true }, timestamp: 1 },
      { id: 'b', type: 'ADD_COMMENT', payload: { postId: 'p1', clientCommentId: 'cc', body: 'Kya baat!' }, timestamp: 2 },
      { id: 'c', type: 'DELETE_COMMENT', payload: { postId: 'p1', commentId: 'c1' }, timestamp: 3 },
    ]);
    const next = withPending(post(), pending);
    expect(next.gave_props).toBe(true);
    expect(next.props_count).toBe(3);
    expect(next.comment_count).toBe(1); // −1 deleted, +1 queued
    expect(next.preview_comments).toHaveLength(0);
    // A tap the server already has changes nothing.
    expect(withPending(post({ gave_props: true }), pending).props_count).toBe(2);
  });

  it('marks where the already-seen posts start, and whether friends posted since', () => {
    const list = [post({ id: 'a', created_at: '2026-12-08T12:00:00Z' }), post({ id: 'b', created_at: '2026-12-08T10:00:00Z' })];
    expect(newestAt(list)).toBe('2026-12-08T12:00:00Z');
    expect(caughtUpIndex(list, '2026-12-08T11:00:00Z')).toBe(1);
    expect(caughtUpIndex(list, '2026-12-08T13:00:00Z')).toBe(-1); // everything seen: no line on top
    expect(caughtUpIndex(list, null)).toBe(-1);
    expect(unseenCount(list, '2026-12-08T11:00:00Z')).toBeGreaterThan(0);
    expect(unseenCount([post({ mine: true, created_at: '2026-12-09T00:00:00Z' })], '2026-12-08T11:00:00Z')).toBe(0);
  });

  it('explains errors in plain words', () => {
    expect(postErrorMessage(new Error('Network request failed'))).toMatch(/offline/);
    expect(postErrorMessage({ status: 404, code: 'NOT_FOUND' })).toMatch(/isn’t available/);
    expect(postErrorMessage({ status: 429 })).toMatch(/Slow down/);
  });

  it('sends only the fields an edit changed', () => {
    const before = { title: 'Leg day', caption: '', visibility: 'friends' as const, showMap: true };
    expect(draftChanges(before, { ...before, title: ' Leg day ' })).toEqual({});
    expect(draftChanges(before, { ...before, caption: 'Felt good', visibility: 'only_me', showMap: false }))
      .toEqual({ caption: 'Felt good', visibility: 'only_me', show_map: false });
  });
});

describe('refreshedPages', () => {
  const at = (h: number, over: Partial<Post> = {}) => post({ id: `h${h}`, created_at: `2026-12-08T${String(h).padStart(2, '0')}:00:00Z`, ...over });
  const ids = (l: { posts: Post[] }) => l.posts.map((p) => p.id);
  const loaded = { posts: [at(12), at(11), at(10), at(9)], cursor: 'after-9' };

  it('keeps the older pages and where to load next', () => {
    const out = refreshedPages(loaded, { posts: [at(13), at(12, { props_count: 9 })], cursor: 'after-12' });
    expect(ids(out)).toEqual(['h13', 'h12', 'h11', 'h10', 'h9']);
    expect(out.posts[1].props_count).toBe(9);
    expect(out.cursor).toBe('after-9');
  });
  it('drops a post deleted inside the refreshed part', () => {
    expect(ids(refreshedPages(loaded, { posts: [at(12), at(10)], cursor: 'after-10' }))).toEqual(['h12', 'h10', 'h9']);
  });
  it('starts over when there would be a hole, or when the new page is everything', () => {
    const far = { posts: [at(20), at(19)], cursor: 'after-19' };
    expect(refreshedPages(loaded, far)).toBe(far);
    const all = { posts: [at(12)], cursor: null };
    expect(refreshedPages(loaded, all)).toBe(all);
    expect(refreshedPages(null, far)).toBe(far);
  });
});

describe('shareables', () => {
  const session = (over: object) => ({ id: 's1', plan_name: 'Leg day', workout_date: '2026-12-08', started_at: '2026-12-08T07:00:00Z', completed_at: '2026-12-08T08:00:00Z',
    status: 'completed', total_duration_sec: 3600, exercise_count: 1, total_sets: 4, total_volume_kg: 100, exercises: [], ...over });
  const roam = { id: 'r1', activity_type: 'run' as const, name: 'River loop', started_at: '2026-12-09T06:00:00Z', ended_at: '', local_date: '', elapsed_time_sec: 1900, moving_time_sec: 1860,
    distance_m: 5230, avg_speed_mps: 2.8, max_speed_mps: 4, avg_pace_sec_per_km: 355, vehicle_distance_m: 0, vehicle_detected: false, xp_eligible: true, xp: 10 };
  it('lists workouts and Roams newest first, skips empty or unfinished ones, and knows what is posted', () => {
    const out = shareables([session({}), session({ id: 's2', total_sets: 0 }), session({ id: 's3', completed_at: null })], [roam], [post({ id: 'p9', mine: true, source_id: 's1' })]);
    expect(out.map((x) => [x.id, x.title, x.facts, x.postId])).toEqual([
      ['r1', 'River loop', '5.23 km · 31 min', undefined],
      ['s1', 'Leg day', '1 exercise · 4 sets', 'p9'],
    ]);
  });
  it('marks what is shared but still waiting on the phone', () => {
    expect(shareables([session({})], [roam], [], new Set(['s1'])).map((x) => [x.id, !!x.queued])).toEqual([['r1', false], ['s1', true]]);
  });
});
