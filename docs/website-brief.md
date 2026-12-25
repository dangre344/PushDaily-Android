# Push Daily website: brief

Everything needed to design and build the Push Daily landing site: colours, images, features, pages, form, tracking and links. Colours, limits and names come from the app's code. Store facts were read from the Play listing on 24 December 2026.

**Goal of the site:** get visitors to install the app. Second goal: let businesses and users contact us.

## 1. Basics

| Item | Value |
|---|---|
| Name | Push Daily |
| Play Store title | Push Daily:AI Home Workout App |
| Team name | FlexiCoach Team |
| One line | Home workouts, every day. No gym, no equipment. |
| Released | May 2026 |
| Platforms | Android now, iOS coming soon |
| Location | Maharashtra, India (available worldwide) |
| Contact email | supportflexicoach@gmail.com |
| Instagram | https://www.instagram.com/pushdaily_workouts/ (@pushdaily_workouts) |
| Play Store | https://play.google.com/store/apps/details?id=com.pushdaily.homeworkout.fit |
| iOS | "Coming soon" badge, not a link |
| Domain | To be decided |

### Play Store link with tracking

Use this link on every button and change `utm_content` for each spot (`hero`, `header`, `features`, `pro`, `footer`). The app already reads these tags, so we can see which installs came from the website.

```
https://play.google.com/store/apps/details?id=com.pushdaily.homeworkout.fit&referrer=utm_source%3Dwebsite%26utm_medium%3Dlanding%26utm_campaign%3Dlaunch%26utm_content%3Dhero
```

## 2. Colour palette

### Brand

| Name | Hex | Use |
|---|---|---|
| Primary orange | `#FF6B35` | Main brand colour, buttons, highlights |
| Light orange | `#FF8A4C` | Start of the button gradient |
| Deep orange | `#E8551F` | End of large gradients |
| Secondary | `#F7931E` | Accents |
| Yellow | `#FFD23F` | Stars, streaks, rewards |
| Soft orange | `#FFF3EE` | Chips, banners, soft sections |
| Logo red | `#DE0402` | Only inside the logo |

### Light and dark theme

| Token | Light | Dark |
|---|---|---|
| Primary | `#FF6B35` | `#FF7A45` |
| Page background | `#FFFFFF` | `#121318` |
| Section background | `#F7F8FA` | `#121318` |
| Card | `#FFFFFF` | `#1C1E26` |
| Border | `#EEF0F4` | `#2A2D38` |
| Track / divider | `#E2E8F0` | `#2A2D38` |
| Heading text | `#0F172A` | `#F9FAFB` |
| Body text | `#2D3436` | `#F3F4F6` |
| Muted text | `#64748B` | `#9CA3AF` |
| Soft orange | `#FFF3EE` | `#3A2418` |

### Status and category colours

| Use | Hex | | Category | Hex |
|---|---|---|---|---|
| Success | `#00B894` | | Beginner | `#0EA5E9` |
| Error | `#D63031` | | Burn calories | `#FF6B35` |
| Warning | `#F59E0B` | | Abs & core | `#F43F5E` |
| | | | Strength | `#2563EB` |
| | | | Stretch & mobility | `#10B981` |
| | | | Posture & back | `#6366F1` |
| | | | Pregnancy & new moms | `#EC4899` |

### Gradients

- Buttons: `#FF8A4C` → `#FF6B35`
- Hero and large banners: `#FF8A4C` → `#FF6B35` → `#E8551F`

### Readable text (important)

White on `#FF6B35` has a contrast of only 2.8:1, which is hard to read at small sizes.

- **Buttons:** use dark text `#0F172A` on orange (6.3:1), or white text on `#C2410C` (5.2:1).
- **Orange text or links on white:** use `#C2410C`, not `#FF6B35`.
- **White on the orange gradient:** decoration only, such as the logo or a big number that is repeated in text.

### CSS variables

