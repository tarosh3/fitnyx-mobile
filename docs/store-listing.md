# Getting FitNyx on the stores

Checked on 16 December 2026. Google Play first: it costs a one-time fee and the app is nearly ready. iPhone later: it needs Apple's yearly paid account and a few app changes (last section).

## Google Play, in order

1. **Open a Play developer account** (play.google.com/console). A personal account is fine. It must pass Google's identity check first.
2. **Make the production build** (`eas build -p android --profile production`). It carries everything added since the last build, including fitnyx-mobile PR 104 (app backups off).
3. **Create the app** in Play Console: name FitNyx, language English (India), type App, Free.
4. **Fill in "App content"** with the answers below.
5. **Upload the build to a closed test.** New personal accounts need **at least 12 testers who stay opted in for 14 days in a row** before they can ask for the public release. An open test doesn't count. Invite 15 to 18 people, so a few can drop out.
6. **Apply for production** after the 14 days. Google asks what testers said and what you changed, so keep a short list.

## Listing text

**App name** (30 max): `FitNyx: Workout & Run Tracker`

**Short description** (80 max): `Log workouts, track runs and rides, eat better, and train with your friends.`

**Full description**

> FitNyx keeps your whole fitness day in one place: your workouts, your runs and rides, your food, and the friends who keep you going.
>
> TRAIN
> • Log sets in seconds, even with no signal
> • Build your own routines, with supersets and rest timers
> • Not sure what to train? Get a workout for today based on what you've done lately
> • Guided cardio for the treadmill, bike and rower
>
> ROAM
> • Track runs, walks and rides with GPS, with the screen locked
> • Distance, pace, splits, climb and a replay of your route
> • Daily goals for distance, steps and calories
>
> EAT
> • Daily calorie and protein goals that fit you
> • Log Indian and everyday food quickly
>
> TOGETHER
> • Make a squad of up to five friends with one weekly goal: the week counts when everyone does their part
> • Share a workout or Roam with friends, and compare weekly scores in the Arena
>
> ASK FILO
> • Your AI fitness coach answers questions about training, food and recovery, in English, Hindi or Hinglish
>
> Your Roams and workouts are private until you post them, and you can delete your account at any time in Settings.
>
> FitNyx is not a medical service. Talk to a doctor before starting a new programme if you have a health condition.

**Category:** Health & Fitness. **Contact email:** support@fitnyx.in. **Website:** https://fitnyx.in. **Privacy policy:** https://fitnyx.onrender.com/privacy-policy (or the same text on fitnyx.in, as long as both stay equal).

## "App content" answers

