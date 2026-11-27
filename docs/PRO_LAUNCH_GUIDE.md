# Push Daily Pro — launch guide

Everything that must be set up outside the code for Pro, in order.
Code side is done; nothing here needs a code change unless noted.

---

## 0. What Pro is (for store listings & support)

| | Free | Pro |
|---|---|---|
| All standard workouts, custom workouts, reports | ✅ | ✅ |
| Pro sessions (12) + Kegel Stamina plan | 1 rewarded ad per play, asked for at **Start** (2 short videos when AdMob ad pods are on) | ✅ instant |
| Free sessions (Morning Wake-Up Stretch, Low-Impact Fat Burn) | ✅ | ✅ |
| Beginner plans (First Push-Up 10 days, First Pull-Up 12 days) | ✅ | ✅ |
| Chat with Jack | 5 / day (+3 per video, max 15) | Unlimited (150/day abuse cap) |
| Diet & meal guidance | ❌ | ✅ |
| AI food scan | 1 / day, then video | Unlimited |
| Ads | Yes (interstitials max 1 per 3 min) | None |

Prices: **₹149 / month** (3-day free trial), **₹999 / year** (7-day free trial).

---

## 1. Google Play Console

### 1.1 Payments profile
Setup → Payments profile → must be **active** with bank account + tax info
(merchant account). Without it you can't create paid products.

### 1.2 Subscription product
Monetize → Products → **Subscriptions** → Create subscription
- Product ID: **`push_daily_pro`** (cannot be changed later)
- Name: Push Daily Pro · Benefits (shown in Play): "All Pro sessions", "Unlimited Jack chat & diet guidance", "No ads"

**Base plans** (inside the subscription):
| Base plan ID | Type | Billing period | Price (INR) | Grace period | Account hold |
|---|---|---|---|---|---|
| `monthly` | Auto-renewing | 1 month | ₹149 | 7 days | On (30 days) |
| `yearly` | Auto-renewing | 1 year | ₹999 | 7 days | On (30 days) |

Use **"Set prices" → "Convert from INR"** (or set per country) — the app shows
the local currency automatically, so worldwide users see their own price.
Activate both base plans.

**Offers** (inside each base plan → Add offer):
| Offer ID | On base plan | Eligibility | Phases | Purpose |
|---|---|---|---|---|
| `trial-3d` | monthly | New customer acquisition — "Never had this subscription" | Free trial 3 days | default trial |
| `trial-7d` | yearly | New customer acquisition — "Never had this subscription" | Free trial 7 days | default trial |
| `welcome-40` *(optional)* | monthly / yearly | New customer acquisition | 1 period at 40% off | 1-hour welcome offer |
| `festive-40` *(optional)* | monthly / yearly | Developer determined | 1 period discounted | Diwali / New Year sale |
| `winback-50` *(optional)* | monthly | Developer determined (or "Upgrade/Win-back") | 1 month at 50% off | expired users |

Google allows **one free trial per Google account per subscription** — reinstalling
doesn't give a new trial; RevenueCat only shows trials to eligible users.

### 1.3 Real-time developer notifications (RTDN)
Monetize → Monetization setup → **Google Play Billing** → Real-time developer
notifications → paste the **Pub/Sub topic** RevenueCat gives you (step 3.4).
Click "Send test notification".

### 1.4 License testing
Setup → **License testing** → add the Gmail accounts used on test phones →
response "RESPOND_NORMALLY". Testers pay nothing; subscriptions renew fast
(monthly = every 5 min, yearly = every 30 min, max 6 renewals).

### 1.5 Testing track
Testing → **Internal testing** → upload the new EAS build (AAB) → add the
same testers → open the opt-in link on the phone → install **from Play**.
Purchases do NOT work in sideloaded/debug builds.

### 1.6 App content forms (Policy → App content)
- **Data safety** — add/confirm:
  - *Financial info → Purchase history*: collected, not shared, purpose "App functionality".
  - *App info & performance / Device or other IDs → User IDs*: collected (Firebase anonymous ID), purpose "App functionality, Fraud prevention".
  - Data is encrypted in transit: Yes.
- **Ads**: "Yes, contains ads" (already).
- **Health apps declaration**: keep "Fitness" as already filed; diet guidance is general wellness — not medical.
- **Account deletion**: NOT required — users can't create an account (Firebase sign-in is anonymous, no login). Required only if Google sign-in is added later.

### 1.7 Store listing
- Add "In-app purchases" is automatic once products are active.
- Mention in the description: "Push Daily Pro — optional subscription: all Pro sessions, unlimited Jack, diet guidance, no ads. Cancel anytime in Google Play."

