# Push Daily Pro — server setup

The Worker only trusts a **verified Firebase ID token** to know who is asking,
then asks **RevenueCat** whether that user has the `pro` entitlement.

## 1. Worker secret
```
wrangler secret put RC_SECRET_KEY      # RevenueCat → Project settings → API keys → Secret (sk_…)
```
`FIREBASE_PROJECT_ID` is already in `wrangler.toml`.

## 2. Usage counter (Supabase → SQL editor)
```sql
create table if not exists ai_usage (
  uid   text not null,
  day   date not null,
  kind  text not null,
  count int  not null default 0,
  primary key (uid, day, kind)
);
alter table ai_usage enable row level security;   -- only the service key can touch it

create or replace function increment_ai_usage(p_uid text, p_day date, p_kind text)
returns int language sql security definer as $$
  insert into ai_usage (uid, day, kind, count) values (p_uid, p_day, p_kind, 1)
  on conflict (uid, day, kind) do update set count = ai_usage.count + 1
  returning count;
$$;

-- optional: keep the table small
-- delete from ai_usage where day < current_date - 30;
```

## 2b. Pre-registration list (Supabase → SQL editor)
Needed while Pro is not on sale (`PRO_SALES_OPEN = false` in
`constants/proWaitlist.js`). The app sends `mode: "pro-waitlist"`; one row per
Pro ID, re-registering updates it. Only the Worker (service key) can read or
write it: row level security is on with no policies.
```sql
create table if not exists pro_waitlist (
  id text primary key,          -- anonymous Pro ID
  plan text,                    -- yearly | monthly
  name text,                    -- first name from the app profile
  note text,                    -- optional "what would you like in Pro?"
  joined_at timestamptz,
  updated_at timestamptz default now()
);
alter table pro_waitlist enable row level security;
```
Useful queries: `select plan, count(*) from pro_waitlist group by plan;` and
`select name, note from pro_waitlist where note is not null order by updated_at desc;`
(launch news goes out as a push notification; no email is collected).

## 3. Rules enforced here
| | Free | Pro |
|---|---|---|
| Jack chat / day | 5 (+3 per rewarded video, max 15) | 150 (abuse cap) |
| Diet & meal questions | refused (402 `pro_required`) | ✅ |

| Progress review / day | 5 | 20 |
| Food label photos / day | 8 | 8 |
| Share of the daily AI budget | first 80% | all of it |

Also: 20 AI requests a minute per user, 200 free AI requests a day per network,
and `AI_DAILY_BUDGET` (wrangler.toml) for the whole service. Counters live in
`ai_usage`; without that table each Worker instance counts in memory.

Without a Firebase token (Anonymous sign-in not enabled / old app) only the
network, burst and total limits apply, and diet questions aren't refused. Once
sign-in works for everyone, set `REQUIRE_AUTH = "1"`.

The manual `broadcast-event` and `generate-quiz` triggers need the private
`ADMIN_TOKEN` secret in an `X-Admin-Token` header.

## 4. Subscription mirror (RevenueCat webhook → Supabase)
RevenueCat stays the source of truth; this table is a copy for SQL queries
and support. Every webhook event makes the Worker re-read that user from
RevenueCat and upsert one row.

Supabase → SQL editor:
```sql
create table if not exists pro_subscriptions (
  user_id        text primary key,   -- Firebase uid (RevenueCat App User ID)
  active         boolean not null default false,
  product        text,               -- e.g. pro_yearly:yearly
  store          text,               -- PLAY_STORE | APP_STORE
  period_type    text,               -- normal | trial | intro
  expires_at     timestamptz,
  will_renew     boolean,
  billing_issue  boolean,
  sandbox        boolean,            -- true for licence-tester / test purchases
  first_seen_at  timestamptz,
  last_event     text,               -- INITIAL_PURCHASE, RENEWAL, CANCELLATION, EXPIRATION, ...
  last_event_at  timestamptz,
  updated_at     timestamptz default now()
);
alter table pro_subscriptions enable row level security;  -- service key only
```

Worker secret (any long random string):
```
wrangler secret put RC_WEBHOOK_AUTH
```
RevenueCat → Project → Integrations → Webhooks → Add:
- URL: `https://<your-worker>.workers.dev/revenuecat`
- Authorization header value: the same string as `RC_WEBHOOK_AUTH`
- Events: all, both environments (sandbox rows have `sandbox = true`)

Useful queries:
`select count(*) from pro_subscriptions where active and not sandbox;`
`select period_type, count(*) from pro_subscriptions where active group by 1;`
`select user_id, expires_at from pro_subscriptions where billing_issue;`

## 5. Deploy
```
npx wrangler deploy
```

## 6. Play Console + RevenueCat (one time)
1. **Play Console → Monetize → Subscriptions:** create `pro_monthly` and
   `pro_yearly`, each with an auto-renewing base plan (optional: a free-trial
   offer). Activate them. Prices are set here, not in the app.
2. **Google Cloud:** create a service account with the Pub/Sub Admin and
   Monitoring Viewer roles and a JSON key; in **Play Console → Users and
   permissions** invite it with "View financial data" and "Manage orders and
   subscriptions". (Google can take up to 36 h to accept new credentials.)
3. **RevenueCat → Project → Apps → Play Store app:** package
   `com.pushdaily.homeworkout.fit`, upload the JSON key, and turn on
   Google real-time developer notifications (RevenueCat shows the Pub/Sub topic
   to paste into Play Console → Monetization setup).
4. **RevenueCat → Products:** import both products → **Entitlements:** create
   `pro` and attach both → **Offerings:** a `default` offering marked current,
   with `$rc_monthly` and `$rc_annual` packages. (Optional `welcome` and
   `winback` offerings are picked up by the app automatically.)
5. Keys: the public Android SDK key (`goog_…`) is `EXPO_PUBLIC_RC_ANDROID_KEY`
   in `.env`; the secret key (`sk_…`) only ever goes in `RC_SECRET_KEY` above.

## 7. Testing
- Add testers under **Play Console → Settings → License testing**; their
  purchases are free, and renewals happen every few minutes.
- The build must come from Play (internal testing track), not sideloaded.
- Until step 6 is done the app shows pre-registration instead of plans, so a
  release is safe either way. `PRO_SALES_OPEN` in `constants/proWaitlist.js`
  forces pre-registration when set to false.