```css
:root {
  --primary: #FF6B35;      --primary-light: #FF8A4C;  --primary-deep: #E8551F;
  --primary-text: #C2410C; --secondary: #F7931E;      --accent: #FFD23F;
  --primary-soft: #FFF3EE; --on-primary: #0F172A;
  --bg: #FFFFFF;           --section: #F7F8FA;        --card: #FFFFFF;
  --border: #EEF0F4;       --track: #E2E8F0;
  --heading: #0F172A;      --text: #2D3436;           --muted: #64748B;
  --success: #00B894;      --error: #D63031;
  --gradient: linear-gradient(135deg, #FF8A4C, #FF6B35);
  --gradient-hero: linear-gradient(135deg, #FF8A4C, #FF6B35, #E8551F);
}
@media (prefers-color-scheme: dark) {
  :root {
    --primary: #FF7A45;      --primary-text: #FF7A45; --primary-soft: #3A2418;
    --bg: #121318;           --section: #121318;      --card: #1C1E26;
    --border: #2A2D38;       --track: #2A2D38;
    --heading: #F9FAFB;      --text: #F3F4F6;         --muted: #9CA3AF;
  }
}
```

## 3. Look and feel

- **Font:** Open Sans (same as the app). Weights: 400 body, 600 labels, 700 buttons, 800 headings. Add Noto Sans Devanagari if we add Hindi.
- **Shape:** rounded cards, pill-shaped chips, thin borders, soft shadows.
- **Tone:** short, friendly, encouraging. Never shame anyone's body.
- **Animation:** small and quick. Turn it off for visitors who choose reduced motion.
- **Mobile first:** most visitors will come from Instagram on a phone.

## 4. Images

All paths are inside the app project, `C:\MyWorkout`.

| Use on the site | File |
|---|---|
| Logo, 256 px | `assets/images/custom/logo.webp` |
| Large icon, 1024 px | `assets/icon.png` (crop the black border first) |
| Orange brand banners | `assets/images/custom/banner.webp`, `banner_header.webp` |
| Push-up counter section | `assets/images/pushupcam.webp` |
| Body-part cards | `assets/images/abs.webp`, `arms.webp`, `back.webp`, `chest.webp`, `legs.webp`, `shoulder.webp` |
| Program cards | `assets/images/program/pushup_tall.webp`, `pullup_tall.webp`, `plank_tall.webp`. For 28-Day Body Sculpt use `assets/images/pro/back_tall.webp` |
| Session cards | `assets/images/pro/*_tall.webp`, except `bellyfat_tall.webp` |
| Short exercise clips | `assets/exercise-videos/*.mp4` (230 files, about 9 MB in total) |
| Celebration animations | `assets/animations/congrats.json`, `trophy.json` (Lottie) |

**Don't use:**
- Before/after pictures (`fatloss_tall.webp`, `sculpt_tall.webp`, `bellyfat_tall.webp`). They suggest a promised result.
- The Jack mascot images (`assets/widget/mascot_*.png`). Our ads don't use them, and ads will link to this page.

**Still needed:** 5 or 6 clean phone screenshots (home, workout player, push-up counter, Jack chat, progress, widget), and one 1200 × 630 image for link previews.

## 5. Features to show

### Ready to show

| Feature | Short text for the site |
|---|---|
| Home workouts | 60+ workouts for abs, chest, arms, back, shoulders, legs and full body. No equipment. |
| Exercise clips | Short clips show how each move is done. |
| Three levels | Beginner, intermediate and advanced. |
| Quick sessions | Fit a workout into 5 to 15 minutes. |
| Beginner plans | First Push-Up in 10 days of practice, First Pull-Up in 12, 2-Minute Plank in 10. |
| Custom workouts | Pick your own exercises and save them. |
| Jack, the AI trainer | Ask about form, workouts and training. |
| Train today | Suggests the muscle group that has rested longest. |
| Push-up counter | Your phone's camera counts your push-ups. Join the daily leaderboard. |
| Pregnancy and new moms | Gentle workouts for before and after birth. |
| Posture and recovery | Posture, neck, back and knee sessions. |
| Progress | Streaks, calories, active days and a weight graph. |
| Levels and badges | 8 levels from Rabbit to Dragon, and 26 achievements. |
| Water and period tracking | Period data stays on the phone and is never uploaded. |
| Home screen widget | See your streak and start with one tap. |
| Daily quiz | Learn one new thing about fitness each day. |
| Works offline | Workouts need no internet. |
| English and Hindi | Both are listed on the Play Store. |