| Section | Answer |
|---|---|
| Ads | No ads |
| App access | Some parts need a sign-in. Give reviewers a test account (email and password) that has finished onboarding, and a Pro code |
| Target age | 18 and over |
| Content rating | Users can interact and share content: **yes**. They can share their location: **yes** (a Roam's route, only if they turn on the map for a post). No violence, sex, drugs or gambling |
| Health apps | Activity and fitness, Nutrition and weight management, Sleep. Not a medical device |
| Account deletion page | https://fitnyx.onrender.com/account-deletion |
| Exact alarms | Reminders and the rest timer, switched on by the user |
| Foreground service: location | "Records the route of a run, walk or ride that the user started, while the screen is locked. A notification with Pause and Finish is shown the whole time." Google also wants a **short video**: open Roam, press Start, lock the phone, show the notification, finish |
| AI content | Filo's answers can be reported in the chat ("Report" under each answer). Reports arrive in the admin dashboard under Reports |

### Health Connect: why each kind of data is used

| Data | Reason to give |
|---|---|
| Read steps, active calories | Show today's steps and calories next to the user's daily goals |
| Read heart rate | Show the average heart rate of a recorded Roam |
| Read heart rate variability, resting heart rate, sleep | Work out the daily Readiness score, on the phone |
| Write exercise, distance, steps, calories | Save a finished Roam or workout |
| Write weight | Save a weight the user logs |

### Data safety form

Data is encrypted while it's sent, and users can ask for it to be deleted. Nothing is sold and nothing is used for ads. Cloudinary, Supabase, Render, Sentry, Groq and NVIDIA process data for FitNyx, which Google's form counts as service providers, not "sharing".

| Data | Collected | Needed? | Why |
|---|---|---|---|
| Name, email, user ID | Yes | Required | Account, app features |
| Health info (weight, height, conditions typed into the meal planner) | Yes | Optional parts | App features, personalisation |
| Fitness info (workouts, Roams, steps and heart rate of a Roam) | Yes | Required | App features, personalisation |
| Precise location | Yes, only while a Roam is recorded | Optional | App features |
| Photos (profile photo) | Yes | Optional | App features |
| Photos (meal photo) | Processed for a moment, not stored | Optional | App features |
| Messages to Filo, posts and comments | Yes | Optional | App features |
| App interactions (how often each part is opened) | Yes | Required | Analytics |
| Crash logs, diagnostics | Yes | Required | Analytics |

## Pictures

| Picture | Size | From |
|---|---|---|
| App icon | 512 × 512 PNG | `assets/images/icon.png`, made smaller |
| Feature graphic | 1024 × 500, no transparency | ChatGPT, prompt below |
| Phone screenshots | 2 to 8; 1080 × 1920 | Real app screens, captions below |

**Screenshot order and captions:** Home, "Your whole fitness day" · Workout logger, "Log a set in seconds" · Roam map, "Every run, walk and ride" · Squad, "One goal, together" · Today's workout, "Know what to train today" · Nutrition, "Eat for your goal" · Filo, "Ask your AI coach" · Progress, "See how far you've come".

Use a demo account with made-up names, never real friends' names or photos.

**ChatGPT prompt: feature graphic**

> Create a wide banner, 1024 × 500 pixels, for a fitness app called FitNyx. Background: near-black (#050505) with a soft mint-green (#5FC793) glow low on the right. Right half: a simple hand-drawn line illustration in mint and off-white of three friends, one running, one lifting a dumbbell, one on a bicycle, linked by one flowing mint route line. Left half: empty dark space for text. Calm, modern, friendly, with few details. Keep everything important inside the middle 80% because the edges may be cropped. No text, no logo, no phone, no real brands, no transparency.

Add the FitNyx logo and "Train together." on the left afterwards. Asking ChatGPT to write text usually gives misspelt letters.

**ChatGPT prompt: screenshot background**

> Create a plain portrait background, 1080 × 1920 pixels, for app store screenshots. Near-black (#050505), with a soft mint-green (#5FC793) glow at the top left and one thin, flowing mint line crossing from the lower left to the upper right like a running route. Lots of empty space. No text, no people, no phone, no logo.

## iPhone, later

Needs Apple's paid developer account. Before sending it for review, the app also needs:

1. **Sign in with Apple** next to Google and Facebook (guideline 4.8).
2. **A question before the first Filo message** saying that messages and training data go to Groq and NVIDIA, with Agree and Not now (guideline 5.1.2).
3. **A filter for bad words** in posts, comments, squad names and usernames (guideline 1.2). Reporting, blocking and the Reports page already exist.
4. **A decision about Pro codes.** Apple doesn't allow codes that unlock paid features outside its own purchases (guideline 3.1.1). Hide "Pro codes" on iPhone until store billing exists.
5. **iPhone only:** set `supportsTablet` to false in `app.json`, or make iPad screenshots and check every screen on an iPad.
6. Screenshots for the 6.9-inch iPhone.

Items 1 and 5 change the native app, so they need a new store build.

## Sources

[Testing rule](https://support.google.com/googleplay/android-developer/answer/14151465) · [Listing pictures](https://support.google.com/googleplay/android-developer/answer/9866151) · [AI content](https://support.google.com/googleplay/android-developer/answer/14094294) · [Health Connect](https://support.google.com/googleplay/android-developer/answer/12991134) · [Foreground services](https://support.google.com/googleplay/android-developer/answer/13392821) · [Apple review guidelines](https://developer.apple.com/app-store/review/guidelines/)
