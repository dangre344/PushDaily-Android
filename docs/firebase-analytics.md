# Firebase Analytics

Every event in `constants/mixpanel.js` is also sent to Firebase Analytics (`mirrorEvent` in `constants/analytics.js`). Add events with `trackEvent(...)` as before; both tools get them.

- **Names** change to Firebase's style: "Paywall Viewed" → `paywall_viewed`. "Update" → `profile_updated`.
- **Screens** arrive as `screen_view`. Firebase always gets them; Mixpanel still follows the Remote Config flag.
- **Not sent:** names, chat text, searches, weight and body data, body parts, exercise names, food results and diet. Only the properties in `SAFE_PARAMS` are copied. Google Analytics forbids personal data.
- **`pro_status`** is a user property: `free`, `trial` or `paid`.
- **`workout_completed`** is the Google Ads conversion. `exercise_completed` is the copy of Mixpanel's "Exercise Completed" (the congrats screen). Use one of them in a report, never both added together.

## Set up once (Firebase / Google Analytics console)

1. **BigQuery first.** Firebase console → Project settings → Integrations → BigQuery → Link, and choose Google Analytics, daily export. Data is exported from the day you link; older days are not filled in.
2. **Longer history.** Google Analytics → Admin → Data retention → 14 months.
3. **Custom dimensions.** Admin → Custom definitions → Create. Event scope: `source`, `reason`, `plan`, `offer`, `workout_type`, `today_plan`, `from_widget`, `widget_message`, `type`, `meal`. User scope: `pro_status`. Without this, reports can't filter by them (BigQuery can).
4. **Key event.** Mark `purchase_completed` as a key event.

## Funnels

Google Analytics → Explore → Funnel exploration → add the steps in this order.

| Funnel | Steps | Break down by |
|---|---|---|
| New user | `first_open` → `signup_completed` → `workout_started` → `exercise_completed` | `utm_source`, country |
| Workout | `workout_started` → `exercise_completed` → `workout_rated` | `workout_type` |
| Buy Pro | `paywall_viewed` → `purchase_started` → `purchase_completed` | `source` |
| New Year offer | `pro_offer_shown` → `pro_offer_cta_tapped` → `purchase_completed` | `offer` |
| Free video unlock | `pro_unlock_sheet_viewed` → `pro_unlock_video_tapped` → `pro_session_unlocked_by_video` | `source` |
| Today's plan | `today_plan_viewed` → `today_plan_workout_started` → `today_plan_workout_completed` | `source` |
| Jack to Pro | `chat_pro_gate` → `chat_pro_tapped` → `purchase_completed` | `reason` |
| 28-day / beginner plan | `beginner_plan_viewed` → `beginner_plan_day_started` → `beginner_plan_day_completed` | `plan` |
| Widget | `deep_link_opened` (source = widget) → `workout_started` → `widget_workout_completed` | `widget_message` |

`utm_source` is only on `app_first_open` and `signup_completed`. For campaigns, use Google Analytics' own "First user source".

## BigQuery example: Buy Pro by where the paywall was opened

Replace `PROJECT` and `PROPERTY_ID`. This counts people who did the steps in order within the dates.

```sql
WITH e AS (
  SELECT user_pseudo_id AS uid, event_name, event_timestamp AS ts,
    (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'source') AS source
  FROM `PROJECT.analytics_PROPERTY_ID.events_*`
  WHERE _TABLE_SUFFIX BETWEEN '20270101' AND '20270131'
    AND event_name IN ('paywall_viewed', 'purchase_started', 'purchase_completed')
),
v AS (
  SELECT uid, MIN(ts) AS t1, ARRAY_AGG(source ORDER BY ts LIMIT 1)[OFFSET(0)] AS source
  FROM e WHERE event_name = 'paywall_viewed' GROUP BY uid
),
s AS (
  SELECT v.uid, v.source, MIN(e.ts) AS t2
  FROM v LEFT JOIN e ON e.uid = v.uid AND e.event_name = 'purchase_started' AND e.ts >= v.t1
  GROUP BY v.uid, v.source
),
c AS (
  SELECT s.uid, s.source, s.t2, MIN(e.ts) AS t3
  FROM s LEFT JOIN e ON e.uid = s.uid AND e.event_name = 'purchase_completed' AND e.ts >= s.t2
  GROUP BY s.uid, s.source, s.t2
)
SELECT IFNULL(source, 'unknown') AS source, COUNT(*) AS viewed, COUNT(t2) AS started, COUNT(t3) AS bought,
  ROUND(100 * COUNT(t3) / COUNT(*), 1) AS bought_pct
FROM c GROUP BY source ORDER BY viewed DESC
```

## Test on a phone (dev build)

Debug builds send nothing by default. To see events live in Firebase → Analytics → DebugView:

```powershell
adb shell setprop debug.firebase.analytics.app com.pushdaily.homeworkout.fit
```

```powershell
$env:EXPO_PUBLIC_FIREBASE_DEBUG="1"; npx expo start --dev-client -c
```

Turn it off afterwards:

```powershell
adb shell setprop debug.firebase.analytics.app .none.
```

## Recipes trial: do people want it?

| Question | Where to look |
|---|---|
| How many find it | `recipes_opened` users ÷ daily active users |
| How many use it | Funnel: `recipes_opened` → `recipe_opened` → `recipe_details_viewed` |
| Which dishes are popular | Mixpanel only: `Recipe Opened`, split by `recipe` or `category` |
| Do they come back | Retention in Mixpanel: `Recipes Opened`, then `Recipes Opened` again within 7 days |
| Do they want more | `recipe_vote`, split by `accepted` |
| What is missing | Mixpanel only: `Recipe Searched` where `results` = 0, split by `query` |

The search text, the dish name and the veg / non-veg choice go to Mixpanel only, never to Firebase.