Write plans as "10 days of practice", not "do a push-up in 10 days".

### Show only once they are live on the Play Store

| Feature | Short text |
|---|---|
| Today's plan (Pro) | One workout and four meal ideas each day, Indian or international, veg or non-veg. |
| Morning plan reminder (Pro) | Your plan, ready at 7:30. |
| Widget with meals (Pro) | The meal for this time of day on your home screen. |
| New plan every cycle (Pro) | A fresh 28-day plan after you finish one. |
| Year recap (free) | Your year in workouts, told as a short story. See section 9. |

### Don't show

- **Recipe library:** not built yet.
- **Food label scanner:** switched off in the current code, although the Play Store text still mentions it.

## 6. Free and Pro

| | Free | Pro |
|---|---|---|
| Workouts & custom plans | ✓ | ✓ |
| 28-day plans, new every cycle | – | ✓ |
| Daily workout + meal plan | – | ✓ |
| Diet, calories & macros | – | ✓ |
| Pro sessions | Unlock by video | ✓ |
| Chat with Jack | 5 / day | 150 / day |
| Reminders & widget | Basic | + Meals & plan |
| Ad-free | – | ✓ |

**Don't print prices on the site.** They differ by country and offer. Write: "See the price for your country in the app. Renews automatically, cancel anytime in Google Play."

## 7. Pages

| Page | Address | Content |
|---|---|---|
| Home | `/` | See section 8 |
| Features | `/features` | Full feature list with screenshots and clips |
| Pro | `/pro` | Free and Pro table, how to cancel |
| About us | `/about` | Who we are and why we built it |
| Contact | `/contact` | Form, email and Instagram |
| Privacy policy | `/privacy` | Text from `docs/privacy-policy.md` |
| Terms of use | `/terms` | Still to be written |
| Delete my data | `/delete-data` | Steps from the privacy policy |
| Not found | `/404` | Friendly message and a Home button |

**Header:** logo, Features, Pro, About, Contact, "Get the app" button.
**Footer:** Play Store badge, "iOS coming soon", Instagram, email, Privacy, Terms, Delete my data, medical note.

## 8. Home page, top to bottom

1. **Hero.** Heading: "Push a little. Every day." Text: "Home workouts with no gym and no equipment. Pick a level, press start." Google Play button, "iOS coming soon" badge, and a phone mock-up.
2. **Proof bar.** 60+ workouts · 3 levels · No equipment · Works offline.
3. **Find your workout** (interactive). Pick a body part, a level and a time; see a matching workout and a clip, then "Do it in the app".
4. **Features.** Six cards: workouts, plans, Jack, push-up counter, progress, widget.
5. **Try a move** (interactive). Tap through short clips with a 20-second timer. A small confetti animation at the end.
6. **Plans.** First Push-Up, First Pull-Up, 2-Minute Plank and 28-Day Body Sculpt.
7. **Meet Jack.** A short sample chat, labelled as an example.
8. **Free and Pro.** Short version of the table.
9. **Questions.** See section 10.
10. **Last call.** "Your first workout takes 5 minutes." Google Play button.

**Ratings:** the listing showed 4.4 stars from 23 reviews and 1K+ downloads. Update these if you show them, and only use real reviews, with the reviewer's permission.