### Do we need new permissions / declarations?
**No new declaration forms for subscriptions.** RevenueCat adds
`com.android.vending.BILLING` automatically — Play needs no form for it.
Existing permissions (already in your live app, keep the declarations you filed):
- `AD_ID` → Advertising ID form (already "Yes").
- `POST_NOTIFICATIONS` (reminders incl. trial-ending reminder) — normal permission.
- `CAMERA` (push-up counter, food scan) — runtime permission, no form.
- `SCHEDULE_EXACT_ALARM` is present (from a library/notifications). Play limits it to alarm/calendar apps — if Play asks, declare "not core" or remove it (notifications already use inexact `setAndAllowWhileIdle`). Worth checking in **App content → Sensitive permissions** before submitting.
- `RECORD_AUDIO`, `READ/WRITE_EXTERNAL_STORAGE` come from media libraries — no form, but Data safety must not claim audio is collected unless it is.

---

## 2. Google Cloud (same project as Firebase: `push-daily-home-workout`)

### 2.1 Service account for RevenueCat
1. console.cloud.google.com → IAM & Admin → **Service accounts** → Create → name `revenuecat`.
2. Roles: **Pub/Sub Admin** (for RTDN) — nothing else needed in Cloud.
3. Keys → Add key → JSON → download.
4. Enable APIs: **Google Play Android Developer API** and **Google Play Developer Reporting API**.
5. Play Console → **Users and permissions** → Invite the service-account email →
   App permissions: Push Daily → grant **View app information**, **View financial data**,
   **Manage orders and subscriptions**. (Can take up to 24–36 h to become valid.)

### 2.2 Firebase
Firebase console → **Authentication** → Sign-in method → enable **Anonymous**.
(Nothing else — `google-services.json` is already in the app.)

---

## 3. RevenueCat (app.revenuecat.com)

### 3.1 Project & app
Create project "Push Daily" → Add app → **Play Store** → package
`com.pushdaily.homeworkout.fit` → upload the service-account JSON (2.1).

### 3.2 Products
Products → Import from Play → `push_daily_pro:monthly`, `push_daily_pro:yearly`.

### 3.3 Entitlement
Entitlements → New → identifier **`pro`** (exactly; the app and the Worker check this)
→ attach both products.

### 3.4 RTDN
App settings → Google developer notifications → **Connect to Google** → copy the
Pub/Sub topic → paste into Play Console (1.3).

### 3.5 Offerings
| Offering ID | Packages | When the app shows it |
|---|---|---|
| **`default`** (mark **Current**) | `$rc_monthly` → monthly, `$rc_annual` → yearly | normally |
| `welcome` *(optional)* | same, using the `welcome-40` offer | first 60 min after a user first opens the paywall |
| `winback` *(optional)* | monthly with `winback-50` | users whose Pro expired |
| `festive` *(optional)* | with `festive-40` | make it **Current** for the sale period |

For a package to use a specific Play offer: Offering → package → product → choose the base plan + offer.

**Offering metadata** (Offering → Metadata → JSON) — drives the paywall banner + countdown:
```json
{ "banner": "Diwali Sale", "badge": "40% OFF", "ends_at": "2026-11-30T23:59:00+05:30" }
```
The countdown only appears for a real future `ends_at`. When it ends, switch
Current back to `default` (RevenueCat can schedule this with Targeting).

### 3.6 Keys
Project settings → API keys:
- **Public Android key** (`goog_…`) → app `.env` as `EXPO_PUBLIC_RC_ANDROID_KEY`.
- **Secret key** (`sk_…`) → Worker only: `wrangler secret put RC_SECRET_KEY`. Never in the app.

Cost: free until $2.5k monthly tracked revenue, then 1%.

---

## 3.7 AdMob: ad pods (rewarded unit)
AdMob → Apps → Push Daily → Ad units → the **rewarded** unit (`…/9813772844`) →
Advanced settings → turn on **ad pods** (2 videos back to back in one ad). The
app requests ONE ad per unlock (`ADS_PER_UNLOCK` in `constants/proAccess.js`)
and tells users "2 short videos". If ad pods stay off, users just see one video.

---

## 4. Cloudflare Worker + Supabase
See `server/trainer-worker/PRO_SETUP.md`:
1. Supabase SQL: `ai_usage` table + `increment_ai_usage` function.
2. `wrangler secret put RC_SECRET_KEY`
3. `npx wrangler deploy`
4. After most users update: set `REQUIRE_AUTH = "1"` in `wrangler.toml`, deploy again.

---

