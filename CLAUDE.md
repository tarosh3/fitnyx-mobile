# CLAUDE.md

This file provides guidance to Claude Code when working with this repository.

**Always add `/Users/taroshmathuria/FitNyx/backend` and `/Users/taroshmathuria/Documents/AdminDashboard/admin` as additional working directories at the start of every session (use `/add-dir`).**

---

## Self-improvement

Whenever you make a mistake, get corrected, or discover something new about this codebase:
- Immediately update the relevant CLAUDE.md with a specific rule
- Be precise — write exactly what went wrong and the exact rule to follow
- Never write vague notes like "be careful with X" — write actionable rules

---

## Commands

```bash
npx expo start            # Start dev server
npx expo run:ios          # Run on iOS simulator
npx expo run:android      # Run on Android emulator
npm test                  # Jest tests (jest-expo preset)
npm run test:watch        # Jest watch mode
npm run test:coverage     # Jest with coverage
npx tsc --noEmit          # Type-check (same as CI)
```

No eslint/prettier configured yet.

**CI**: `.github/workflows/ci.yml` runs `tsc --noEmit`, `npm test`, and `npx expo export --platform web` on push/PR to main/staging. Run all three locally before pushing.

**Builds**: `eas.json` profiles — `development` (dev client, localhost backend), `preview` (internal Android APK, prod backend), `production` (autoIncrement). Prod backend: `https://fitnyx.onrender.com`. Bundle ID: `com.fitnyx.app`.

**Backend** (from `/Users/taroshmathuria/FitNyx/backend`): `go run ./cmd/server` (loads `.env` via godotenv), `make test`, `make test-cover`.

**Project skills** (`.claude/skills/`): `run-app`, `build-apk`, `test-app`, `debug-app` — use these for running, building APKs, testing, and debugging workflows.

---

## Environment