## 9. Year recap

The app shows each user a short story of their year, like Spotify Wrapped. The website shows the same story, with example numbers.

**Ready-made file:** `docs/website-recap.html`. It runs the app's own recap screen, so colours, fonts, wording and animations match. Copy it into the website's public folder and add:

```html
<iframe src="/website-recap.html" title="Example of the Push Daily year recap"
  loading="lazy" style="width:360px;max-width:100%;height:700px;border:0;border-radius:36px"></iframe>
```

- **Where:** on the home page. Heading: "Your year, in motion." Text: "Push Daily turns your 2026 workouts into a story."
- **When:** only once the app version with the recap is live. Place it right under the hero until 9 January 2027, then take it down: the app hides it after that date too.
- **Honest label:** the "Example" tag must stay, because the numbers are not the visitor's own.
- **Size:** about 0.9 MB, so keep `loading="lazy"`. It starts only when the visitor taps Play.

The wording changes by itself: present tense until 31 December, past tense from 1 January.

| Slide | Text from 1 January | Background |
|---|---|---|
| Intro | That was your 2026. What a year. | `#2A1710` → `#121318` |
| Workouts | You showed up for 49 workouts | `#E8551F` → `#A8330B` |
| Food | You burned about 23 pizza slices | `#C81E4A` → `#6D1036` |
| Quiz | What did you train most? | `#4338CA` → `#1E1B4B` |
| Streak | 14 days in a row | `#B45309` → `#5B1D07` |
| Best month | August was your month | `#0F766E` → `#07383A` |
| Type | In 2026, you were our Evening Warrior | `#6D28D9` → `#2A1065` |
| End | My 2026 card, then "Get the free app" | `#2A1710` → `#121318` |

Big numbers are white, highlights and the main button are `#FFD23F`.

**Tracking:** the file sends its events to the page. Pass them to Mixpanel only after the visitor has accepted tracking:

```js
window.addEventListener("message", (e) => {
  if (e.origin === location.origin && e.data?.type === "push-daily-recap") {
    mixpanel.track(e.data.name, { ...e.data.props, source: "website" });
  }
});
```

Main events: `Recap Demo Played`, `Recap Quiz Answered`, `Recap Food Switched`, `Recap Closed` and `Get App Clicked` (position = recap).

## 10. Ready-to-use text

**About us**

> Push Daily is made by the FlexiCoach Team in Maharashtra, India. We believe fitness should fit into your day, not take it over. So we built an app that needs no gym, no equipment and very little time: open it, pick a workout, and move. We launched in May 2026 and improve it with the feedback our users send us.

**Questions**

- **Is it free?** Yes. The standard workouts are free, with ads. Pro is optional.
- **Do I need equipment?** No for the home workouts. The pull-up plan needs a bar.
- **Does it work offline?** Workouts do. Jack, the leaderboard and purchases need internet.
- **Do I need an account?** No email, phone number or password is needed.
- **Is there an iPhone app?** It's coming soon. Leave your email on the contact page to hear about it.
- **How do I cancel Pro?** Google Play → Payments & subscriptions → Subscriptions → Push Daily.

**Medical note (footer)**

> Push Daily provides general fitness information, not medical advice. Please talk to a doctor about any health concern, injury or pregnancy before you start.

**Wording rules:** no promised results ("lose 5 kg"), no "burn belly fat", no "best" or "#1", no fake reviews, no fake countdowns. Say "can help", not "will".

## 11. Contact form

| Field | Required | Rules |
|---|---|---|
| I'm contacting you about | Yes | Business, App support, Feedback, iOS launch, Other |
| Name | Yes | 2 to 80 characters |
| Email | Yes | Valid email |
| Company | No | Shown only for Business |
| Reason / message | No | Up to 1,000 characters |
| Agreement checkbox | Yes | "I agree that Push Daily may use these details to reply to me." Link to the privacy policy. Not ticked in advance. |