## 5. App config & build

`.env` (and the same in **EAS → Environment variables**, because `.env` is git-ignored):
```
EXPO_PUBLIC_RC_ANDROID_KEY=goog_xxxxxxxx
EXPO_PUBLIC_TERMS_URL=https://<your site>/terms
EXPO_PUBLIC_PRIVACY_URL=https://<your site>/privacy
```
Terms + Privacy pages must exist and mention subscriptions/auto-renewal.

Build (native modules were added — RevenueCat, Firebase Auth):
```
eas build -p android --profile production
```
Upload to **Internal testing** first.

---

## 6. Test checklist (with a license-tester account, app installed from Play)
- [ ] Paywall shows ₹149 / ₹999, "3-DAY / 7-DAY FREE TRIAL", "SAVE 44%".
- [ ] Buy yearly with trial → "You're Pro!", ads disappear, Pro sessions open, chat unlimited.
- [ ] Profile shows **PRO** badge.
- [ ] Trial reminder notification arrives ~24 h before the trial ends (testers: trials are 3 min — reminder skipped, that's expected).
- [ ] Cancel in Play → Profile shows "Pro ends <date> · Renewal is off"; Pro still works.
- [ ] Let it expire → Pro off, "Come back to Pro" → win-back offer shows (if offering exists).
- [ ] Uninstall → reinstall → Pro comes back automatically (or via "Restore purchases").
- [ ] Payment failure (Play test card "declines") → "Payment problem" row.
- [ ] Free user: diet question in chat → Pro card; 6th chat question → limit / video.
- [ ] Rewarded unlock: open a Pro session → Start → one rewarded ad → the workout starts at once. Back out and come back → Start asks for the ad again (nothing is saved).

---

## 7. Posters

All Pro & free sessions already have generated posters in `assets/images/pro/`.
To replace any with designed artwork, keep the **same file names and sizes**:

| Use | Size | Ratio | Safe area |
|---|---|---|---|
| **Card poster** `<key>.webp` (Workouts > Quick starts only: `cardio10`, `killerabs`) | **1000 × 494 px**, WebP q80 | ≈ 2.02 : 1 | Title & text in the **left 55%**, illustration right. Shown uncropped. Other sessions have no wide poster (the paywall and unlock sheet use the header). |
| **Header** `<key>_header.webp` (workout screen top, paywall wall, unlock sheet) | **1080 × 684 px**, WebP q68 | ≈ 1.58 : 1 | **No text** (the app writes the title). Subject in the **top-right**, keep **bottom-left 45%** (title) and **top-left 220×160** (back button) clear. Edges may be cropped ~8%. |

| **Portrait** `<key>_tall.webp` (Discover cards, "See all" grid, search) | **600 × 750 px**, WebP q72 | 4 : 5 | Shown uncropped on cards; the "See all" grid shows a square. Full-bleed photos with the head near the top: add the key to `TALL_PHOTO` in `constants/proSessions.js` so the square keeps the top. |

Format: WebP, quality 80–85, under ~80 KB each.

### Pro sessions (12) — need card + header
| Key | Session | Suggested hero image |
|---|---|---|
| `cardio10` | 10-Min Cardio Blast | Jumping jacks / high knees |
| `express7` | 7-Min Express | Push-up + wall sit split |
| `bellyfat` | Belly Fat Burner | Mountain climbers |
| `killerabs` | Killer Abs | V-ups / hollow hold |
| `boxing` | Boxing Burn | Shadow boxing punch |
| `pushup` | Push-Up Power | Diamond / decline push-up |
| `arms` | Arm Sculpt | Towel curl + chair dip |
| `booty` | Booty Builder | Hip thrust |
| `legday` | Leg Day Burnout | Jump squat |
| `back` | Strong Back & Spine | Superman hold |
| `bedtime` | Bedtime Stretch | Child's pose / cobra |
| `pelvic` | Women's Core & Pelvic Floor | Glute bridge (woman) |

### Free sessions (4) — same sizes
| Key | Session | Suggested hero image |
|---|---|---|
| `lowimpact` | Low-Impact Fat Burn | Bodyweight squat |
| `warmup` | Quick Warm-Up | Arm circles |
| `morning` | Morning Wake-Up Stretch | Cat-cow / sunrise mood |
| `desk` | Desk Fix | Chin tuck at a desk |

Also referenced: `assets/images/custom/banner_header.webp` (1080 × 720, custom-workout listing header) and `assets/images/custom/banner.webp` (1200 × 593, fallback) and `assets/images/custom/logo.webp` (256 × 256, custom-workout icon).