- `EXPO_PUBLIC_SUPABASE_URL` — Supabase project URL
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` — Supabase anon key
- `EXPO_PUBLIC_BACKEND_URL` — Backend base URL (default: http://localhost:8080)
- `EXPO_PUBLIC_API_URL` — Defaults to BACKEND_URL/api/v1
- Android emulator: localhost auto-remaps to 10.0.2.2

---

## Architecture

**Routing:** Expo Router (file-based). All screens in `app/`. Path alias `@/` = project root (tsconfig.json).

**Provider order in `app/_layout.tsx`:**
`AuthProvider → ThemeProvider → WorkoutProvider → AICoachProvider`

- `AuthProvider` — Supabase session, onboarding redirects, offline queue sync, hides splash
- `ThemeProvider` — light/dark toggle, persisted as `fitnyx-theme`. Use `useTheme()` and `useThemeColors()`
- `WorkoutProvider` — active session polled every 30s, elapsed timer. Use `useWorkout()`
- `AICoachProvider` — AI coach chat state, talks to `/api/v1/agent/*`. Use `useAICoach()`

**API (`src/lib/api.ts` + `src/lib/api/`):**
All authenticated calls via `fetchWithAuth()` — attaches Supabase JWT automatically.
- **One session registration at a time** (`registerSession` in `api/auth.ts` is single-flight; 2026-12-19). Each registration revokes the previous session, and every request that hits an expired session asks for one: parallel registrations made the app read its own session as "revoked by another device", which signed out 6 of 8 launches with an expired session and wiped unsynced sets. A `SESSION_REVOKED` for an id we've since replaced is not a sign-out, and a failed renewal signs out only on a 401 from the server, never on a timeout or 5xx.
- **Server away (`src/lib/serverStatus.ts`):** a request with no answer (timeout, 502-504) starts asking `/health` until it answers; then data that failed reloads by itself. A new data hook calls `useServerBack(refresh, failed)` (`useCachedResource` and React Query already do); a section that couldn't load shows `LoadError`, never an empty state. The free server takes 10-60 s to wake, longer than a request's 10 s. `/onboarding` and `/username` wait 60 s because nothing is saved to fall back on.
Domain modules: `auth`, `dashboard`, `exercises`, `onboarding`, `users`, `username`, `workoutPlans`, `workoutSessions`, `agent`, `activities` (Roam).

**Cache (`src/lib/cache/`):**
Two layers: in-memory Map (fast) + AsyncStorage via indexeddb.ts (persisted).
- Use `cacheGet` / `cacheSet` / `cacheInvalidate` from `src/lib/cache/index.ts`
- Keys defined in `src/lib/cache/keys.ts` — TTLs: SHORT 1m, MEDIUM 5m, LONG 30m, DAY 24h
- Component data fetching: `cacheGet` first, fetch on miss, `cacheSet` the result (see `useRetentionMetrics`) — there is NO `useCachedQuery` hook in this codebase (audit 2026-07-05 confirmed zero references; don't invent it)

**Offline (`src/lib/db.ts`):**
AsyncStorage store for workout plans, days, exercises. Queue key: `fitnyx-db:offline-queue`. Replayed by AuthProvider on reconnect.

**Roam (`src/features/roam/`, screens `app/roam/`)** — GPS-tracked run / walk / ride:
- Background GPS task is defined in `tracking.ts`, imported at the top of `app/_layout.tsx` (must stay there — the OS delivers locations to a task defined at startup). Tracking only starts from the foreground, so only "While using the app" permission is requested; never add `ACCESS_BACKGROUND_LOCATION` (it triggers Google Play's background-location declaration).
- The in-progress recording is persisted in `recordingStore.ts` (chunked AsyncStorage, serialized writes), not React state.
- `geo.ts` mirrors the backend's `internal/activity/metrics.go` (thresholds, vehicle detection, splits). **Change both together**; the backend is authoritative for saved numbers and XP.
- Points on the device are `[lat, lng, t, acc, seg, gpsSpeed, steps, course, altitude]` (2026-10-18); the upload sends the first seven (+ optional `vehicle_windows`). Speed = the chip's Doppler m/s, steps = pedometer count since the start (set on each batch's last kept fix), -1 / null = unknown, absent on older fixes. Course/altitude exist only for the hidden raw export (long-press "… COMPLETE" on the review screen → `__fixtures__/field/` with `truthM` = regression suite in `fieldTracks.test.ts`). Android reports speed **0** when it has none, so 0 means "still" only on a track that has some speed > 0. Speeds are median-of-3 filtered (`smoothSpeeds`), then drive: the drift gate (`isDrift` — two still readings beat any position wander; otherwise a move must clear the accuracy radius), moving distance (`gpsDistance` integrates speeds across fixes ≤ 8 s apart, clamped to the positional chord ± radius and to the human limit), the first move after a stop (timed at its GPS speed, not spread over the stop), top speed and live speed. Vehicle/glitch detection stays positional, plus the phone's own in-vehicle windows (≥ 3 m/s). Run/walk with steps: no step for 15 s drops the interval. Steps/vehicle windows come from the local module `modules/roam-motion` (iOS CoreMotion range queries; Android step-counter listener + Activity Recognition broadcasts, started/stopped inside `start/stopLocationUpdates`) — `expo-sensors` was rejected: its Android pedometer unregisters in the background. **Ship order:** apply `migration_activity_steps_elevation.sql`, deploy the backend, then ship the app — an old backend 400s 7-value points, and the new backend's list/insert need the columns.
- **Stride (2026-10-21):** run + walk are one choice, `stride` (Roam start: Stride · Ride). The backend saves it as `run` / `walk` by average moving speed (`resolveType` in geo.ts ↔ `activity.Resolve`, 2.0 m/s over whole moving seconds; parity checked on 20K inputs). `ACTIVITY_LABEL` shows run, walk and stride all as "Stride"; share-card art still draws by the stored type. Never store or filter on `stride` — saved Roams are run / walk / cycle.
- **Verify geo.ts ↔ metrics.go parity numerically, not by eye**: compile geo.ts to JS (`npx tsc src/features/roam/geo.ts --outDir <scratch> --module commonjs`), feed the same random tracks to it and to a throwaway `cmd/zz_*` Go probe, and require 0 mismatches. Float comparisons on running sums must use a tolerance (`maxWindowSpeed` uses 1e-6): Go and V8 differ in the last bit of sin/asin, and an exact `>=` flipped top speed on 17/1000 tracks (found 2026-10-18).
- **On Android, MapLibre's `tintColor` also paints the live GPS puck solid, hiding its arrow** (2026-11-04, my #71 regression: a big green disc on the record screen). `RouteMap` tints only when not `live` on Android. Check Roam record on Android after touching map props; iOS doesn't show it.
- Maps: MapLibre (`RouteMap.tsx`; `RouteMap.web.tsx` placeholder for the web export). The style is OpenFreeMap Liberty **bundled** in `mapStyles/liberty.json`, tuned by `mapStyle.ts` (POIs from z13; dark = Liberty colours remapped, roads kept lighter than ground). A bundled style "loads" even offline or with the tile host down and then renders blank without any error — so `useBasemap` decides first: offline → sketch; OpenFreeMap TileJSON reachable → Liberty; else VersaTiles style URL; its load failure → sketch. Terrain = Mapterhorn Terrarium tiles (hillshade); elevation profile/climb are computed server-side (`internal/elevation`) and need the Copernicus credit shown. Test an outage by pointing `liberty.json`'s TileJSON at a bad host (restore it after; the reachability verdict is cached 10 min).
- **Race your past self (2026-11-09, phone only, flag `roam_ghost` default on):** pick a past Roam on the Roam screen ("Race a past Roam") or its page ("Race this Roam" → `setPendingRace` + `dismissTo('/roam')`). `ghost.ts` (pure, tested) races in **moving time** on both sides, through the saved splits (exact at each km, even pace between), so it works for Roams without `route_times`; my finish time comes from my own splits. The ghost is stored with the recording (`ghostStore.ts`, `fitnyx-roam:ghost`, by clientId), so it survives a kill and works offline; its dot is drawn only when its route starts within 250 m of mine. The result is kept on the device by activity id (`fitnyx-roam:race-results`), never sent to the server. Android's notification status line shows the gap; iOS's Live Activity draws that line with a "no location" icon, so iOS needs a native change in a store build first. "Best efforts in this Roam" on a Roam's page (`roamEfforts`) uses the backend's rule (`progress.BestEfforts`, consecutive whole-km splits): **change both together**; a crown = the Progress summary's record has this activity id.
- Replay (`replay.ts` pure timeline + `useReplayPlayer` + `RoamReplay`): uses the backend's `route_times` (seconds per route point; `[]` on Roams saved before 2026-10-12 → even pace). The line is a MapLibre `line-gradient` (source needs `lineMetrics`) coloured by speed (`routeRamp` theme colours) and revealed up to the playhead via transparent stops. Names: `name` is null unless the user changed it — the default ("Morning Run") is derived by `defaultActivityName()`, never stored.

**Workouts (`src/features/workouts/`, screens `app/workouts/`)** — one tab, segments Train · History · Exercises (`?tab=`):
- *Routine* = one saved workout (`/workout-routines`, a plan with `kind='routine'`); *Program* = predefined multi-day plan (activate = clone). Old routes (`/exercises`, `/workouts/select|customize|plans/[id]`) are redirects.
- **✓ on a row whose timer is running logs the time on the timer** (hold or cardio), never the target, and only that set: the row below keeps what it showed (`logPending`'s `actual`), or later sets would follow the early stop down (2026-11-06). On cardio it first asks for the distance (`Editor.logOnSave`): the row's prefilled distance is last time's, which put "0:08 · 3 km" in the log.
- Live logger: `logger/useWorkoutLogger.ts` (data, offline layer) + `LoggerScreen.tsx` (UI). Rows follow `exercises.tracking_type` (`model.ts`: `prefill`, `draftToLog`, `describeSet`).
- **The live logger saves sets on the phone first** (`{ localFirst: true }` on `offlineLogSet` / `offlineUpdateLog` / `offlineDeleteLog`, also cardio's `logRun`; 2026-11-29). On a weak signal NetInfo still says online, so the old online-first path waited out the 10 s timeout on every ✓. The set gets an offline id and a queued mutation marked `payload.live`; SyncManager sends it at once (`onOfflineQueueAdd`). Syncing only live sets doesn't fire `onOfflineSync` (`SyncResult.refresh`), or each set would refetch every open query. Finish first sends the workout's queued sets (up to 8 s, `flushSession`), else queues itself behind them; the sync engine holds a session's pause/resume/finish/abandon while an earlier change of it must retry. History edits stay online-first (the Grit pill refetches right after). `MAX_SETS_PER_EXERCISE` = the backend's 100.
- **Change a logged set through `draftToUpdate` (`model.ts`), never by hand.** The logger and the history screen each built the update themselves, and history's copy silently dropped `actual_assist_kg`, so editing assistance there said "Set updated" and changed nothing (found 2026-11-06). A new set field also has to reach `asLog` in `library/text.ts`, or history shows it as empty.
- **Reorder exercises by hold-and-drag on the card header** (2026-10-22): `ui/DragList.tsx` (`useDragList` + `DragItem`, Reanimated + Gesture Handler `Pan().activateAfterLongPress`, edge auto-scroll) with pure maths in `ui/dragOrder.ts`. The order changes only on drop (`lg.moveBlock(from, to)`), and shared values reset in a layout effect after the new order renders. Drag is off while a hold timer runs, because `hold.bi` is an index. ⋯ Move up/down stays as the screen-reader path.
- **The timer never auto-starts** (user rule): `startWorkout()` creates the session then pauses it ("ready" = paused with `total_duration_sec === 0`, `isReady()`); Start or the first ✓ resumes it.
- Every sheet (`ui/Sheet.tsx`) has ✕, swipe-down and tap-outside close. Its body **scrolls by default**; a sheet whose content is its own `FlatList`/`ScrollView` passes `scroll={false}` and lets that list shrink (`flexGrow: 0, flexShrink: 1`) — the exercise picker is one FlatList with search/chips as `ListHeaderComponent`. Before 2026-10-21 the body was a plain View: with the keyboard up, rows (e.g. Squat) sat under the Add button and couldn't be scrolled to.
- **Grit (2026-10-21)** = the workout score, computed only by the backend (`internal/grit`, rescored per week on every change) and returned on the session as `grit` + `grit_breakdown`. `workouts/grit.ts` mirrors its point values for the summary's lines (`GritCard`) — change both together. `grit: null` = not scored yet (finish still queued offline): show nothing, never a 0. The history detail refetches the session after a set change on a finished workout so its Grit pill updates.
- **Sheet keyboard handling: pad by `Keyboard` event height, not `KeyboardAvoidingView`.** Inside a `Modal`, KAV left ~the home-indicator height of the sheet behind the keyboard, and the old `position: absolute` sheet wasn't lifted at all. The sheet sits in normal flow inside a view padded by the keyboard height, so its `maxHeight: '90%'` is of the visible space.
- **Chrome `Button` uses `flexGrow: 1, flexShrink: 1`, never `flex: 1`.** `flex: 1` is basis 0, so a column (Sheet footer) measured the button as 0 pt tall and tall content ran under it. To keep a button content-sized in a row, override with `flexGrow: 0` — `flex: 0` no longer works because an explicit `flexGrow` beats the `flex` shorthand. Full-screen workout flows hide the bottom nav (`bottomNavLayout.ts`) because they have their own `BottomBar`.

**Guided cardio (`src/features/cardio/`, routes `app/cardio/`)** — 2026-11-06. Train → Cardio tile, or "Follow a guided program" on a cardio block in the logger:
- `programs.ts` = data only (15 programs by goal; effort is relative: `pace` 1 = comfortable, `climb` = % above comfortable). `machines.ts` maps effort to the console's dials (treadmill speed/incline, bike resistance/cadence…). `engine.ts`, `clock.ts`, `messages.ts` are pure and tested; `useCardioRun.ts` does the cues.
- The clock is worked out from timestamps in `RunState` (`store.ts`, saved on every change), so sleep, background and a killed app all resume correctly. Never count seconds in React state. Skip moves `skippedSec` (the program), not time trained.
- `LiveScreen` holds `useKeepAwake`. A run logs one cardio set at the end. It joins the open workout if there is one; otherwise it opens one (`ownsSession`) so the workout's clock covers it. Back in the logger, `takeFinishedLog` + `lg.attachLog` show the set without reloading (a reload would drop unlogged ad-hoc rows).
- A run belongs to its workout: `logRun` (`finish.ts`) is the one save path. Finishing the workout from the logger saves a run still going (30 s or more), discarding it drops the run, and `/cardio` clears a run whose workout ended elsewhere (`runIsOrphaned`; never while offline or still loading, when "no workout" proves nothing). One run at a time: a program can't start while one is saved. **"Don't save this run" drops the run, never sets:** a workout it opened is abandoned only if `workoutHasSets` is false (and true when it can't tell). The clock stops at the program's end (`completed`, `runResult`), not at "now", or a run forgotten overnight logs 9 hours; the backend rejects sets over 24 h. A session can't go back to "ready" once its clock ran (no server reset), so a dropped warm-up on a ready workout leaves it paused.
- Comfort settings and run history are device-local. Live −/+ carries over as next time's comfort (`learnedComfort`). Voice = `voice.ts`; it checks `requireOptionalNativeModule('ExpoSpeech')` first, because in dev even a caught failed `require` of a native module logs a red error.

**Today's workout (`src/features/workouts/today/`, route `app/workouts/today.tsx`; backend `internal/todayplan`, pure + tested)** — 2026-11-06. "Not sure what to train?" on Home and Train:
- `GET /today-workout?date&skip=` always works without AI: the rules pick the part most due (rest + how far under its weekly sets; never-trained counts as long rested; everything sore = an easy day, at most 4 exercises), add what the user pairs with it if that part still has room this week, and put the bigger part first. **No history = no weight: never invent one** ("pick a weight"). A blank profile location is read from the log, or a gym lifter gets bodyweight filler.
- **Targets come from `workingSets`, never from the top set** (found 2026-11-06: 60×10, 60×10, 80×1 gave 3 × 2 · 80 kg; a pyramid to 70×7 gave 4 × 8 · 70 kg). Working = heaviest load done twice; no repeat = the first set if it was the heaviest (drop set), else the middle. Warm-ups under 60% of the top don't count. Every working set must hit the target before weight goes up, else +1 rep on the weakest. Under half the target: lighter (Epley). 5+ past it: a bigger step. RPE ≥ 9.5: hold. 22+ days away: −10%, 61+: −20%, 120+: −30%.
- AI (8 s cap, 5 min off after a failure) may only reorder or drop exercises and write the reason and tip; `applyPolish` rejects anything else and logs why, and the rules' plan stands. It can never touch a number. Exercises go to it as **numbers, not uuids**: models garble uuids and that lost the whole answer on half of calls. Easy days keep the rules' reason (it wrote "hit hard recently").
- `GET /today-workout/alternatives?exercise&exclude=` = "Machine taken?": other equipment first (one machine under two names counts as the same; dumbbells and kettlebells are never "taken"), then same muscles + same move (shared title words) + named alternative + the user's own history. No duplicate names. Cardio stays cardio.
- **Judge a suggester by following it, not by reading one answer.** `TestSimulation_*` in `todayplan_test.go` runs weeks of plans for six profiles: one correct-looking plan hid 0 leg sets in 8 weeks. Keep them passing, and re-check on a real log with a throwaway `cmd/zz_*` limited to the signed-in account: never loop over other users' data.
- The server's session has no plan behind it, so a started plan's targets live on the phone (`today/store.ts`, `cacheKeys.todayRun`, matched by session id through `resolveId`). `useWorkoutLogger` builds planned blocks from it when the session has no `day_id` and rewrites it on every swap, removal or move, so they survive reopening. Assisted: the plan row's `target_weight_kg` is the assistance (`toPlanned`). History still names these workouts generically: the backend has no title for a plan-less session.
- `startWorkout`'s `beforeOpen` runs only for a new session, never when a 409 joins an open one, or the plan would attach to the wrong workout. With a workout open, the screen offers to open that instead.

**Adaptive program (`src/features/program/`, route `app/program.tsx`; backend `internal/program`)** — 2026-11-09, flag `adaptive_program` (default on):
- `/programs` API (`src/lib/api/programs.ts` mirrors `program_service.go` / `program_checkin.go`). Built from the starter rules; a plan with `source: 'adaptive'` and `weeks`. `AdaptiveProgramCard` on Train (replaces `StarterCard` while the flag is on) and Home (only with a program, never in `Entrance`).
- **The logger takes a program day's targets from `GET /programs/active/days/:dayId/targets`** (`loadProgramTargets` → `applyTargets` in `useWorkoutLogger`), asked only when the day is in the cached active program, and saved for offline. A row swapped since keeps its own targets (`exercise_uuid` must match).
- `useActiveProgram` runs `POST /active/checkin` once when `checkin_due`; a review the user hasn't opened is highlighted once (`useCheckinSeen`, `cacheKeys.programCheckinSeen`). `phaseKindFor` mirrors the backend's `PhaseFor` without the extra set (needs the level): change both together. Lighter-week rows carry `program_light` (phone only): the logger shows "Lighter week: keep these easy" instead of "Beat last time", which contradicted the lighter targets (found on Android, 2026-11-09). Lift changes show as percentages (`formatChange`): the estimated max in kg read as a weight never lifted.

**Free / Pro (`src/features/pro/`, route `app/pro.tsx`; backend `internal/entitlement`)** — 2026-11-10:
- One plan store (`pro/store.ts`: `useEntitlement`, `useIsPro`, `isProNow` outside React, `refreshEntitlement`) from `GET /me/entitlement`, saved with no expiry (`cacheKeys.entitlement`) so an offline Pro stays Pro. `loaded` false = unknown: never flash a lock (`useProGate().locked` is only true once known free).
- **Every Pro feature goes through `useProGate().run(action)`** (Pro runs it, free opens `/pro`) plus a `ProTag` when locked. The server enforces the same with **402 `pro_required`** (`isProRequired`); don't add a client-only lock for something the server serves free.
- Locked: meal photos, race your past self, the adaptive program (build, targets, check-in — a lapsed Pro sees `ProPausedCard`; `loadProgramTargets` returns null on free so the logger keeps saved targets), writing an AI report (reading stays free), AI meal plans (free users with no plan still get Nutrition: goals from `/plan` targets, logging, water — `logOnly` in `DietTodayScreen`), 12 of 15 guided cardio programs (`FREE_CARDIO_IDS`), remote share designs. Filo: 5 messages a day on free (`FiloAllowance`, composer blocked at 0, 429 `filo_daily_limit` → Filo's own message).
- **Inside a Modal (share sheet, Filo chat) don't push `/pro` while it stays open** — the screen opens hidden behind it. Close the modal first (chat), or say it inline (share sheet's notice).
- Codes: Settings → Invite code → `/pro?redeem=1` → `redeemInviteCode` (raw fetch, existing) then `refreshEntitlement`. Subscribe is "coming soon" until store billing.

**Referrals + Sparks (`src/features/referrals/`, route `app/referrals.tsx`; backend `internal/referral`)** — 2026-11-10:
- Settings → Plan → Refer friends, and Get Pro's "Or earn Pro free". One `GET /referrals` (`useReferrals`, `cacheKeys.referrals`): the user's 7-char code (Share; long-press copies), Sparks toward 30 (= 7 days of Pro, `POST /referrals/redeem` behind a `ConfirmModal`, then `refreshEntitlement`), referred friends with "n of 10 active days", and — until the user has entered a code (`canEnterCode`: `can_enter_code`, no deadline since 2026-11-10; once entered it can never be changed) — "Referred by a friend?" (`POST /referrals/apply`). A referred user sees `ReferredByCard` instead.
- **Admin-issued invite codes are called "Pro codes" in the app** (Settings row, `RedeemCodeCard`, Get Pro header); the backend and admin keep "invite". Each box catches the other's code by length (`codeKind`: 7 = referral, 10 = Pro) before calling the server. Shapes mirror backend `internal/referral`: change both together.

**Set types (`TrackingType`)** — 2026-11-06: `weight_reps`, `reps` (+kg), `duration` (+kg, weighted plank), `cardio` (time + distance + count-up timer), `assisted_reps`, `weight_distance`. Assistance has its own column (`assist_kg`): **less is better**, so it stays out of `weight_kg`, volume, e1RM and heaviest-weight records; the record is the lowest value ever (`prLogIDs`, `MinAssistByUserAndExercise`, `beatsBestAssist`). 0 = no help and is a real value, so never treat it as empty. On a routine row, `target_weight_kg` of an assisted exercise is the target assistance. Grit doesn't yet reward less assistance (reps only).

**Reports (`src/features/workouts/report/`, route `/workouts/report`)** — 2026-11-09. PDF (`pdf.ts`) and CSV (`formats.ts`) are built **on the phone** from one `GET /reports/data` read, so exports are unlimited; only the AI report is limited (backend: 1 per 7 days, 10 training days to unlock). Workouts and Roams go in one time-ordered log (`timeline.ts`), every entry dated with weekday + local start time (`dates.ts`, no Intl). The backend's report records (`recordLogs` in `report_repository.go`) must follow the same rule as `prLogIDs` (heavier, or less assistance) — change both. A new set field must reach `/reports/data` (`report.Set`) too: until 2026-11-09 `assist_kg` was missing there, so exported assisted sets showed no help.

**What to suggest next (backend `internal/nextup`, pure + tested)** — 2026-11-06. `GET /exercises/suggestions?current=…` returns `{ data, focus }`. Default: more of the part being trained. A switch needs a habit: at least 2 sightings, ≥ 50% of the times the user carried on from exactly this point (same part, same run length), and more than staying. Workouts that ended there don't count against it; cardio never extends or breaks a run. The picker opens on `localFocusPart` at once (also the offline answer), then follows `focus` unless the user touched a part chip. A swap passes `initialPart` and asks nothing.

**Diet (`src/features/diet/`, screens `app/diet/`)** — Today · meal detail · log food · insights (`/dashboard/diet` redirects):
- Goals come from the AI plan (`GET /diet`, cached 24 h on the device); what was eaten is `diet_meal_logs` (`/diet/logs`, `/diet/summary`, `/diet/foods`). Pure logic lives in `model.ts` / `insights.ts`.
- A logged plan meal = `source: 'plan'` + `plan_meal_index` (a swap logs the alternative under the same index). Food search uses the curated `foods` table (backend `seed_foods.sql`); quick add = `source: 'quick'`.
- Logs are idempotent on the device-made `client_log_id`: save online, else queue `LOG_MEAL`; delete drops a still-queued create, else `DELETE_MEAL_LOG` (404 = done). Screens merge queued changes via `mergeDayLogs`.
- **Meal photo (2026-11-09):** Log food → Snap your meal (`photo/PhotoEntry`, remote flag `photo_meal_log`, default on) → `/diet/photo` (`PhotoMealScreen`) sends a ≤ 1024 px JPEG to `POST /diet/photo` and shows the foods for editing; nothing is saved until Add, which logs through `saveMealLog` with `source: 'food'` (each photo item = the whole amount, qty scales it). The photo is never stored. Backend: `internal/foodphoto` (pure) grounds the model in the `foods` catalog **by name, not in the prompt** (the Groq free tier allows 8k tokens and 1k output tokens a minute for the whole app; listing the catalog made each photo ~4k). It uses the catalog only for the same household unit ("2 rotis" = 2 × "1 roti (40 g)") or when the model's kcal per gram is within 35% of the catalog's: models count rotis well but guessed 80 g each, and called cooked chickpeas the dry "Roasted chana" snack. 10 scans/day per user (`service.PhotoScansPerDay`, in-memory, refunded on failure); only the vision model (`GROQ_VISION_MODEL`, default qwen/qwen3.8-27b) reads images — the gpt-oss fallback rejects them. Camera permission already ships in every build (expo-image-picker's manifest + an iOS default text); don't edit `app.json` in an OTA-bound change (fingerprint).
- Water stays device-local (`src/lib/water.ts`). Plans saved before 2026-10-14 have no `veg`/`ingredients`/`steps`/alternative nutrition — every screen must work without them.

**Progress tab (`src/features/progress/`, route `app/dashboard/index.tsx`) + profile tab (`src/features/profile/`, route `app/me.tsx`)** — 2026-10-19:
- The dock is Home · Workouts · **Roam** (raised centre) · Progress · Profile. **Filo has no dock button** (user rule, 2026-12-15): the chat opens from Home's `FiloCard` (daily insight + an "Ask Filo" message field). `/roam` is a tab root: the large title when opened from the dock, `PageHeader` with back when pushed (Home's goals, cardio, Arena). Settings is no longer a tab: `/settings` is pushed from the profile's gear and keeps the profile tab selected. `/achievements` redirects to `/trophies?tab=badges`.
- One range drives every Progress view: presets 7D/30D/3M/1Y or a custom range of at most 366 days (`range.ts`, pure + tested). Day/Week/Month grouping is done **on the device** from `GET /progress/daily` (one row per active date), so switching grouping never refetches. Each request covers the range **plus the equally long period before it** (for "vs the N days before"), hence the backend's 732-day cap on `/progress/daily`.
- `GET /progress/strength?from&to` (sets per muscle group, top-lift e1RM points) is fetched only when the Strength view opens; `GET /progress/summary` (weekly streak, lifetime totals, records) feeds Overview, Roam, the Trophy case and the profile. Badges are computed on the device from the summary (`records.ts`).
- Body reads the Body stats screen's caches (`bodyMetricsHistory` holds the raw payload: an array or `{ data: [] }`); Fuel reuses the diet hooks (`useDietSummary`, max 366 days since the backend change).

 — achievement images after a Roam (detail screen) or a workout (summary): `cardData.ts` (pure, tested: stats, playful facts, receipt rows, per-set loads) → `ShareCard` picks a template from `cards/` (Glow · Photo · Sticker · Paper · Receipt/Splits; Story 360×640 / Post 360×450 logical, `SAFE` keeps clear of Instagram's UI) → `react-native-view-shot` → `expo-sharing` / `expo-media-library` (save only). Palette lives in `colors.share` (same in both themes); display type is Anton.
- Card visuals (route / set bars) sit in `Measured`, which hands them the exact leftover space — fixed heights overlapped the text on tall routes and long workouts.
- Tile the grain with `Grain` (a grid of images): `resizeMode="repeat"` drew one tile, a visible lighter square.
- Anton fills its whole line box: a label right above a big Anton number needs `marginBottom` (~5) or it touches the digits.
- **Remote designs (2026-11-01)**: `remote/` renders extra looks from the backend catalog (`GET /share-cards/catalog`, published with backend `cmd/share-cards`) — data only (9 block types, `#RRGGBB`, HTTPS PNG/JPEG/WebP), never code. `remote/schema.ts` mirrors backend `internal/sharecards/catalog.go` rule for rule and both test the same sample (`remote/examples/catalog.json` = `testdata/catalog.json`) — **change both together**. A malformed publication is dropped whole and the last good one (cached, no expiry) stays; a remote image that fails falls back to Doodle. New block types/bindings need an app release: older apps reject the whole catalog, so add them to the app first and publish designs using them only once that version is out.
- Hand-drawn card colours are `colors.share.sketch` (`SKETCH` in `cards/sketch.tsx` is an alias) — add new tones there, not as hex in a card.
- Review card design with realistic data (6 exercises / 18 sets); the test account's 1–2-set workouts hide layout problems. A temporary `app/zz-*` preview route works — delete it before committing.
- view-shot's `width`/`height` are **points** (multiplied by the pixel ratio): pass `1080 / PixelRatio.get()` — passing 1080 gave 3240-px, 10 MB files.
- Never pass `allowsEditing: true` to `launchImageLibraryAsync` on iOS, and never call `requestMediaLibraryPermissionsAsync` before it: editing makes expo-image-picker use the legacy `UIImagePickerController` instead of PHPicker (1–2 s to open, reported 2026-10-20), and the library picker needs no permission. Crop with `expo-image-manipulator` instead (`app/profile.tsx` `selectImage`).
- The app's toasts render **under** RN `Modal`s (the `Sheet`), so give feedback inside the sheet.
- **One toast for the whole app** (`src/features/workouts/ui/Toast.tsx`, 2026-10-22): a dark `c.card` card above the dock (and above the active-workout mini-player; above a screen's own bottom bar on routes without the dock; above the keyboard) — never at the top, where it covered headers and back buttons. `toast(message, 'success' | 'error')` adds a mint check / red alert icon; plain = info. Outside the provider (root overlays like `ActiveSessionIndicator`, the back handler) use `showToast`. A floating bar taller than a normal action bar (the logger's `RestBar`) must call `useToastLift(height + gap)` while shown, or toasts land on top of it.
- **No `Alert.alert` and no `ToastAndroid`** — Android draws them as white system boxes, off-theme. Messages → `toast`; real choices → `ConfirmModal`; feedback raised while a `Modal` is open → inline text in that modal (a toast would hide under it).
- Never add Android `READ_MEDIA_*` (Play photo-permission policy): saving needs none on Android 13+; they're in `android.blockedPermissions` and the media-library plugin uses `granularPermissions: []`.
- `android.blockedPermissions` also strips `RECORD_AUDIO` (expo-image-picker adds it; the app never records) and `SYSTEM_ALERT_WINDOW` (Expo template; the debug manifest keeps its own copy for the dev overlay). Keep `WRITE_EXTERNAL_STORAGE`: expo-media-library needs it to save share cards on Android 8–9 (minSdk 26). Check the final list with `npx expo config --type introspect --json` (entries with `tools:node="remove"` are dropped).

**Completion screens (`CompletionHero`, `src/features/completion/`, `RoamCompletionHero`)** — 2026-11-06. A map in a scrolling page takes `inScroll`: one finger scrolls the page, and the map's Move button turns dragging on. `/roam/<id>?new=1` means just saved (check + "saved" + Done); opened from a list it's plain history (Share only). Keep text at 12 pt or more here; XP sits right under the result on both screens.

**Plan (`src/features/plan/`, route `app/plan.tsx`)** — 2026-10-20: what the onboarding answers turn into. `GET /plan` (backend `internal/fitplan`, pure + tested) returns daily calorie/macro targets (Mifflin-St Jeor → TDEE → goal adjustment), a schedule (days, minutes, time → reminder time), avoid/eat-more guidance and a rule-based starter program preview; `POST /plan/starter-program` saves it as the active plan (`source='starter'`, replaces an earlier one, doesn't count toward the 2-plan limit). Filo's fixed context, the daily insight (training vs rest day) and diet generation (must hit the calorie target, one retry) read the same numbers.
- Shown on: `/plan?welcome=1` right after onboarding, Home `PlanTodayCard` (one-time "new" state for older users) + the no-program hero, Train `StarterCard`, Diet setup (wizard pre-filled from `diet_defaults`), Fitness profile link.
- Onboarding Schedule screen is backend step **13** but shown after Frequency: `STEPS[i].id` is the backend number, `resumeStepIndex` maps numbers → positions, and 13 from the backend still means "all filled". Never renumber steps 9–12 (old app versions send them).
- `plan/data.ts` must not import `src/lib/reminders` (notifee crashes jest for every screen that reads the plan); reminder helpers live in `plan/reminder.ts`. Daily reminders take optional `days` (0 = Sunday) → one WEEKLY trigger per day.
- Starter exercises are curated per movement slot in `fitplan/starter.go` with hand-tagged knee/back/shoulder stress (the catalog has no injury data). Check new UUIDs against the live catalog; missing ones are skipped at runtime.

**Goals + calories burned (`src/features/goals/`)** — 2026-10-20:
- `GET/PUT /goals` (backend `goals_handler.go`, table `user_goals`): daily distance / burn / steps goals + the user's own diet calories / protein. PUT merges (left out = kept, `null` = cleared). Activity goals are **daily totals**: distance + steps from Roams, burn from Roams **and** workouts (`/progress/daily` → `kcal_burned`, `steps`).
- Calories: backend stores `kcal` when a Roam is saved (`activity.Kcal`: MET by type + speed × weight × moving time) or a workout finishes (`fitplan.WorkoutKcal`, training intensity); nil without a body weight. **All kcal are active (net) calories: `ActiveMET = MET − 1`** (since 2026-11-03; gross MET counted resting burn — a 600 m walk showed 36 kcal instead of ~24 — and was exported to Apple Health as active energy). Rows saved before then keep their gross number. `src/features/roam/calories.ts` mirrors `internal/activity/calories.go` for the live number — **change both together** and re-run the numeric parity check (0 mismatches over random inputs, as for geo.ts).
- Diet goals replace the plan's on the backend inside `fitplan.ComputeTargets` (so `/plan`, Filo and diet generation follow) and on the device via `withDietGoals()` (Diet Today, meal detail, Progress Fuel).
- **Today's steps/kcal on the device (`withDeviceToday`, 2026-12-06):** steps = max(server Roams, Health, the iPhone's own CoreMotion count since midnight via `readPhoneStepsToday`); kcal = max(server + `stepsKcal` for steps outside Roams, Health active energy). So without Apple Health the iPhone's steps and their calories still count. Android has no step history without Health Connect. `useTodayActivity(weightKg)` re-reads every 30 s while focused.
- A Roam's goal state lives in `roam/goalTracker.ts` (AsyncStorage `fitnyx-roam:goal-tracker`): created on Start with today's totals before the Roam + weight; `syncRoamNotification` calls `checkGoalMilestones`, so halfway/done notifications also fire from the background GPS task, once each.

**Friends (`src/features/friends/`, route `app/friends.tsx`)** — 2026-10-21, backend `/friends` (`migration_friends.sql`):
- Mutual friends (request → accept), blocks, username prefix search. Entry: the profile's Friends button (count + dot for waiting requests); `/friends?tab=friends|requests|find` keeps the profile tab selected.
- Everything is keyed by user id — a username change needs no handling here. Names are shown only to friends and to people who sent you a request (`name: null` otherwise); a block by the other user looks like "not found".
- `normalizeSearch` mirrors the backend's rule — a query that can't be part of a username is never sent. Changes need a connection (`applyFriendChange` checks `isDefinitelyOffline`); lists hydrate from `cacheKeys.friends` / `friendRequests`.
- Confirmations inside a `Sheet` stay in that sheet (`FriendMenu`): opening a second Modal while the sheet closes is dropped on iOS.

**Arena (`src/features/arena/`, route `app/arena.tsx`)** — 2026-10-22, backend `/arena` (`migration_arena.sql`):
- Leaderboards Grit · Stride · Ride × Friends / Global × Today / This week / All time. Always send the user's **local** date (`localDateKey`) — "today" and "this week" are theirs. Stride/Ride scores are metres (`formatScore` shows km).
- Everyone can view Global; only users who switch on "Show me on Global" (`PUT /arena/settings`) are ranked there (`me.rank` null otherwise). Strangers' `name` is null — show `@username`.
- Ways in (all open `/arena`, never another screen): Home `ArenaHomeCard`, the profile's Arena button (next to Friends), the Progress header's `ArenaPill`. Before 2026-10-22 the Home card sent users without friends to Find friends, so they could never reach the Arena or Global — keep every entry pointing at the Arena itself; the Arena's `AloneCard` handles "no friends".
- Screen hierarchy: board tabs → one filter row (`ToggleGroup` scope + period) → one-line scoring hint → `ArenaHero` (the big rank is the one hero; unranked shows the words as the headline, never a 52pt "—"; a no-score state gets the board's single primary action) → list. "#1 of 1" is never shown: alone → "Just you so far" + `AloneCard` (Find friends is secondary). Lucide `Crown` for #1 — no emoji medals.
- Screen tests must stub `SegmentedControl` (Reanimated doesn't load in jest).

**Squads (`src/features/squads/`, route `app/squads.tsx`)** — 2026-12-16, flag `squads` (default on), backend `/squads`:
- Up to 5 friends, one weekly goal; the week counts when everyone does their part. `needed()` (`model.ts`) mirrors the backend's `squad.Judge`: someone who joined mid-week counts from Monday, so they're left out of "1 of 3 done" and can't be nudged. Change both together. `forWeekOf` clears last week's days from a saved copy.
- Every change answers with the whole new state (`useSquad().run`). Ways in: Home card (high up with a squad or invite, else at the bottom), Friends tab, notifications. Squad notices are in-app only: there is no push.

**Supersets (`workouts/supersets.ts`)** — 2026-12-16: neighbours with the same `superset_group`. The logger takes turns (`currentIndex`, `partnerWaits`) and rests only at the end of a round. An exercise the user opened themselves stays with its own superset (`nextInSuperset`), even when an earlier one isn't finished. Links made mid-workout live on the phone (`logger/supersetStore.ts`).

**Rest alert (`src/lib/restAlert.ts`)** — 2026-12-16: a notification at the end of a rest when the phone is locked or another screen is open; `RestBar` cancels it while it's on screen. **Without "Alarms & reminders" access Android delays it by up to 75% of the rest** (measured: 15 s late on a 20 s rest, 0 s late with access), so `ExactAlarmHint` offers the setting under the rest timer.

**One streak everywhere:** weeks in a row (`progress/weekStreak.ts`, from `GET /progress/summary`). Don't add a day streak again: Home, Train and the workout summary once showed different numbers.

**Usage counts (`src/features/usage/`)** — 2026-12-16, flag `usage_counts`: how often each part is opened, counted on the phone and sent at most every 5 minutes. A new feature needs its name in `USAGE_FEATURES`, the backend's `usage.Features` and the admin's `src/lib/usage.ts`. Counts only, never content.

**Store listing:** `docs/store-listing.md` has the Play listing text, every form answer and the iPhone to-do list. The privacy text exists twice (`app/privacy-policy.tsx` and the backend's `legal_handler.go`): change both together, and the data-safety table with them. Filo's answers must stay reportable (`ReportAnswer`): Google Play requires it.

**Notifications (`src/features/notifications/`, route `app/notifications.tsx`)** — 2026-10-22, backend `/notifications`:
- The Home bell and the center share a paginated TanStack Query inbox per account. The first confirmed page is saved for offline use. Pending actions update both views and roll back on error.
- Opening the inbox leaves notices unread. Tapping a notice marks it read and opens its destination. Each row offers read/unread and confirmed deletion through its menu, with swipe left as a shortcut. Inbox actions include marking all read and clearing read items across pages.
- A change that cancels a running refresh must read the list again (`interrupted` in `data.ts`), or new notices wait for the next focus. Opening a notice marks it read with `quiet`: offline, that failure shows no toast.
- No remote push yet: `@react-native-firebase/app` is installed but there is no messaging module, no Android `google-services.json`, no APNs entitlement (free Apple accounts can't use push).

**Posts + feed (`src/features/feed/`, routes `app/feed.tsx`, `app/post/[id].tsx`; backend `/feed`, `/posts`, `internal/social`)** — 2026-12-09, remote flag `social_feed` (`useSocialFeed`: on in dev, **off in store builds until the backend with `migration_posts.sql` is live** — an older backend 404s `/feed`):
- Nothing is posted on its own: "Post to your feed" (`PostComposerCard`) under a Roam's page and the workout summary; title prefilled by `smartTitle` ("Leg day · 2 PRs"), Friends / Only me, Show map for Roams. One post per Roam / workout (409 `ALREADY_POSTED` returns the existing post).
- Props (the like) and comments are **optimistic and work offline**: `queue.ts` (`CREATE_POST` / `SET_PROPS` / `ADD_COMMENT` / `DELETE_COMMENT`, all idempotent server-side via client ids or PUT/DELETE), sent by the sync engine through `sync.ts`. A post of a Roam still uploading (`pending-<client id>`) or a workout started offline waits ("Source not yet synced") until `resolveId` gives the server id — SAVE_ACTIVITY maps `pending-…` → server id for this. Screens apply queued changes with `withPending`.
- **Every post on screen comes from one shared state, `feed/live.ts`** (2026-12-16). Before it, each tap sent its own request (they could land out of order), the post page opened from an older saved copy, and a read that began before a tap overwrote it, so a like flickered or reverted after opening the post. Rules: take `const since = tick()` **before** a fetch and pass its answer through `reconcile(post, since)` / `reconcileComments`; give or take Props only through `changeProps` (`propsSender.ts`: one request at a time per post, the last tap wins); comments through `commentSending/Sent/Queued/Failed/Deleted`. Never set a list straight from a server answer. Cards are `memo`: keep `PostCardActions` the same object between renders.
- `workout.top` (3) + `workout.more` are all the exercises (`postLifts`), `props_from` the newest three givers without the viewer (`propsFaces` adds you): mirrored with the backend's `PostWorkout` / `PostView`. The first lift and a count of the remaining exercises expand in place. The post page shows the full list. Until 2026-12-16 the server sent only three, so no screen could show the rest. Post colours are `colors.feed`.
- A post arriving above the reader keeps the list in place (`maintainVisibleContentPosition`) and shows `NewPostsPill`. Start at index 0 because FlatList adds the header itself. The Android feed and author lists use an opaque dock to avoid resampling the moving list for each blur layer.
- Feed filters (`useFilteredFeed`) show the loaded matches at once and ask `GET /feed?filter=` only when the whole feed isn't loaded. Until it answers, `hasMore` stays true: "That’s everything" showed before the server had replied (2026-12-16). The end of a short list calls `loadMore` during the first read, so it must do nothing then.
- **Don't build an `Animated` interpolation during render when a native event drives it** (`HomeHeader`'s bar, 2026-12-16): a re-render while the pages were sliding made a new native node that missed the last events, and on Android the bar stayed between Today and Feed. `useMemo` it on the measured positions.
- In a test, mock `useAuth` with **one** object, not a new one per call: hooks keyed on `user` reload for ever and the test hangs.
- ⋯ (`PostMenu`) does every step in one sheet (edit, delete, mute, report) with inline errors — toasts hide under a Modal.
- Routes are trimmed **server-side** (`social.TrimRoute`, 200 m off both ends, also for the author); the card draws them with `RouteLine` (SVG, no tiles). Mute lives on Friends (`FriendMenu` → Mute posts). Notifications `post_props` / `post_comment` open `/post/<id>`.
- **Home is two pages, Today · Feed (2026-12-15):** `HomeScreen` (swipe pager) + `HomeHeader` (title tabs; the count on Feed = friends' posts since the last look, `cacheKeys.feedSeen`). `MobileHome` is only the Today page, `FeedPage` only the Feed. The feed is read once (`useHomeFeed`) for both the count and the list. Flag off → Today alone. `/feed` without `user_id` redirects to `/?tab=feed`; `/feed?user_id=…` is one person's posts. Tapping Home in the dock goes to the top, then from Feed to Today (`reselectHome`); Android back goes Feed → Today before the exit prompt (`handleHomeBack`), both through `homeTabs.ts`. Posting starts from the Feed's share row (`ShareActivitySheet`: pick a recent workout or Roam, then words) as well as the summaries.
- **Refreshing a paged list must not drop the pages already loaded** (2026-12-16): the feed reloads on focus, and replacing it with page one sent you from post 25 to post 15 after opening a post. `refreshedPages` (`feed/model.ts`) keeps the older pages; test lists with more than one page (20). Focus doesn't fire when the app returns from the background: `useReturnRefresh` does (feed and bell after 1 min away, Today after 10). Every screen that loads by id needs a state for "couldn't load" as well as "gone": the post page ignored `failed` and showed its loader forever offline.
- **`maestro test … | grep FAILED` printing nothing isn't a pass:** on Android its driver never started and the flow "finished" (2026-12-16). Trust only the screenshots a flow took. Run long device walks under `caffeinate -i`.
- **A horizontal list inside Home needs `nestedScrollEnabled`**, or on Android the Today/Feed pager takes the swipe.
- A box inside a card uses `c.background`, not `c.surface`: in light mode `surface` and `card` are both white and the box disappears (route picture, lifts list and skeletons, 2026-12-15).
- Profile: "Your posts" (`/feed?user_id=me`). Feed screen tests stub `@/src/lib/api/posts` with a Proxy.

**Year recap (`src/features/recap/`, route `app/recap.tsx?year=`)** — 2026-12-09, remote flag `year_recap` (default on):
- Worked out **on the phone** from one `GET /reports/data` (1 Jan → today, or → 31 Dec once over; the backend allows 366 days) plus `/progress/daily` for kcal; only the small result is saved (`cacheKeys.yearRecap`, `recap:v2:` — bump the version if the `Recap` shape changes). No backend endpoint.
- `model.ts` (numbers) and `slides.ts` (wording; empty slides left out) are pure and tested. Volume = weight × reps of non-warm-up sets; assistance never counts. Grit isn't in report data, so the recap has none.
- `RecapHomeCard` shows 1 Dec → 15 Jan (`recapYear`) and reads only the saved recap — never fetch the year's sets on Home. Slides use `colors.share.night` with Inter numbers; the exported story card (`RecapShareCard`, 360×640 via `captureCard`) uses Anton.
- Never put `adjustsFontSizeToFit` on Anton text in a card: Anton's line box is ~1.5× its size, so with a smaller `lineHeight` iOS shrinks it to a fraction (the share card's 150 pt day count drew ~40 pt, found 2026-12-09). Size it to fit the widest value instead.
- "Most trained" is a body part (`partOfMuscle` → `partLabel` from `workouts/model.ts`), never a raw `primary_muscles` name (it said "outer bicep").

**OTA updates + remote app config (`src/features/appConfig/`)** — 2026-11-02:
- **OTA (expo-updates + EAS Update):** `runtimeVersion` policy `fingerprint`, channels `production` / `preview` / `development` in eas.json. Updates download at launch (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`) and on return to the foreground (`ota.ts`, at most every 30 min), and apply at the **next cold start** — never `reloadAsync()` mid-use (it would cut off a workout / Roam screen). Only builds made after 2026-11-02 can receive updates.
- **Publish only with `npm run update:production -- "message"`** (or `update:preview`; add `--dry-run` via `node scripts/publish-update.js production "msg" --dry-run` to build + check without uploading). Never run bare `eas update`: it bundles with the local `.env`, whose `EXPO_PUBLIC_BACKEND_URL` is `http://localhost:8080`, and eas.json's build-profile `env` does not apply to updates — every installed app would call localhost. The script bundles with `EXPO_NO_DOTENV=1` + the profile env, requires the profile's backend + Supabase URLs in each bundle, then uploads with `--skip-bundler`. The code's own `localhost` fallback is always in the bundle, so never check for its absence.
- **An app without `EXPO_PUBLIC_SENTRY_DSN` in its bundle never starts Sentry and sends no crash reports.** It lives only in the EAS `production` environment, not in eas.json or `.env`, so until 2026-12-20 every OTA update and every locally built APK shipped without it. The publish script now reads it from EAS, checks it is in each bundle, and uploads source maps before publishing. `SENTRY_AUTH_TOKEN` comes from the shell or the Mac Keychain (`fitnyx-sentry-auth-token`); EAS keeps its own copy secret. Pass the DSN in the environment when building an APK locally.
- **Publishing from a fresh worktree: copy the gitignored `GoogleService-Info.plist` in first**, or the iOS fingerprint changes and the update misses iOS builds. Compare both runtimes with `eas update:list --branch production`.
- An update reaches only builds with the same fingerprint. The fingerprint changes with native deps, config plugins, `app.json`, `patches/`, `modules/`, **`eas.json` and `.gitignore`** — after changing any of them, ship a new store build; `npx expo-updates runtimeversion:resolve --platform android` prints it.
- **The fingerprint must match between this Mac and EAS**, or the build fails at "Configure expo-updates" ("Runtime version calculated on local machine not equal…") and OTA updates published from here go to the wrong runtime. Editor/Gradle junk in `node_modules` caused this on 2026-11-04 (`.classpath`, `.project`, `.settings`, `bin`, sub-project `build/`): `.fingerprintignore` covers it. New mismatch: read the diff in the EAS log and add the path, but check it against a clean `npm ci` first — packages can ship real `build/` folders (`@sentry/react-native/android/replay-stubs/build`). Test: `npx expo-updates runtimeversion:resolve --platform android` must equal the value EAS logged.
- **Remote config:** `GET /api/v1/app-config` (public, plain `fetch` in `src/lib/api/appConfig.ts` — signed-out users must see a forced update too), edited in the admin dashboard's App Config page. `model.ts` mirrors backend `service.AppConfigResponse` — change both together. `store.ts` keeps it in a module store (`useAppConfig`, `useAppNotices`, `useFeatureFlag(name, fallback)`), saved with no expiry under `cacheKeys.appConfig`. A failed or malformed fetch never blocks.
- `AppGate` (last overlay in `app/_layout.tsx`) covers the app when the **native** version (`expo-application`, not an OTA) is below `min_version` (store link: config's, else the Play listing; iOS has no default, so iOS is never blocked without `update_url_ios`) or when maintenance is on. Maintenance is honoured only from a fetch made during this run, so a saved copy can't lock an offline user out; a forced update applies from the saved copy too. `AppNoticeCard` on Home shows "update available" (`latest_version`) and the banner, each closable per version / text.

**Privacy policy lives in two places: `app/privacy-policy.tsx` and the backend's `legal_handler.go` (the store listing links the web one) — change both.** It said routes were "visible only to you" for weeks after posts could show them (VAPT, 2026-12-10). Anything newly visible to other users (posts, Arena, a new map or photo) needs a line there. Posts show a Roam's map only when the user turns it on (composer default off, server default off).

**Supabase (`src/lib/supabase.ts`):**
PKCE flow, AsyncStorage session persistence, auto-refresh pauses when backgrounded.

---

## File structure rules

- New screens → `app/` (Expo Router conventions)
- New shared components → `src/components/ui/`
- New feature code → `src/features/<feature>/`
- New API domain calls → `src/lib/api/<domain>.ts`
- New cache keys → `src/lib/cache/keys.ts` only — never inline strings

## Feature modules (`src/features/`)

`appConfig` · `arena` · `auth` · `cardio` · `dashboard` · `diet` · `feed` · `friends` · `goals` · `notifications` · `onboarding` · `plan` · `pro` · `profile` · `progress` · `recap` · `referrals` · `roam` · `share` · `workouts`

## UI primitives (`src/components/ui/`)

Button, Card, Input, Screen, PageHeader, ConfirmModal, Logo, LoopingLottie (decorative looping Lottie that pauses when its screen is unfocused — use it instead of `LottieView autoPlay loop`)

**Edit forms use `SaveBar` + `useSaveState`** (2026-11-10, Edit Profile and Fitness Profile): Save is off ("No changes to save") until a field differs from what was loaded or saved, shows a spinner while saving and "✓ Saved" after, errors sit right above it, and leaving with unsaved edits asks "Discard changes?". Call `markLoaded()` / `markSaved()` after the state updates they follow. Before this the success text appeared at the top of the page, off screen, and users couldn't tell a save happened (reported 2026-11-10). A form that reloads on `user` object changes resets itself after `profileUpdated`: key the load on `user?.id`.

Global overlays (root level): BottomNav, ActiveSessionIndicator, AICoachChat, BackendKeepAlive, SyncManager

## Fonts

- Anton 400 — FITNYX wordmark/logo only
- Inter 400/500/600/700/800 — all UI text, including big stat numbers: `Inter_800ExtraBold` + `fontVariant: ['tabular-nums']` (Progress `BigNumber`, logger clock). Anton on in-app numbers looked squashed and was reported as a display bug (2026-10-20); only share cards use Anton for numbers.

---

## Coding rules — never break these

- `fetchWithAuth()` for every API call — never raw fetch
- `useThemeColors()` for every color — never hardcode hex values
- Green **text and icons** use `c.accent`, never `c.primary` — `primary` (#5fc793) is a fill colour (buttons, bars, map lines, switch tracks) and is too light on light mode's white cards. Both are the same green in dark mode, so the mistake only shows in light mode (Roam XP, Settings icons, water icons were pale until 2026-11-03).
- Named exports only — never default exports
- Cache keys in `src/lib/cache/keys.ts` — never inline strings
- Cached data fetching in components: `cacheGet` → fetch on miss → `cacheSet` (no `useCachedQuery` hook exists)
- Components over ~150 lines should be split

---

## God Mode — working rules (follow every time)

**Zero guesswork**
- Never edit from assumed contents — Read the actual file first
- Function/API/type not in context → grep for it; never infer signatures
- Ambiguous requirement or constraint → ask, don't guess
- Plan fails or bug appears → discard the assumption, check logs/actual state; zero ego

**Cross-repo sync** (mobile ↔ Go backend ↔ admin dashboard)
- Before editing, state which repos are impacted and any breaking changes
- API request/response shapes must stay aligned: Go handlers ↔ mobile `src/lib/api/*` types
- DB schema is owned by the Go backend (SQL migrations) — admin Prisma and mobile follow, never lead (see `db-migrate` skill)

**Execution loop — every task**
1. **Discovery**: read/grep the actual state of all relevant repos
2. **Impact analysis**: list repos/services touched + potential breaking changes
3. **Plan**: multi-file or non-trivial change → list files + blast radius before editing; public API contract change → wait for user confirmation
4. **Implement + verify**: task is incomplete until checks pass

**Always build on the latest build and branch** (user rule, 2026-11-06)
- Before new work: `git fetch`, and check this session's open PRs. Merge finished work first if the user agrees, or branch from the newest branch. Cutting `feat/todays-workout` from `main` while the dock blur sat in unmerged #79 took the blur off the simulator, and it was reported as broken.
- Before testing or showing anything: confirm which branch Metro is serving. If something the user has already seen can't be in the build, say which thing, before they test.

**Scope discipline**
- Smallest change that solves the problem — no drive-by refactors, no speculative abstraction, no reformatting untouched lines, no placeholder TODOs
- Fix needs a big change → state why before writing it
- Find the pattern: match a similar existing feature exactly; extend existing modules before creating new files
- Check `src/lib/api/` before writing any API call

**Done = verified**
- Mobile: `npx tsc --noEmit && npm test` · Backend: `make test` · Admin: `npm run build`
- Report failures honestly — never paper over a red test

**Output style**: 1–2 sentences per action; let diffs and passing tests speak.

---

## Slash commands

- `/project:add-feature` — adds a full-stack feature with plan-first approach
- `/project:review` — audits code for bugs and pattern violations
- `/project:sync-api` — maps all backend endpoints vs mobile API calls

---

## Mistakes log

_Claude updates this section automatically when corrections are made._

### Fitness profile (found 2026-10-20)

- **`PUT /fitness-profile` merges into the stored profile** (fields left out keep their value). It used to replace the whole JSON, and the Fitness Profile screen never sends `workout_frequency` / `workout_location` / `preferred_intensity` / `motivations`, so one save wiped those onboarding answers. Keep it a merge.
- **Goal ids are the onboarding ones** (`lose_fat`, `build_muscle`, `improve_strength`, `improve_flexibility`, `improve_health`, `reduce_stress`). The Fitness Profile screen used `lose_weight`/`endurance`/`flexibility`/`wellness`; old rows are mapped by `fitplan.NormalizeGoal` (backend) and `LEGACY_GOALS` (screen). Never send `primary_goal: ''`.

### TypeScript / Jest

- **RNTL `render()` already wraps its update in `act`.** Do not put `render()` inside an outer async `act`; React 19 can report “Can't access .root on unmounted test renderer.” Render first, then await effects separately.

- **Never use native dynamic `await import()` in src/** — jest throws `A dynamic import callback was invoked without --experimental-vm-modules` at runtime, silently breaking any code path that catches the error (e.g. fetchWithAuth's re-register). Use lazy `require('...') as typeof import('...')` instead (Metro handles it; jest executes it).
- **Inside `waitFor`, assert on counts/booleans, not element arrays** — `expect(UNSAFE_queryAllByType(X)).toHaveLength(0)` pretty-prints fibers on each failed poll and timed out on CI (BottomNav reduce-transparency test, 2026-10-19); use `.length).toBe(0)`.
- **Inside `waitFor`, never assert absence with `expect(screen.queryBy…()).toBeNull()`** — each failed check pretty-prints the whole React fiber (~1 s), so `waitFor`'s 1 s timeout runs out after one check: passes locally, fails on the slower CI runner (LibraryTab test, 2026-10-14). Use `.not.toBeOnTheScreen()`.
- **Never pipe `npx jest` into `grep … | head` while debugging.** If Jest can't exit (a React Query client's GC timer is still open), the pipe stays open and grep's block buffer shows nothing, so finished tests look like a hang (lost ~15 min on 2026-10-19). Redirect to a file (`> log 2>&1`) and read it; in tests that render a `QueryClientProvider`, `clear()` every client in `afterEach`.
- **New `app/` routes fail `tsc --noEmit` with typed-routes errors until `.expo/types/router.d.ts` regenerates** — `expo export` does NOT regenerate it; run `npx expo start` briefly (or let the dev server run) after adding/removing route files. CI is unaffected (no `.expo/` = loose types).

### Android review (2026-12-20)

- **A set counts only if something was done** (`setDone` in `workouts/logger/rows.ts` ↔ backend `UserExerciseLog.Done()` / `doneSetSQL`): 500 kg × 0 reps became a personal record. Any new query or screen that looks for bests needs the same check — change all together.
- **XP: from 21 Dec 2026 a workout under 10 minutes earns part of the 300 base** (`workoutXp` ↔ backend `xpBaseSQL`; both check the finish date, so older totals stay). Change both together.
- **Unlogged logger rows are saved on the phone** (`logger/rowStore.ts`, `cacheKeys.sessionRows`), so added exercises, extra rows and typed numbers survive a restart. A new field on a draft row is saved with it; a new kind of row change must go through the blocks for `toSaved` to see it.
- **A Roam in progress shows on every tab** (`RoamIndicator`), and tracking restarts when the app opens after being killed. Content and toasts above the dock clear `useOverlayInset()` (workout player + Roam bar), never `useWorkoutOverlayInset()` alone.
- **`dropStaleStart` (geo.ts) drops a cached first GPS position** (one point across town drew a line over the map and added its height to the climb). Run it before any distance, map or upload.
- **Interval reminders go through `intervalTimes`**, one daily trigger per time and spread out evenly when there are too many: the old repeating trigger ignored the active hours.
- **Emptying a profile field needs `clear: ['last_name', …]` on `PUT /users/me`** (first_name, last_name, phone, avatar_url). An empty value alone keeps the saved one, because older apps send fields that failed to load as empty.
- **Fitness profile values go through `profile/fitnessProfile.ts`** (days `mon`, injury ids, equipment sets, diet aliases): the screen wrote "Mon" next to onboarding's "mon", so two picked days became five. Username wording and rules: `profile/usernameRules.ts` for onboarding and Edit Profile. Body entry limits: `src/lib/bodyLimits.ts` ↔ backend `metric_handler.go`.
- **Phone-only data is backed up** (`src/lib/backup.ts` ↔ `/me/backup`, table `user_backups`): water (60 days), reminders, units, Filo's language. It reads the server copy once per sign-in before sending anything, the phone's own value always wins, and it fails silently. A new phone-only setting worth keeping goes into `backupKeys`; the body is capped at 96 KB. Compare with sorted keys: jsonb hands them back in its own order.
- **Dates are `en-GB` ("20 Dec 2026"), numbers `en-US` ("1,234")**, never `en-IN` (1,00,529) or the phone's own locale: one screen mixed three styles. A date of birth is a calendar date: never pass it through a time zone.
- **A single-line `TextInput` with a letter-spaced or centred long value can lose its first letter on Android.** The Roam name uses `multiline` + `submitBehavior="blurAndSubmit"`.
- Settings' language row changes only Filo's replies (backend `agent.LanguagePreference`); the Rate row stays hidden until the `rate_app` flag is on, as there is no store page yet. Lifting is in kg everywhere; pounds apply to body weight only.

### Android build (`expo run:android`)

- **`android/` is gitignored (prebuild-managed).** After cloning or if a build fails on stale native config, regenerate with `npx expo prebuild -p android --clean` so config plugins (`plugins/withNotifeeRepo.js`, `withNotifIcon.js`, `withFirebasePodfileFix.js`) re-apply. Never hand-edit `android/` — fix the config plugin instead.
- **`prebuild --clean` wipes `android/local.properties`** → build fails `SDK location not found`. Recreate it: `sdk.dir=/Users/taroshmathuria/Library/Android/sdk`. `ANDROID_HOME` is NOT set in the shell/profile; SDK lives at `~/Library/Android/sdk` (has platforms 35/36/36.1).
- **Notifee maven repo:** `expo run:android` passes `--configure-on-demand` + `org.gradle.parallel=true`, so notifee's own `rootProject.allprojects` repo injection runs too late → `Could not find app.notifee:core`. `plugins/withNotifeeRepo.js` must inject `maven { url "$rootDir/../node_modules/@notifee/react-native/android/libs" }` into the app's `allprojects.repositories`. That plugin's gate must be `config.modResults.language === 'groovy'` (NOT `'gradle'`) — `withProjectBuildGradle` sets `language` to `'groovy'`/`'kt'`, never `'gradle'`, so the wrong value silently no-ops the plugin.

- **A local Android build can fail in `expo-modules-core` with "libworklets.so … missing and no known rule to make it"** (debug and release). Run `./gradlew :react-native-worklets:mergeDebugNativeLibs` (or `mergeReleaseNativeLibs`), copy `libworklets.so` from `node_modules/react-native-worklets/android/build/intermediates/merged_native_libs/…/lib/<abi>/` into `…/intermediates/cmake/<debug|release>/obj/<abi>/`, then build again.

### iOS build (local `xcodebuild` / `expo run:ios`)

- **Local builds need `SENTRY_DISABLE_AUTO_UPLOAD=true`** (e.g. `SENTRY_DISABLE_AUTO_UPLOAD=true xcodebuild … build`, `… ./gradlew assembleRelease`) — the source-map/dSYM upload needs `SENTRY_AUTH_TOKEN`, which only EAS has (EAS secret). Org/project/region come from the `@sentry/react-native/expo` plugin options in app.json (`fitnyx` / `fitnyx-mobile` / `https://de.sentry.io/` — the org is in the EU region). Never put `SENTRY_DISABLE_AUTO_UPLOAD` back in eas.json's `preview`/`production` profiles: without the upload, production crash reports show minified JS and `<unknown>` native frames. `ios/` is gitignored (prebuild-managed), like `android/`.

### Native patches / Roam device testing

- **`patches/expo-task-manager+55.0.20.patch` (applied by `postinstall: patch-package`) backports the expo-task-manager 57 fix**: on 55.0.20, if a location event arrives before the React context exists (app killed mid-Roam, then reopened), the task manager is registered as "headless" and dropped after the first batch — every later GPS fix is queued forever and the Roam stops gaining distance. Remove the patch (and the `expo.autolinking.android.buildFromSource` entry) once the app is on SDK ≥ 57. When bumping expo-task-manager, regenerate or delete the patch — `patch-package` fails the install on a version mismatch.
- **Expo SDK 55 links most expo-* Android modules as prebuilt AARs** (shown as `[📦]` in `expo run:android` output), so editing their Java/Kotlin in `node_modules` does nothing. A patched module must be listed in `package.json` → `expo.autolinking.android.buildFromSource` (expo-task-manager also needs `unimodules-app-loader` there, or Gradle fails `Project with path ':unimodules-app-loader' could not be found`).
- **Never build the iOS simulator app with `CODE_SIGNING_ALLOWED=NO`** — it strips the application-identifier entitlement, so every Keychain write fails (`SecureStore setItem failed: A required entitlement isn't present`) and the Supabase session is lost on each relaunch. Build with signing left on (simulator builds sign ad hoc), e.g. `SENTRY_DISABLE_AUTO_UPLOAD=true xcodebuild -workspace ios/FitNyx.xcworkspace -scheme FitNyx -configuration Debug -sdk iphonesimulator build`, or `npx expo run:ios`. Not an app bug — EAS/device builds are signed.
- **Maestro `pressKey: Home` on iOS stops a running `xcrun simctl location … start` route**, which looks exactly like background GPS failing. To test Roam in the background, background the app with `xcrun simctl launch booted com.apple.Preferences` instead, and check `pointCount` in the app's `RCTAsyncLocalStorage_V1/manifest.json` (key `fitnyx-roam:recording`).
- **`app/login.tsx` / `app/signup.tsx` render the bare `AuthForm` (no `AuthLanding` header), so they must keep `Screen`'s safe-area top + side padding** — zeroing them (as before 2026-10-11) drew the form under the status bar whenever the route was opened directly (deep link, session-expired redirect). For Maestro, driving login through Welcome (`openLink: fitnyxmobile:///` → tap `" Log in"`) is still the most reliable path.

### Navigation (expo-router stack)

- **Never `router.replace('/x')` to "go back" to a screen that is already underneath** (e.g. `/roam` after discard/delete, `/workouts/select` after finishing a session). replace() only swaps the top screen, so the stack gets a second copy and back walks through duplicates like browser history. Use `router.dismissTo('/x')` (pops to it, or replaces if it isn't in the stack). Found 2026-10-11.
- **Under the dock is a light blur only (`DockBackdrop`); above and beside the pill stays sharp** (user's choice, 2026-11-06: a band reaching above the pill was tried and rejected). It stops just behind the pill and is layered so it has no hard top line. Reduce Transparency gets the colour wash without blur.
- **Blur missing on a real iPhone? Check Reduce Transparency before changing any code.** With it on, iOS draws no blur in any app, and `BottomNav` shows a colour fade instead, by design. It can also be set per app (Accessibility → Per-App Settings). On 2026-11-06 the strength was raised twice for nothing: the phone had it on. `xcrun devicectl device capture screenshot --device <id> --destination <path>` shows a phone's screen.
- **On Android, a blur can't fade out, so it needs to start invisibly.** The Dimezis BlurView behind expo-blur always draws a grain texture, and its tint strength follows `intensity`; either one gives the blur a hard top edge (reported 2026-11-06: a line across the screen). `plugins/withQuietAndroidBlur.js` replaces the library's `blue_noise.webp` with a transparent one, and `DockBackdrop` ramps the radius over five layers at low intensity with `blurReductionFactor={1}`. Check it with a real Android build: the plugin needs a rebuild, and the simulator shows nothing of this.
- **A screen under the dock must not draw anything opaque over its bottom edge**, or nothing reaches the blur. The Workouts tab had a `safeFloor` strip of `insets.bottom`, so content cut off sharply there (reported 2026-11-06). When checking the dock, scroll so content sits behind it, and crop every tab side by side: a screen with no content there looks fine either way.
- **Bottom-nav tabs must reset the stack**: `if (router.canDismiss()) router.dismissAll(); router.replace(tab)` in `BottomNav.navigate`. With replace() alone, Home → Roam → Run → Workouts tab → back returned to the stale Roam.
- **Double taps are handled globally, not per button** (2026-10-22): `guardNavigation(router)` (`src/lib/navigationGuard.ts`, called in `app/_layout.tsx`) drops a second `push`/`navigate` within 500 ms, and a second `back`/`dismiss` within 500 ms (separate locks). expo-router queues pushes until the next render, so a fast double tap stacked the same screen twice. Don't add per-screen push debouncing. Async work started from a tap still needs its own guard: a `useState` busy flag only disables after a render. Use a ref (`app/roam/index.tsx` `startingRef`) or a module-level single-flight (`startWorkout` in `workouts/start.ts`; a second call joins the running one).
- **A route whose screen has its own pinned bottom bar (`BottomBar` from `workouts/ui/Chrome`) must be listed in `hiddenRoutePrefixes` (`bottomNavLayout.ts`)** — otherwise the floating dock draws over its buttons. `/workouts/report` was missing (reported 2026-11-03: CSV / Share PDF hidden behind the dock). Detail screens with a back button and no dock clearance (`/readiness`) go there too.
- **A screen whose `ScrollView` has `paddingTop: insets.top` scrolls content under the clock**, so add `<ScreenEdgeFade edge="top" inset={insets.top} fade={12} />` as its last child (Progress, Profile, Trophy case, Readiness, Edit profile, Body stats and Summary lacked it until 2026-11-04). `Screen` and `TopBar` don't need it: their content starts below the header.
- **Home layout (`MobileHome`, 2026-11-04)**: every section sits in `styles.sections` (`gap: spacing.lg`) and never sets its own outer margin — per-section margins left the Recovery card touching Roam. Don't wrap a card that can render `null` in `Entrance` (the empty wrapper keeps a gap). Cards: radius `2xl`, padding `lg`, ending in a green text CTA + `ArrowRight`; list rows end in a muted arrow; section titles 21 semibold. `FiloCard` + `HomeNutritionCard` come first because Home is their only way in (Roam is in the dock); only a workout already in progress goes above them. After a layout change, screenshot the whole scroll in both themes — not just the card you touched.
- **System back (root `BackHandler` in `app/_layout.tsx`)**: pop if `canGoBack()`, else go to Home (`/`) from any other tab, and only Home asks "press back again to exit".
- **Verify navigation by walking real paths with back presses** (adb `input keyevent 4` + `uiautomator dump` to read the screen), including tab switches from deep inside a flow — opening screens by deep link alone never exercises the stack. Device px ≠ screenshot px: tab bar centres on a 1080-wide Pixel 7 are x≈116/327/540/751/963 (Home/Workouts/Roam/Progress/Profile), y≈2238.

- **Maestro `rightOf` alone can select a switch on a different row.** For the currently unlabeled Settings switches, use the switch bounds from a fresh screenshot/hierarchy; `rightOf: Dark Mode` selected Notifications on iOS (2026-10-14). Dismiss its confirmation without changing notification settings. Tap percentages must be integers: `37%`, not `36.6%` (the installed CLI parses them as integers).

### System bars (Android, 3-button navigation)

- **Use `SystemBars` (`src/components/ui/SystemBars.tsx`), never `StatusBar`, to set bar colours.** React Native colours Android's navigation bar from the *phone's* light/dark setting, once at launch, not from the app's theme: a light phone got a white bar under our dark app (reported 2026-12-19). `expo-navigation-bar` with `enforceContrast: false` removes the bar's backdrop, `SystemBars` sets the button colour, and `syncNightMode(theme)` (`src/lib/nightMode.ts`) covers every `Modal`, which opens its own window and re-reads light/dark mode. Don't replace it with a bare `Appearance.setColorScheme(theme)`: made just before the first frame, that call was lost on 7 of 8 cold starts, and repeating the same value does nothing. Check a sheet after a cold start, not after switching the theme, which always works. Gesture navigation shows none of this: test with `adb shell cmd overlay enable com.android.internal.systemui.navbar.threebutton` and the phone's theme opposite to the app's (`adb shell cmd uimode night no|yes`).

### Keyboard (Android, edge-to-edge)

- **A full-height form uses `KeyboardSpace` (`src/components/ui/KeyboardSpace.tsx`), never `KeyboardAvoidingView`** (2026-12-20). On edge-to-edge Android the "keyboard hidden" event reports the screen without its system bars, so every `KeyboardAvoidingView` kept a blank ~80 dp strip at the bottom after the keyboard closed. Anything else that needs the height takes `useKeyboardHeight(active)`: pass the sheet's `visible`, because a sheet closed with its keyboard up never hears that it went and reopened floating.

- **Android no longer resizes the window for the keyboard (edge-to-edge), so `KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}` does nothing on Android** — the keyboard covers the bottom of the form (found 2026-10-12: the auth screens' Log in / Create account button). Use `KeyboardSpace` (next point), and don't pair a scrollable form with `keyboardDismissMode="on-drag"` on Android (scrolling to reach the button closed the keyboard).

- **Every bottom-pinned button or bar must pad by `insets.bottom`** — absolutely-positioned bars (the Save bar on `app/profile.tsx` / `app/fitness-profile.tsx`) and flex-bottom buttons alike (onboarding's Continue: `OnboardingFlow` pads the step container by `insets.bottom + 10`), and the scroll content above them by the same amount. A fixed `Platform.OS === 'ios' ? 32 : 20` put Android's Save button under the 3-button navigation bar (found 2026-10-13).

- **On Android, the keyboard event's `endCoordinates.height` leaves out the gesture bar under the keyboard** (312 of 336 pt on a Pixel 7), so a bar padded by it sits partly behind the keyboard. Pad by what it really covers: `Dimensions.get('screen').height - endCoordinates.screenY` (`PostScreen`'s comment bar, 2026-12-09). The shared `Sheet` still uses `height`, so sheets sit ~24 pt low on Android.
- **A text field inside a page's `ScrollView` (not a Sheet) must scroll itself above the keyboard on focus** — call `revealAboveKeyboard(scrollRef, inputRef.current)` (`src/features/feed/keyboard.ts`). RN's `scrollResponderScrollNativeHandleToKeyboard` assumes the scroll view starts at the screen's top, and on Android `measureInWindow` leaves out the status bar, so both are added back; without them the Roam page's post caption stayed under the keyboard (found 2026-12-09).

- **Android's `keyboardDidShow` height leaves out the navigation bar** (`ReactRootView`: ime − systemBars), so anything pinned above the keyboard by that height must add `insets.bottom` on Android. Every `Sheet`'s main button was partly covered (found 2026-12-16).

- **iOS: scrollers side by side inside a `ScrollView` block each other.** While one still spins, its scroll events make the outer `ScrollView` the JS responder, and that stops every scroller inside it (Android marks these events to be skipped). Set `disableScrollViewPanResponder` on the outer one (`StepScaffold hasWheels`); turning its bounce off doesn't help. Judge it with many quick swipes: one good pair proved nothing (2026-12-20, date-of-birth wheels).

### Notifications (notifee)

- **Workout notification clocks derive from the session, not the previous timer render.** Running time = stored duration + the current resume interval; paused time = stored duration only. Keep notification actions tied to their session ID and phase, and persist the confirmed API duration before an offline resume. The ready state must show Start and never resume on mount.
- **node-xcode's `project.addSourceFile(path, { target })` puts the build file into the FIRST Sources phase (the app's), not that target's.** The widget then fails with "cannot find type 'WorkoutActivityData' in scope". `plugins/withWorkoutLiveActivity.js` moves it (`moveToSourcesPhase`); check any new widget-target file the same way: grep the PBXSourcesBuildPhase blocks in `ios/FitNyx.xcodeproj/project.pbxproj` after prebuild (found 2026-10-18).
- **Regenerate iOS cleanly when adding the Live Activity plugin.** The upstream `expo-live-activity` plugin adds another target during a non-clean prebuild, producing duplicate `LiveActivity.appex` outputs. Use `npx expo prebuild --clean --platform ios`, then build normally with signing enabled.

- **Never request an exact alarm without checking access.** On Android 12+, `AlarmType.SET_EXACT*` without the user-granted SCHEDULE_EXACT_ALARM makes notifee DROP the trigger ("Missing SCHEDULE_EXACT_ALARM permission. Trigger not scheduled") — it does not fall back. Use `canScheduleExactAlarms()` in `src/lib/reminders.ts` and fall back to `SET_AND_ALLOW_WHILE_IDLE` (found 2026-10-11: every reminder silently failed). Verify scheduling with `adb shell dumpsys alarm | grep fitnyx` and `adb logcat | grep -i notifee`, not just "no error thrown".

### Apple Health (`src/lib/health/backend.ios.ts`)

- **HealthKit queries take a date range only as `filter: { date: { startDate, endDate } }`** (@kingstinct/react-native-healthkit 16). `{ from, to }` is not an option: the library ignores it and reads the user's whole history, with no error. Until 2026-12-06 Roam's "Today's goals" showed 37,70,161 steps and 1,00,529 kcal before a Roam started, and readiness HRV/sleep and a Roam's heart rate were all-time numbers. Category queries also need `limit` (0 = all). `__tests__/backend.ios.test.ts` checks every query carries the filter. A cached health read that was wrong needs a new cache key (`readinessSeries` is `v2`).
- **`saveWorkoutSample` takes the HealthKit enum NUMBER** (`ACTIVITY_TYPE` in `backend.ios.ts`: running 37, walking 52, cycling 13, strength 50, other 3000). Names like `'Running'` fail the native type check, and `sync.ts` swallowed the error, so no workout ever reached Apple Health until 2026-12-10. A test checks the numbers against the library's enum. Distance + energy go as samples attached to the workout, or Health's daily totals and rings ignore them.

### React / providers

- **Bundled `Image` assets keep their intrinsic dimensions unless overridden.** For an image filling an absolute-positioned card, use `StyleSheet.absoluteFill` plus `{ width: undefined, height: undefined }`; percentage dimensions can leave a strip along a padded parent. Verify the crop on a device (found in the workout hero, 2026-10-14).

- **Never memoize a callback that calls a `useWorkout()` action (`finishActiveSession`, `abandonActiveSession`, `pauseActiveSession`, `resumeActiveSession`) without listing that action in the deps.** Those actions close over `activeSession` and are re-created when it changes; a screen that mounts before the provider has the session (e.g. right after `offlineStartSession` → `router.push`) captures the `activeSession = null` version and the action silently no-ops. Verified 2026-10-08 with a Jest probe against `app/workouts/session/[id].tsx` (`completeWorkout`/`abandonWorkout` memoized on `[sessionId]` only).

### Offline mode (audit 2026-10-12)

- **A network failure has no `status`; an HTTP error has one.** Branch on `(error as { status?: number }).status` — offline paths fall back to cache/queue, only real HTTP errors get logged or alerted. Never `console.error` a no-status error (it shows a red LogBox toast in dev for an expected offline state).
- **A 502–504 is not a refusal.** Render's gateway answers with one while the server is down or starting. Offline write paths decide with `serverRefused(error)` (`src/lib/network.ts`), never with `error.status` alone. Until 2026-12-20 a workout during an outage couldn't start its clock or finish, and nothing was kept for later.
- **Never sign out on `AuthRetryableFetchError`.** Offline with an expired access token, Supabase's refresh fails retryably and keeps the session. `getAccessToken` (src/lib/api.ts) throws `NetworkUnavailableError` (no status) instead; AuthProvider boots offline from `getStoredUser()`. Treating it as "session dead" logged users out and wiped the offline queue.
- **`signOut()` calls `supabase.auth.signOut()` FIRST and wipes local data only if it succeeds.** Offline, Supabase's sign-out fails and keeps the session; wiping first deleted unsynced work while leaving the user signed in. Settings blocks sign-out offline.
- **Cache TTL = freshness, not lifetime.** `idbGet`/`cacheGet` return null when expired but never delete; `cacheGetStale`/`idbGetStale` return the last value regardless. Hydrate screens (and offline fallbacks) with `cacheGetStale`. Never `cacheInvalidate` an offline-relevant cache just to force a refetch — the screens refetch on focus anyway (record.tsx did this and emptied the offline Roam list).
- **The offline queue's TTL (`QUEUE_TTL_MS`, 90 days) must equal the backend's `maxTimestampDrift`.** At 7 vs 90 days, a workout synced after a week was rejected and every set dropped (VAPT, 2026-12-10). A queued START that gets 409 waits while the open server workout still has a change to retry (`stalledSessions`); mapping it at once poured the new workout into the old one.
- **`/auth/callback` signs in with a PKCE `code` only.** The old implicit fallback put any tokens from a link's `#fragment` into `setSession`, so a link could sign the phone into someone else's account. Sign-out ends the backend session first (`endBackendSession`, best effort).
- **Offline-created ids resolve through `resolveId()` (offlineStore).** When START_SESSION / LOG_SET sync, the session/set is re-keyed under its server id (`promoteOfflineSession` / `promoteOfflineLog`) and the offline→server mapping is KEPT (pruned only when nothing references it). Every `offlineApi` entry point resolves ids first — screens keep the offline id in their route/state after sync. Never `clearIdMappings()` when the queue empties (that stranded sets/finish of a session continued after reconnect: "not yet synced" forever).
- **Every server write in `offlineApi` also updates the crash-recovery copy** (`upsertOfflineLog`). That copy is otherwise only written when a session is opened, so before 2026-11-04 a set logged online and then an offline restart lost that set, and editing it offline failed ("Log not found in offline store"). Records (`is_pr`) come from the server; a set queued offline is judged on the device (`beatsBest`) and rechecked on sync.
- **Test offline against a backend you can stop, and prove where the app connects.** `.env.local` (gitignored) points dev builds at production, and Expo's dev env module reads it at runtime, so `EXPO_NO_DOTENV=1` does not help. Move it aside (restore after), run your own Metro (`--port 8082 --clear`), and check `lsof -nP -iTCP:8080` shows `FitNyx ↔ server` before stopping the backend. On 2026-11-04 a first "offline" run actually synced live to production.
- **A connected network can still hang (DNS down, weak signal): `isDefinitelyOffline()` says false and nothing ever fails.** The Supabase client has no timeout of its own, so startup sat on the loader indefinitely (found 2026-11-04 on an emulator whose DNS hung while `VALIDATED`). `fetchWithTimeout` (10 s) goes on the client and `withDeadline(…, AUTH_DEADLINE_MS)` (8 s) around session lookups at boot and in `getAccessToken`, then the offline path takes over. Reproduce on an emulator restored from an old snapshot: IPs ping, hostnames hang; `-no-snapshot-load -dns-server 8.8.8.8` restores it.
- **A planned workout's exercises must be on the device before the network goes** (`cacheDayExercises`: logger load, today's program day in `useRetentionMetrics`, routines in `useRoutines`). Until 2026-11-04 nothing ever wrote that cache, so opening a plan offline showed "Empty workout". When a plan's exercises really aren't saved, show `plannedMissing` with Try again, never the empty state. Offline tests must use a planned workout too: an ad-hoc one hides this.
- **Edit forms must not save what they couldn't load.** profile.tsx / fitness-profile.tsx fill from the cached copy offline and block saving while offline or when nothing loaded — otherwise a later save overwrote real data with blanks/defaults.
- **Don't render "empty"/"create" UI for data that just couldn't load offline** (diet wizard, "No exercises added", "No custom plans") — show an offline state instead.
- **Never call `supabase.auth.getSession()` on a path that must be fast while offline.** With an expired access token it retries the refresh with backoff for up to ~30 s (`AUTO_REFRESH_TICK_DURATION_MS`) before returning. Check `isDefinitelyOffline()` (src/lib/network.ts) first and read `getStoredSession()` instead — AuthProvider boot and `getAccessToken` do this; without it an offline cold start took ~1 min.
- **Device-testing offline on the emulator:** `adb shell svc wifi disable; adb shell svc data disable` (and `enable` to restore). The dev client loads Metro from 10.0.2.2, which goes away too — for an offline cold start run `adb reverse tcp:8081 tcp:8081` and open `exp+fitnyx-mobile://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081`. If `uiautomator dump` exits 137 / "Killed", a Maestro driver holds UiAutomation: `adb shell am force-stop dev.mobile.maestro`. Delete `/sdcard/w.xml` before each dump, or a failed dump silently re-reads the previous screen.

### Auth / onboarding (2026-10-13)

- **A vertical scroll inside another vertical scroll needs `nestedScrollEnabled` on the inner one, and onboarding must be checked on a 360 × 800 dp phone** (`adb shell wm size 1080x2400; adb shell wm density 480`). `StepScaffold` scrolls only when the step doesn't fit, so the date-of-birth wheels worked on 393/411 dp phones and were completely frozen at 360 dp, the most common budget size (reported 2026-12-19).
- **An onboarding step that fails to save or load must say so.** Errors went only to `console.error`, so Continue looked dead, and a failed load showed the first step again as if the answers were lost.

- **Root-level code must not call `fetchWithAuth` while signed out.** A call with no session latches `invalidateAuth('expired')` and redirects. `SyncManager`'s video prefetch did this, so a new user on Wi-Fi went from Welcome to "Your session expired" seconds after first launch (found 2026-11-06, there since 2026-10-27). Test a clean install: `adb shell pm clear com.fitnyx.app`, then wait a full minute on Welcome. The signed-in simulator never shows it.

- **Onboarding resumes at `resumeStepIndex(current_step)` — the backend's `current_step` IS the STEPS index** (1 = Username, 2 = DOB…). It used to subtract 1, so any remount right after saving a step reopened that step; with the username step this looped (each pass auto-picked a new "kapilNNNN" because the user's own name read as taken).
- **Exchange OAuth / email-link codes only via `exchangeCodeOnce()` (src/lib/authCode.ts).** On Android the Google/Facebook redirect reaches both AuthForm (openAuthSessionAsync) and the `/auth/callback` route; two `exchangeCodeForSession` calls on one code → the loser shows "PKCE code verifier not found in storage".
- **A Google/Facebook redirect can carry `error`/`error_description` instead of a code** (user tapped Cancel → `access_denied`; Facebook account without email → "Error getting user email…"). On Android that URL also opens `/auth/callback`, which must step back to the sign-in form (it shows the error via `oauthErrorMessage`) — it used to show a full-screen "Invalid callback link" (found 2026-10-13). Simulate with `adb shell am start -a android.intent.action.VIEW -d "'fitnyxmobile://auth/callback?error=access_denied&error_description=User+denied+access'"` while the provider tab is open.
- **Google / Facebook on Android sign in on the phone first (`nativeSignIn.ts`, local module `modules/social-login`, 2026-12-17), browser second.** Google = Credential Manager's account list → ID token → `signInWithIdToken` (SHA-256 of the nonce to Google, the raw nonce to Supabase); Facebook = the Facebook app (`NATIVE_ONLY`). `ERR_SOCIAL_LOGIN_UNAVAILABLE` (no native module, no account/app, console not set up) opens the browser; `…_CANCELLED` stays on the form. Google needs an **Android OAuth client per signing key** (package + SHA-1) in the Google Cloud project of `GOOGLE_WEB_CLIENT_ID`; Facebook needs the key hash in its console. `FACEBOOK_CLIENT_TOKEN` is the public Client token (Advanced page), never the App secret. To tell them apart call `/<app-id>/roles` with `app-id|value`: only the secret is accepted. `/oauth/access_token` proves nothing, it accepts the Client token as `client_secret` too (2026-12-17: I called the owner's right token a secret). A new signing key (EAS, Play App Signing) must be added to both. iOS keeps the system browser sheet. The Facebook SDK's auto-init, ad ID and its own browser activities are removed in the module's manifest: keep them out.
- **Android can kill the app while the sign-in page is open** (browser + low memory). The redirect then arrives in `MainActivity.onNewIntent` before React loads and Expo drops it, so an approved sign-in landed on the login form with no message (found 2026-12-17). `plugins/withKeepNewIntent.js` keeps the intent so `getInitialURL()` sees it. Test: open the provider page, `adb shell am kill com.fitnyx.app`, approve.
- **After signing in go Home with `router.dismissTo('/')`, never `replace('/')`**: replace left the login form in the stack and Android's back button on Home showed it again (2026-12-17).
- **Test OAuth end to end without a real account** with a release build pointed at a small fake Supabase (`/auth/v1/authorize` page → code → `/auth/v1/token?grant_type=pkce` that checks the S256 challenge). Give each such build its own `TMPDIR`: Metro's cache keeps inlined `EXPO_PUBLIC_*` values, so a cached bundle silently kept the production URLs, and the reverse would ship test URLs.
- **Never render Home (or the bottom nav) for a signed-in user whose `onboardingComplete` is false.** Sign-in navigates to `/` and AuthProvider's redirect to `/onboarding` runs in an effect, i.e. after a frame — so `app/index.tsx` shows the spinner and `BottomNav` returns null until onboarding is complete (before 2026-10-13 a new Google sign-up saw Home + nav flash before the username step).
- **Anything that changes the user's profile must refresh AuthProvider's copy** (`profileUpdated` / `getProfile`). It's loaded at sign-in; onboarding sets the username afterwards, and until 2026-10-20 nothing reloaded it, so Home and the profile tab showed the pre-onboarding username although the server had the chosen one.
- **Sign-in → onboarding must not swap screens** (flash reported 2026-11-01): the `onboarding` Stack screen uses `animation: 'fade'` (a slide showed Home's spinner sliding out), `app/onboarding.tsx` renders the flow at once and only checks `getOnboardingStatus()` in the background (it used to block on its own spinner, and unmounted the flow whenever `authLoading` flipped), Home's pre-onboarding loader is the same `BrandLoader` as the flow's, and `UsernameStep` shows its form (field disabled, spinner) while it finds a suggestion — never a separate full-screen loader.
- **Height / weight steps use `RulerPicker`** (`src/features/onboarding/RulerPicker.tsx`, pure maths in `ruler.ts`): snapping tick ruler + −/+ + tap-to-type (weight to 2 decimals, ruler 0.1 kg / 0.2 lb). Ruler scroll events change the value only while the user drags; programmatic scrolls (following a typed 72.45) must never snap it.
- **Username changes: one per 24 h after onboarding** (`users.username_changed_at`, `models.User.UsernameChangeBlockedUntil`). Every path that writes a username checks it — `/username/claim`, `PUT /users/me`, onboarding step 1 — and answers 429 `{error, retry_at}`. A new write path must call `checkUsernameChange` too.
- **Backend username availability excludes the caller's own account** (`isUsernameTakenInDB(name, exceptUserID)`), and there is no Redis "taken" cache any more — it kept names a user had moved away from blocked for 24 h.

### Workouts revamp (2026-10-14)

- **Keep dock labels inside the selection surface, not just the touch target.** The mint selection is narrower than its tab; constrain the label width separately and inspect the selected Workouts tab at 320 dp with 150% system text. Padding on Text alone did not reliably contain the scaled Android label (found 2026-10-17).

- **`uiautomator dump` fails ("could not get idle state") while a live clock or ring animates** (workout timer, rest bar). Tap by known coordinates or pause the timer first; the scratchpad helper's dump needs a timeout or it hangs the shell.
- **In dev builds the Expo "Tools" floating button sits over the logger's Finish button** (top-right) — taps there open the dev menu. Turn "Tools button" off in the dev menu when testing; release builds don't have it.
- **Unlogged rows of exercises added mid-workout live only in memory** — a reload/reopen rebuilds ad-hoc blocks from logged sets only. Planned (routine/program) rows always come back.

### Local full-stack testing (2026-10-14)

- **`adb shell input text` with two "r"s in a `Modal` field reloads the dev app** (React Native's double-R shortcut). Type test text without two r's. Changing the exact-alarm access back to default also kills the app: relaunch it before tapping.
- **Don't run jest while the emulator is in use:** it has 2 GB, and on 2026-12-16 the app "isn't responding" at launch came from that load, not from the code.

- **An `iOS` dev client crashes (`-[ReanimatedModule installTurboModule]` assert, Abort trap) when a burst of edits forces a full reload** — it looks like the app quit to the home screen mid-test. Debug only. Don't edit JS files the running app imports while someone is typing in it (a sign-in, found 2026-11-06); relaunch with `xcrun simctl launch`. New files nothing imports yet are safe.
- **In a script run through Bash, never leave a bare `cat` that reads stdin** (`cat >> /dev/null`): it hangs until the 7-minute timeout, and the commands after it never run, so tests look slow rather than skipped (2026-11-06).
- **`npx expo export --platform web` writes everything, prints `Exported:`, then never exits on this Mac** (same on a clean `main`, with or without `CI=1`, found 2026-11-06). Treat the `Exported:` line as the pass and stop the process; don't wait on its exit code locally.
- **A `useEffect` timer must not depend on an object that reloads.** `useRoamRecording`'s 1 s clock depended on `meta`, a new object on every GPS batch, so with fixes arriving each second it never ticked: the live screen showed 63 m at 0:00 (found 2026-11-06). Depend on `!!meta`.
- **An inline callback in a `useEffect` dep restarts its timer on every parent render.** The logger re-renders each second, so `RestBar`'s 1.5 s "Rest done" timeout never fired and the bar stayed forever (found 2026-11-06). Keep the callback in a ref.

- **`EXPO_PUBLIC_*` set on the command line does NOT beat `.env`, and Metro caches the inlined values.** To point a dev build at another backend, write a temporary `.env.local` (gitignored, higher priority) and start Metro with `--clear`; delete it afterwards. Confirm where the app really connects with `lsof -nP -iTCP:<port>` — the backend's request log only prints non-2xx responses, so a quiet log proves nothing.
- **A 401 from production does not prove a route is deployed.** `https://fitnyx.onrender.com/api/v1/<anything>` returns 401 without a token, even for paths that don't exist (2026-10-19: a "deploy check" polling for 401 passed instantly, before Render had deployed). Check a new endpoint from the app instead (a range or screen the device has never cached, so `cacheGetStale` can't fake it) or with an authenticated request.
- **Android emulator `INSTALL_FAILED_INSUFFICIENT_STORAGE`** (Pixel_7 `/data` ~93% full): `adb shell pm trim-caches 4G`, then `adb install -r` — keeps the app's data and login, unlike uninstalling. A default debug APK is 314 MB (four ABIs); build one with `./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a` (112 MB). Android also refuses installs under ~500 MB free.
- **`adb emu geo fix` reports speed 0, so the drift gate rightly drops those fixes** (a 94 m track recorded 7 m). It doesn't test Roam distance on Android.
- **Call an authed route through the running app to prove a deploy** (an unauthenticated 401 proves nothing, even for a wrong method): connect to the `React Native Bridgeless` target from `localhost:<port>/json/list` (not `UI`), `Runtime.evaluate` a call into the API module and `console.log` the result. `__r.getModules()` is a `Map` on this Metro, so `for…in` finds nothing (2026-11-09).
- **Read live app state through Metro's debugger, don't guess:** connect a WebSocket to the target from `localhost:8081/json/list`, enable `Runtime`, and evaluate against `__r.getModules()` (`verboseName` finds a module, e.g. `src/lib/supabase.ts`). Hermes doesn't await promises, so `console.log` the result. That is how the startup hang was found.
- **Start a headless emulator with `-gpu host`.** Without it it draws in software (~150 ms a frame), Android then reads a swipe's release speed as 0 and paging/flicks fail: 45 of 48 tab swipes failed, 0 of 48 with `-gpu host` (2026-12-15). Check `adb shell dumpsys gfxinfo com.fitnyx.app` before blaming a gesture.
- `adb shell input text` with two r's can trigger the dev build's "RR" reload (blank screen). Type words without them, or use Maestro.
- **Never keep a worktree in the scratchpad**: macOS temp cleanup and reboots delete files from it (it emptied `node_modules` mid-run, 2026-12-15). Use `.claude/worktrees/<name>`.
- **Never start Metro with `CI=1` when previewing new screens** — CI mode turns off file watching, so a route file added after start shows "Screen Not Found" until Metro restarts (lost ~5 min on 2026-10-20). Start it plainly with `< /dev/null` to keep it non-interactive in the background.
- **The running Pixel_7 emulator (qemu) can hold host port 8081**, so Metro can't use it: run `npx expo start --port 8082 --dev-client`, `adb reverse tcp:8082 tcp:8082`, and open `exp+fitnyx-mobile://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8082`.
- **A local backend uses the production Supabase DB (`DB_URL`)** — anything logged while testing lands on the signed-in user's real account. Undo it in the app and hard-delete the test rows afterwards; verify SQL with a throwaway `cmd/zz_*` probe inside a rolled-back transaction where possible.


- When moving logger rest state to an absolute end timestamp, update both the RestBar and ScrollView bottom padding. Await the TypeScript process exit code before reporting it passed; an empty redirected log while the process runs is not a successful check.
- Roam background controls use the existing location task while paused so Resume can work without foregrounding the app. Never append paused fixes: replay native actions before each batch and assign fixes to persisted active time windows. Stop GPS on Finish/Discard; a recording marked `finishedAtMs` must never restart GPS or its Live Activity during restoration.
- **Never run commands for two repos (mobile + backend) as parallel Bash calls, git or not.** The working directory is shared session state; on 2026-11-06 a backend `go build` ran in the mobile folder after a parallel `cd`, and the local backend stayed down. Use `go -C <dir>` or run them one after the other. On 2026-10-19 the mobile `cd … && git push` ran inside the backend repo and failed. Run each repo's push/PR one after the other and pass `--repo` to `gh`.

- **Changing Android emulator density recreates the activity.** Wait for the app root to finish mounting before navigating through the Metro debugger; injecting `router.push` during recreation triggers “Attempted to navigate before mounting the Root Layout.” Restore density and font scale after responsive checks.
- **Test code forms with the full Android software keyboard.** A hardware-keyboard toolbar does not resize the viewport. MembershipLayout scrolls the focused field after `keyboardDidShow` and the KeyboardAvoidingView layout update, leaving room for the submit action.
