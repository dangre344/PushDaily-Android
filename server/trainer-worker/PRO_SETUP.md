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

If the token is missing (Firebase Auth not enabled yet / old app), the app's
own limits apply. After everyone has updated, set `REQUIRE_AUTH = "1"`.

## 4. Deploy
```
npx wrangler deploy
```