- **Sent message:** "Thanks, {name}. We've got your message and will reply by email."
- **Failed message:** "That didn't send. Please try again, or email supportflexicoach@gmail.com." Keep what they typed.
- **Where it goes:** website → a small Cloudflare Worker → a `contact_messages` table in Supabase, plus an email to us.
- **Spam:** Cloudflare Turnstile, a hidden trap field and a limit per visitor.
- **Security:** the Supabase service key stays on the Worker, never in the website code. The table must not be readable by the public.

```sql
create table contact_messages (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  topic text not null check (topic in ('business','support','feedback','ios','other')),
  name text not null check (char_length(name) between 2 and 80),
  email text not null check (char_length(email) <= 254),
  company text check (char_length(company) <= 120),
  message text check (char_length(message) <= 1000),
  status text not null default 'new'
);
alter table contact_messages enable row level security;
-- No policies: only the Worker's service key can read or write.
```

## 12. Tracking with Mixpanel

Use a separate Mixpanel project, "Push Daily Web", so website visits don't mix with app numbers. Its token goes in a public website setting such as `PUBLIC_MIXPANEL_TOKEN`.

| Event | Properties |
|---|---|
| `Page Viewed` | page, utm_source, utm_campaign, device |
| `Get App Clicked` | position (hero, header, features, pro, footer) |
| `iOS Interest Clicked` | position |
| `Instagram Clicked` | position |
| `Workout Finder Used` | body_part, level, minutes |
| `Exercise Clip Played` | exercise |
| `Feature Opened` | feature |
| `FAQ Opened` | question |
| `Contact Form Started` | topic |
| `Contact Form Submitted` | topic, has_message |
| `Contact Form Failed` | reason |

**Main funnels**
1. `Page Viewed` → `Get App Clicked`, then compare with installs tagged `utm_source = website` in the app.
2. `Page Viewed` → `Contact Form Started` → `Contact Form Submitted`.

**Privacy rules**
- Never send the name, email, company or message to Mixpanel.
- Ask for consent before loading Mixpanel, with "Accept" and "Decline" equally visible. The site works fully after "Decline".
- Turn off session recording, or hide all form fields in it.

## 13. How to build it

- **Site:** Astro (fast, mostly static pages), with small interactive parts.
- **Hosting:** Cloudflare, which we already use for the app's server.
- **Form:** its own Cloudflare Worker, separate from the app's server, so a website problem can't affect the app.
- **Place:** its own repository, separate from the app.

**Search and sharing:** page titles and descriptions, link preview image, sitemap, `robots.txt`, and `MobileApplication` structured data.

- **Home title:** Push Daily: Home Workouts With No Equipment
- **Home description:** Free home workouts for every level. No gym, no equipment. Follow short sessions, track your streak and ask Jack, your AI trainer.

**`/app-ads.txt`:** AdMob uses this file to confirm who may sell our ads. Copy the line from AdMob → Apps → View all apps → app-ads.txt. The domain must match the website in the Play Store listing.

## 14. Before launch

- [ ] Works on a small phone (360 px wide), tablet and computer
- [ ] Mobile Lighthouse score of 90 or more
- [ ] Usable with a keyboard and a screen reader, with readable colours
- [ ] Every Play Store button opens the app page with its own `utm_content`
- [ ] Form tested: success, failure, empty fields and spam
- [ ] No secret keys in the website code
- [ ] Privacy policy covers the website: contact form, Mixpanel and Cloudflare
- [ ] Only features that are live on the Play Store are shown
- [ ] Website address added to Play Console and the Instagram bio
- [ ] Privacy policy address updated in Play Console and the app

## 15. Decisions still open

1. Which domain name?
2. A business email on that domain, or keep supportflexicoach@gmail.com?
3. English only, or English and Hindi at launch?
4. Where should form messages be emailed?
5. Who are the people on the About page, and do they want names and photos there?
