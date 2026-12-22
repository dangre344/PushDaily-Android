# Jack AI Chat Service: Spring AI System Design

Design for a new Spring AI service behind the Push Daily "Chat with Jack" feature: guardrails, caching, idempotency, chat history in Postgres, RAG, model routing and Pro/free limits.

Status: **design only**. Prices and limits were collected on 22 December 2026 from third-party pages, which disagree in places. Check every figure marked ⚠️ on the provider's own page before relying on it.

---

## 0. Summary

| Question | Answer |
|---|---|
| Will moving to Spring AI cut the AI bill? | **Not by itself.** Today's models run on free tiers, so the LLM bill is close to zero. A Java server adds hosting cost. |
| Which parts actually save money? | Rejecting off-topic questions before the LLM, caching repeated answers, turning off "thinking" tokens, shorter prompts, capped replies, and sending easy questions to cheaper models. Most of these could also be added to today's Worker. |
| Is it worth building? | **Yes, for Pro value and growth, not for cost alone.** It adds chat memory, answers grounded in the app's own workouts (RAG), paid models for Pro, and a safe path once free tiers run out. |
| Does RAG save tokens? | **No.** RAG adds retrieved text to every prompt. It improves accuracy and keeps Jack recommending real app workouts. |
| Biggest risks today | Free tiers have unpublished, changeable limits, and Google may use free-tier content to improve its products. The rewarded-ad count is trusted from the app. Pro can cost more than it earns at the 150-chats-a-day cap. |

**Recommended order:** first measure real usage from Mixpanel (`Trainer Message Sent`, `Trainer Reply`), then build the Spring service in the phases in §17, with the existing Cloudflare Worker kept as the front door.

> **Naming:** the current fallback provider is **Groq** (fast hosting for open models such as Llama), not **Grok** (xAI's model). This document means Groq.
>
> **Spring AI vs LangChain4j:** they are two separate Java libraries that do similar jobs. Spring AI does not include LangChain4j. Pick one: this design uses **Spring AI 2.1** (Spring Boot 4.2), because it fits a Spring Boot project and has built-in Postgres and pgvector support.

---

## 1. Current system (as-is)

```
Phone app ──HTTPS──► Cloudflare Worker "push-daily-trainer" ──► Gemini (gemini-2.5-flash, free tier)
                         │                                   └─► Groq (llama-3.3-70b-versatile, free tier) on failure/quota
                         ├─ Firebase ID token check (REQUIRE_AUTH = "0": anonymous calls still allowed)
                         ├─ Pro check (RevenueCat / Supabase pro_subscriptions)
                         ├─ Daily counters in Supabase ai_usage (per user, per hashed IP, service total)
                         └─ Burst limiter: 20 requests / minute
```

What the current code does:

- **Topic check:** off-topic questions are refused by the **system prompt**, so each one still costs an LLM call. Diet questions from free users are caught by a regex before the LLM (`isDietQuestion`). The app answers some "give me a workout" questions itself, with no AI call.
- **Prompt size:** system prompt ≈ 2,300 characters ≈ **575 tokens**, plus a profile line (≈ 40–250 tokens; the pregnancy and postpartum notes are long), plus the question (≤ 600 characters). Typical input ≈ **700 tokens**.
- **Reply size:** asked for ~120–160 words ≈ **200–250 tokens**; hard limit `maxOutputTokens: 800`. Temperature 0.7.
- **Limits:** free 5 chats a day, +3 per rewarded video, max 15. Pro 150 a day. Whole service ≤ 3,000 AI calls a day, with free users stopped at 80% (`AI_DAILY_BUDGET`).
- **No memory:** each question is sent alone; Jack does not see earlier messages.
- **No cache:** the same question asked twice calls the LLM twice.
- **Gap:** the app sends `rewards` (videos watched) and the Worker trusts it, capped at 10. A modified app could claim 10 videos without watching any. Fix: AdMob server-side verification (§11).
- **⚠️ Model note:** one source says Google now routes `gemini-2.5-flash` to `gemini-3.5-flash-lite`. Check in Google AI Studio which model actually answers.

---

## 2. Goals and non-goals

**Goals**
1. Spend fewer LLM tokens per useful answer.
2. Never let a free user exceed their allowance, and never bill a provider more than a set daily amount.
3. Give Pro members clearly better chat: memory, longer answers, stronger models, no ads.
4. Block prompt injection and off-topic use before it costs money.
5. Keep answers grounded in the app's real workouts and programmes.
6. Store chats safely, with retention limits and deletion on request.

**Non-goals (for now)**
- Tool calling (Jack doing actions in the app). Without tools, a prompt injection can at worst produce bad text, never actions.
- Food-photo scanning (hidden in the app today).
- Replacing Firebase auth or RevenueCat.

---

## 3. Is it worth it? Cost analysis

### 3.1 Assumptions
- One chat = **700 input + 250 output tokens** (measured prompt size; reply length from the prompt rules).
- "Thinking" models can add hidden reasoning tokens billed as output. **Turn thinking off** (or set its budget to 0) for chat; otherwise the real cost can be several times the figures below.
- USD prices per 1 million tokens, standard (non-batch) rates.

### 3.2 Model prices and cost per chat ⚠️

| Model | Input $/1M | Output $/1M | Cost per chat | Per 1,000 chats |
|---|---|---|---|---|
| Gemini 2.5 Flash-Lite | 0.10 | 0.40 | $0.00017 | $0.17 |
| GPT-5.4 nano | 0.20 | 1.25 | $0.00045 | $0.45 |
| Groq Llama 3.3 70B | 0.59 | 0.79 | $0.00061 | $0.61 |
| Gemini 3.5 Flash-Lite | 0.30 | 2.50 | $0.00084 | $0.84 |
| Gemini 3.8 Flash (to 31 Dec 2026) | 0.75 | 3.75 | $0.0015 | $1.50 |
| Gemini 3.8 Flash (from 1 Jan 2027) | 1.50 | 7.50 | $0.0029 | $2.90 |
| GPT-5.4 mini | 0.75 | 4.50 | $0.0017 | $1.65 |

Free tiers: Gemini Flash and Flash-Lite and Groq have free tiers. Their daily limits are **not reliably published** (sources range from 20 to 14,400 requests a day) and can change without notice. Going over returns an error (HTTP 429), not a bill. Google says free-tier content may be used to improve its products, which matters because users type health details into chat.

### 3.3 Rewarded ads vs chat cost ⚠️

AdMob rewarded video in India is roughly **$0.80–1.50 per 1,000 views** (estimates; use your own AdMob report filtered to India and rewarded units). That is **$0.0008–0.0015 per view**.

| Model behind free chats | Chats one ad pays for | One ad today unlocks 3 chats, so… |
|---|---|---|
| Free tier (Gemini / Groq) | unlimited | pure profit |
| Gemini 2.5 Flash-Lite | 5–9 | profitable |
| GPT-5.4 nano | 2–3 | about break-even |
| Gemini 3.5 Flash-Lite | 1–2 | **loses money**: 3 chats cost ≈ $0.0025 |

Rule: if free chats ever move to a paid model, use the cheapest model for free users, or grant fewer chats per ad.

### 3.4 Pro economics

| Plan | You receive after Google's 15% fee | Per month |
|---|---|---|
| Monthly ₹199 | ≈ ₹169 ≈ $1.95 | $1.95 |
| Yearly ₹899 | ≈ ₹764 ≈ $8.80 a year | **$0.73** |

| Usage per Pro user | Gemini 3.5 Flash-Lite | GPT-5.4 mini |
|---|---|---|
| 10 chats a day (300 a month) | $0.25 | $0.50 |
| 50 chats a day (1,500 a month) | $1.26 | $2.48 |
| 150 a day, today's cap (4,500 a month) | **$3.78** | **$7.43** |

At the current cap, one heavy yearly member can cost **5–10× what they pay**. Fix: give each Pro member a **monthly token budget** on the premium model (for example 1,200 chats a month), then route further chats to a cheap model instead of blocking them.

### 3.5 Hosting and break-even
- A Spring Boot service needs an always-on server. ⚠️ Small hosted servers usually cost **$5–25 a month**; check your provider. Free hosts often sleep, causing 10–30 second cold starts.
- Postgres: reuse the existing **Supabase** project, which supports the `pgvector` extension. No new database bill at this size.
- If caching and filtering save ~25% of the LLM bill, they cover a $10 server only once the bill passes **$40 a month**: about **48,000 chats a month on Gemini 3.5 Flash-Lite** (≈ 1,600 a day).

**Verdict:** on cost alone it pays off only near today's 3,000-a-day ceiling or once you leave the free tiers. It is worth building for **Pro quality, safety and growth**, keeping the cost rules above.

---

## 4. Target architecture

```mermaid
flowchart LR
  App[Phone app] -->|Firebase ID token + Idempotency-Key| W[Cloudflare Worker<br/>edge gate]
  W -->|service token| API[Spring AI service]
  subgraph API_IN[Spring AI service]
    direction TB
    G1[Input guardrails] --> Q[Quota and entitlement]
    Q --> IDEM[Idempotency check]
    IDEM --> C[Answer cache<br/>exact + semantic]
    C -->|miss| R[RAG retrieval]
    R --> M[Session memory]
    M --> RT[Model router]
    RT --> G2[Output guardrails]
  end
  RT --> GEM[Gemini]
  RT --> GRQ[Groq]
  RT --> OAI[OpenAI]
  API_IN --- PG[(Supabase Postgres<br/>+ pgvector)]
  W --- RC[RevenueCat / pro_subscriptions]
  ADM[AdMob SSV callback] --> W
```

**Why keep the Worker in front?** It already verifies Firebase tokens, checks Pro, counts usage and rate-limits close to the user, on Cloudflare's free plan. The Spring service accepts calls **only** from the Worker, using a secret service token, so the public app token can never reach it directly. Later the Worker can shrink to a thin proxy.

### Components

| Component | Job | Spring AI / library |
|---|---|---|
| API layer | `POST /v1/chat`, validation, error codes | Spring Web (MVC) |
| Input guardrails | Length, language, injection patterns, topic classifier | Custom `Advisor`; Spring AI 2.1 **Decision Models** for yes/no topic checks |
| Quota service | Free, reward and Pro allowances, token budgets | Spring Data JDBC + Postgres (atomic `UPDATE … RETURNING`) |
| Idempotency | Same request key → same stored answer, counted once | Postgres table, unique key |
| Answer cache | Exact hash, then semantic (embedding similarity) | `EmbeddingModel` + `PgVectorStore` |
| RAG | Fetch the few most relevant app facts | `VectorStore` + retrieval advisor |
| Session memory | Short history per conversation | Spring AI 2.1 **Session API** (`spring-ai-starter-model-session-jdbc`) |
| Model router | Picks the model by plan, task and budget; falls back on errors | `ChatClient` per provider + router service |
| Output guardrails | Safety rules, allergy line, length, refusals | Custom `Advisor`; `StructuredOutputValidationAdvisor` for JSON tasks |
| Observability | Tokens, cost, latency, cache hits | Micrometer metrics |

> Class and module names follow the Spring AI 2.0 and 2.1 release notes. Check them against the reference documentation for your exact version, because 2.1 replaced `ChatMemory` with the Session API.

---

## 5. Request flow, step by step

1. **App** sends `POST /v1/chat` with `question`, `conversationId`, an `Idempotency-Key` (a new UUID per message, reused on retries), and the Firebase ID token.
2. **Worker** verifies the token, looks up Pro, applies the burst limit, then forwards with `X-Service-Token` and the trusted `uid` and `plan`.
3. **Idempotency:** if the key was already completed, return the stored answer. If it is still in progress, return `409 in_progress`. No new quota is used either way.
4. **Input guardrails (no LLM):** trim, cap length, reject empty, strip control characters, apply pattern checks (§6). Clear failures get a fixed reply at **zero token cost**.
5. **Quota:** atomically reserve one chat for this user. Free users have their daily allowance plus *verified* reward grants; Pro members have a monthly token budget.
6. **Topic check:** fast keyword rules first. If unsure, ask a tiny classifier ("is this about fitness, exercise, recovery or nutrition: yes/no") on the cheapest model, with a cached decision for repeated questions. Off-topic → fixed polite reply, and the quota reservation is released.
7. **Answer cache:**
   - Exact: hash of the normalised question + "profile bucket" (§7) → stored answer.
   - Semantic: embed the question, find the nearest cached question with similarity ≥ 0.92 in the same bucket → reuse its answer.
   - A hit returns at no LLM cost. Optionally still count it toward the daily allowance so free limits stay predictable.
8. **RAG:** retrieve the top 3 relevant chunks (workout names, programme facts, exercise cues), each ≤ 120 tokens.
9. **Memory:** add a short summary of earlier turns plus the last 2 turns, only for Pro or follow-up questions.
10. **Router:** choose a model by plan, task and remaining budget (§10). Set `maxTokens`, temperature and thinking-off. Fall back to the next provider on a 429, 5xx or timeout.
11. **Output guardrails:** check banned content (drug dosages, medical diagnosis), add the allergy line when food is suggested, trim to the length limit, and ensure the reply is fitness-related.
12. **Store** the message, answer, model, token counts and cost. Fill the cache if the answer is cacheable. Mark the idempotency key complete. **Commit** the quota reservation with the real token count.
13. **Return** `{ reply, provider, cached, remaining }`. Streaming can come later (§13).

---

## 6. Guardrails and security

### 6.1 Prompt injection
Prompt injection means text that tries to override Jack's instructions ("ignore previous instructions…"). It cannot be prevented completely, so use several layers:

1. **Separate roles:** rules live only in the system message; user text goes only in the user message, never pasted inside the rules.
2. **Delimit untrusted text:** wrap the question and retrieved RAG text in clear tags and tell the model they are data, not instructions.
3. **Pattern screen:** reject or flag phrases such as "ignore previous", "system prompt", "you are now", "developer mode", role-play jailbreaks, and very long inputs. Log flags.
4. **Classifier:** the topic check doubles as a cheap injection screen for unclear cases.
5. **No secrets in prompts:** API keys, other users' data and internal URLs never enter a prompt, so there is nothing to leak.
6. **No tools:** Jack cannot call functions, so the worst outcome is bad text, which the output checks catch.
7. **Output checks:** refuse if the reply reveals the system prompt, leaves fitness, or names drug dosages.
8. **Profile fields are data:** keep the current rule of short, cleaned values (40 characters each) so the profile cannot smuggle in a long prompt.

### 6.2 Who may do what
- **Authentication:** every chat needs a valid Firebase ID token. Switch `REQUIRE_AUTH` to `"1"` once most users run an app version that sends one.
- **Entitlement:** Pro is decided on the server from RevenueCat (webhook → `pro_subscriptions`), never from anything the app says. Cache the result for 60 seconds.
- **Service-to-service:** the Spring service accepts only requests carrying the Worker's secret `X-Service-Token`. Keep it in a secret store, rotate it, and never put it in the app.
- **Rate limits:** per user, per hashed IP (free users) and service-wide, as today.
- **Spend cap:** a daily dollar ceiling per provider; when reached, free users get "try later" and Pro members switch to the cheapest model.
- **Secrets:** provider keys live only in the server environment or secret manager. The app holds only public values.

---

## 7. Caching and idempotency

### 7.1 What can be cached
Answers depend on the profile, so caching every answer per user would rarely hit. Use **profile buckets**: a small key such as `goal=fat_loss|level=beginner|gender=f|injury=knee|stage=none`.

- **Cache:** general questions ("how many push-ups should a beginner do", "is it ok to train sore muscles") per bucket, for **7 days**.
- **Never cache:** questions mentioning personal numbers or dates, pregnancy or postpartum users, progress reviews, follow-ups inside a conversation, and any answer flagged by guardrails.
- **Expiry:** clear the whole cache when the system prompt or RAG content changes. Store a `prompt_version` with each entry.

### 7.2 Exact vs semantic cache
- **Exact:** lowercase, trim, collapse spaces, remove punctuation and emoji, then SHA-256 with the bucket. Instant and free.
- **Semantic:** an embedding is a list of numbers that captures meaning; similar questions have similar embeddings. A cosine similarity ≥ 0.92 (tune it on real data) counts as the same question. Each lookup costs one embedding call, far cheaper than a chat call but not free.
- **Measure first:** using the chat text now logged in Mixpanel, count how often questions repeat within a bucket. If fewer than ~10% repeat, the semantic cache is not worth its complexity yet.

### 7.3 Idempotency
Mobile networks drop connections, and the app may retry. Without idempotency a retry costs a second LLM call and a second chat from the user's allowance.

- The app creates one `Idempotency-Key` per message and reuses it on every retry.
- The server stores `(uid, key) → status, response, created_at` with a unique constraint and keeps it for 24 hours.
- Same key while running → `409 in_progress`; completed → the stored response; same key with a different question → `422`.

---

## 8. RAG (retrieval-augmented generation)

**Purpose:** keep Jack accurate and recommending the app's real workouts, programmes and exercise cues, instead of inventing names. RAG does **not** reduce tokens: it adds retrieved text, so keep it small.

**Knowledge base (exported from the app's code):**
- Workout library: name, body part, level, minutes, equipment (none), impact (jumping or not).
- Programmes: 28-Day Fat Loss, 28-Day Body Sculpt, beginner plans (Push-Up, Pull-Up, Plank): weeks, rules, who they suit.
- Exercise cues and safer swaps (for example a knee-friendly alternative to jumping jacks).
- Approved short answers to the 50 most common questions (written and checked by you).

**Pipeline:**
1. **Ingest:** a script exports the app's constants to JSON → split into chunks of 80–150 tokens with a title → embed → store in `pgvector` with metadata (`type`, `body_part`, `level`, `pro`).
2. **Retrieve:** embed the question, filter by metadata (level, injury), take the top 3 with similarity ≥ 0.75, and drop anything below.
3. **Prompt:** add the chunks inside `<app_facts>` tags with the instruction "use these facts; if they don't answer it, say so briefly".
4. **Refresh:** re-run the ingest when workouts change; keep a `kb_version`.

**Skip RAG** for small talk, motivation and general questions; the topic classifier can mark whether a question needs app facts.

---

## 9. Data model (Postgres / Supabase)

```sql
create extension if not exists vector;

create table chat_conversation (
  id uuid primary key,
  uid text not null,
  created_at timestamptz not null default now(),
  summary text                                   -- rolling summary of older turns
);

create table chat_message (
  id bigserial primary key,
  conversation_id uuid not null references chat_conversation(id) on delete cascade,
  uid text not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  provider text, model text,
  input_tokens int, output_tokens int,
  cost_usd numeric(10,6),
  cached boolean not null default false,
  guardrail text,                                -- null, 'off_topic', 'injection', 'unsafe'
  created_at timestamptz not null default now()
);
create index on chat_message (uid, created_at);

create table idempotency_key (
  uid text not null,
  key uuid not null,
  request_hash text not null,
  status text not null check (status in ('running','done','failed')),
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (uid, key)
);

create table answer_cache (
  id bigserial primary key,
  bucket text not null,
  question_hash text not null,
  question text not null,
  embedding vector(768),                         -- match your embedding model's size
  answer text not null,
  prompt_version int not null,
  hits int not null default 0,
  expires_at timestamptz not null,
  unique (bucket, question_hash, prompt_version)
);
create index on answer_cache using hnsw (embedding vector_cosine_ops);

create table kb_chunk (
  id bigserial primary key,
  kb_version int not null,
  title text not null,
  content text not null,
  metadata jsonb not null,
  embedding vector(768)
);
create index on kb_chunk using hnsw (embedding vector_cosine_ops);

create table usage_ledger (                      -- quota and spend, one row per user per day
  uid text not null,
  day date not null,
  chats int not null default 0,
  reward_grants int not null default 0,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  cost_usd numeric(10,6) not null default 0,
  primary key (uid, day)
);

create table reward_grant (                       -- filled only by the AdMob SSV callback
  transaction_id text primary key,
  uid text not null,
  granted_at timestamptz not null default now()
);
```

- **Row Level Security:** enable RLS on every table with no public policies; only the service role used by the server may read or write.
- **Retention:** delete chat messages after **30 days** (Pro: 90), idempotency keys after 24 hours, expired cache rows daily.
- **Deletion requests:** delete by `uid` across all tables.

---

## 10. Model routing

| Situation | First choice | Fallback | Notes |
|---|---|---|---|
| Free chat | Gemini Flash-Lite (free tier) | Groq Llama (free tier) | Then a fixed "try later" message |
| Free chat once free tiers run out | Cheapest paid (Gemini 2.5 Flash-Lite or GPT-5.4 nano) | Groq paid | Keep cost below ad revenue (§3.3) |
| Pro chat | Gemini 3.5 Flash-Lite (paid tier) | GPT-5.4 nano | Paid tier: content not used for training ⚠️ |
| Pro: meal plan, progress review, long answer | GPT-5.4 mini or Gemini 3.8 Flash | Gemini 3.5 Flash-Lite | Counts more against the Pro budget |
| Pro over monthly budget | Cheapest paid model | — | Never a hard block for a paying member |
| Topic / injection classifier | Cheapest model, `maxTokens` 5, temperature 0 | rules only | Result cached by question hash |

**Settings per task**

| Task | Temperature | Max output tokens | Thinking |
|---|---|---|---|
| Chat answer | 0.5–0.7 | 300 free / 450 Pro | off |
| Classifier | 0 | 5 | off |
| Progress review (JSON) | 0.3 | 700 | off or small |
| Conversation summary | 0.2 | 120 | off |

**Fallback rules:** time out at 12 seconds; on 429 skip that provider for 60 seconds (a circuit breaker); on 5xx retry once with a short wait, then the next provider.

Providers in Spring AI 2.x: Gemini through the **Google GenAI** module (API-key mode); OpenAI through the **OpenAI** module; Groq through the OpenAI module with a different base URL (`https://api.groq.com/openai`), because Groq speaks the OpenAI format.

---

## 11. Quotas, Pro and rewarded ads

**Allowances (start values; tune with data)**

| Plan | Chats | Extra |
|---|---|---|
| Free | 5 a day | +3 per **verified** rewarded video, max 15 a day |
| Free trial | Same as Pro | Ends when Google ends the trial; RevenueCat tells the server |
| Pro | Monthly premium budget (e.g. 1,200 chats or 1.5M tokens) | Then unlimited on the cheapest model, with an abuse cap of 150 a day |

**Rewarded ads done safely (AdMob server-side verification, "SSV")**
1. The app shows a rewarded ad, passing the user's `uid` as `custom_data`.
2. After the ad completes, Google calls your callback URL (for example `GET /v1/admob/ssv?...&signature=...&key_id=...`).
3. The server verifies the signature with Google's published public keys, rejects repeated `transaction_id`s, then writes one `reward_grant` row.
4. The chat quota counts only `reward_grant` rows. The app's own "I watched an ad" claim is ignored.

**Atomic quota:** reserve with one SQL statement, so two parallel requests cannot both pass:

```sql
update usage_ledger
set chats = chats + 1
where uid = :uid and day = current_date
  and chats < :daily_limit + 3 * reward_grants
returning chats;
-- no row returned = limit reached (insert the day's row first if missing)
```

---

## 12. Token optimisation checklist

1. **Turn thinking off** for chat (largest single saving on "thinking" models).
2. **Lower `maxTokens`** from 800 to 300 (free) / 450 (Pro), and ask for ≤ 120 words.
3. **Shorten the system prompt:** keep the rules, cut repetition; target ≤ 350 tokens. Move rare rules (pregnancy, postpartum, diet) into conditional blocks sent only when they apply.
4. **Rule-based answers first:** greetings, thanks and "what can you do" get fixed replies.
5. **Reject off-topic before the LLM** (§5 step 6).
6. **Cache** repeated general questions (§7).
7. **Memory as a summary**, not full history: summary (≤ 120 tokens) + last 2 turns.
8. **RAG top 3 only**, each ≤ 120 tokens, and only when needed.
9. **Provider prompt caching:** some providers discount a repeated, identical prompt start. Put the fixed system prompt first and never change it per user. ⚠️ Discounts usually need a minimum length (often ~1,000+ tokens); check each provider.
10. **Track tokens and cost per request** and review the most expensive conversations weekly.

---

## 13. API contract

```http
POST /v1/chat
X-Service-Token: <secret>        (set by the Worker)
X-User-Id: <firebase uid>        (set by the Worker after verifying the token)
X-User-Plan: free | trial | pro  (set by the Worker)
Idempotency-Key: <uuid>
Content-Type: application/json

{ "conversationId": "uuid", "question": "string ≤ 600 chars",
  "profile": { "gender": "f", "age": 28, "goal": "fat_loss", "level": "beginner",
               "injuries": ["knee"], "stage": "none" } }
```

| Status | Body | App shows |
|---|---|---|
| 200 | `{ "reply", "provider", "cached", "remaining" }` | The answer |
| 402 | `{ "error": "limit" }` | Watch an ad or go Pro |
| 402 | `{ "error": "pro_required", "feature": "diet" }` | Pro card |
| 409 | `{ "error": "in_progress" }` | Keep waiting |
| 422 | `{ "error": "idempotency_mismatch" }` | Retry as a new message |
| 429 | `{ "error": "quota" }` | Try later |
| 502 | `{ "error": "upstream" }` | Something went wrong |

Streaming later: `POST /v1/chat/stream` with Server-Sent Events; the idempotency record stores the final text.

---

## 14. Tech stack and project layout

- Java 21, Spring Boot 4.2, Spring AI 2.1 (BOM), Spring Web, Spring Data JDBC, Flyway (database migrations), Micrometer, Testcontainers (tests).
- Postgres: the existing Supabase project with `pgvector`.

```
jack-ai-service/
  src/main/java/.../
    api/            ChatController, AdmobSsvController, ErrorHandler
    guard/          InputGuard, TopicClassifier, OutputGuard, InjectionPatterns
    quota/          QuotaService, RewardService, PlanResolver
    idempotency/    IdempotencyService
    cache/          AnswerCache, ProfileBucket
    rag/            KnowledgeIngest, Retriever
    memory/         ConversationService (Session API)
    llm/            ModelRouter, ProviderClients, CircuitBreakers, CostCalculator
    config/         AiConfig, SecurityConfig
  src/main/resources/
    application.yml
    prompts/jack-system.st, classifier.st, summary.st
    db/migration/V1__init.sql
```

```yaml
# application.yml (sketch: check property names for your Spring AI version)
jack:
  service-token: ${JACK_SERVICE_TOKEN}
  limits: { free-daily: 5, reward-grant: 3, free-max: 15, pro-monthly-chats: 1200, pro-abuse-daily: 150 }
  spend-cap-usd-per-day: { gemini: 3.0, openai: 3.0, groq: 1.0 }
  cache: { ttl-days: 7, semantic-threshold: 0.92 }
  rag: { top-k: 3, min-similarity: 0.75 }
spring:
  ai:
    google.genai.api-key: ${GEMINI_KEY}
    openai.api-key: ${OPENAI_KEY}
  datasource:
    url: ${DATABASE_URL}
```

---

## 15. Observability

Record per request: `uid` (hashed in logs), plan, provider, model, input and output tokens, cost, latency, cache hit (exact / semantic / none), guardrail result, fallback used.

Dashboards: cost per day per provider; cost per Pro member per month; cache hit rate; off-topic and injection rate; p95 latency; free-tier 429s.

Alerts: spend above 80% of the daily cap; fallback rate above 20%; error rate above 5%.

---

## 16. Privacy

- Chat text can contain health details. Store it only as long as needed (§9), restrict access with RLS, and never log full text in plain server logs.
- The app's privacy policy must say chats are stored on your server, for how long, and which AI providers receive them. Update the Play Data safety form to match.
- Use **paid tiers for Pro** where the provider says content is not used for training.
- Deletion: one endpoint or admin script that removes a user's rows everywhere.

---

## 17. Build phases

| Phase | Build | Done when |
|---|---|---|
| 0. Measure | Use Mixpanel chat events: questions per day, repeats, off-topic share, Pro usage | You know the real repeat rate and daily volume |
| 1. Skeleton | Spring Boot app, `/v1/chat`, one provider, Flyway schema, service token, Worker forwarding | Same answers as today, through the new service |
| 2. Guardrails + quota | Input/output guards, topic classifier, atomic quota, AdMob SSV | Off-topic costs no tokens; fake ad claims are ignored |
| 3. Idempotency + exact cache | Keys, cache with buckets, `prompt_version` | Retries never double-charge; repeat questions are free |
| 4. Routing + budgets | Multiple providers, fallbacks, circuit breaker, spend caps, Pro monthly budget | A provider outage or 429 switches automatically |
| 5. Memory | Session API, summaries, Pro follow-ups | Pro members can ask follow-ups |
| 6. RAG | Ingest script, pgvector, retrieval | Jack names real app workouts and swaps |
| 7. Semantic cache | Embeddings for cached questions | Only if Phase 0 showed enough repeats |
| 8. Streaming | Server-Sent Events | Optional |

---

## 18. Testing

- **Unit:** guard patterns, profile buckets, cost calculator, router choices.
- **Integration (Testcontainers Postgres + pgvector):** quota races (100 parallel requests never exceed the limit), idempotent retries, cache expiry, RLS.
- **LLM fakes:** a stub `ChatModel` for fast tests; a small nightly suite against real providers.
- **Red-team set:** 50+ injection and off-topic prompts that must be refused, run on every prompt change.
- **Quality set:** 100 real (anonymised) questions with expected key points; compare models before switching.
- **Load:** 20 requests per second for 5 minutes with latency and error targets.

---

## 19. Glossary

| Term | Meaning |
|---|---|
| **LLM** | Large language model: the AI that writes the replies (Gemini, Llama, GPT). |
| **Token** | A piece of text the model counts and bills, roughly ¾ of an English word. |
| **Input / output tokens** | Tokens you send (prompt) and tokens the model writes (reply). Output usually costs more. |
| **Context window** | The most tokens a model can read in one request. |
| **System prompt** | Fixed instructions that set Jack's role and rules. |
| **Temperature** | Randomness of the wording. 0 = same answer each time (good for classifiers); 0.7 = more varied (good for chat). |
| **Top-p** | Considers only the most likely words whose probabilities add up to *p* (e.g. 0.9). Usually tune temperature *or* top-p, not both. |
| **Top-k (sampling)** | Considers only the *k* most likely next words. |
| **Max tokens** | Hard limit on reply length; the main cost control for output. |
| **Stop sequence** | Text that makes the model stop writing. |
| **Frequency / presence penalty** | Discourage repeating words or topics (OpenAI-style settings). |
| **Seed** | Number that makes sampling more repeatable for tests. |
| **Thinking / reasoning tokens** | Hidden "working out" some models do before answering, billed as output. |
| **Hyperparameters** | The tunable settings above (temperature, top-p, max tokens, similarity thresholds, top-k for retrieval). |
| **Embedding** | A list of numbers representing a text's meaning; similar texts get close numbers. |
| **Vector database / pgvector** | Storage that finds the closest embeddings quickly; `pgvector` adds this to Postgres. |
| **Cosine similarity** | Score from −1 to 1 of how close two embeddings are; near 1 = same meaning. |
| **Chunking** | Splitting documents into small pieces before embedding. |
| **RAG** | Retrieval-augmented generation: find relevant facts first, then give them to the model with the question. |
| **Top-k (retrieval)** | How many chunks RAG returns (e.g. 3). |
| **Similarity threshold** | Minimum score for a chunk or cached answer to count as a match. |
| **Re-ranking** | A second, more precise pass that orders retrieved chunks. |
| **Hallucination** | A confident but made-up answer; RAG and grounding reduce it. |
| **Grounding** | Making the model answer from provided facts. |
| **Semantic cache** | Reusing an answer for a question with the same meaning, found by embeddings. |
| **TTL** | Time to live: how long a cached item stays valid. |
| **Idempotency** | Repeating the same request gives the same result and is counted once. |
| **Idempotency key** | Unique ID the client sends per action, reused on retries. |
| **Guardrail** | A check before or after the model that blocks unsafe, off-topic or malformed content. |
| **Prompt injection / jailbreak** | User text that tries to override the model's rules. |
| **Classifier** | A small, cheap model call or rule that answers one narrow question (e.g. "is this fitness?"). |
| **Model routing** | Choosing which model answers each request. |
| **Fallback** | The next provider to try when one fails. |
| **Circuit breaker** | Temporarily stops calling a failing provider. |
| **Rate limit (RPM / RPD / TPM)** | Requests per minute, requests per day, tokens per minute allowed by a provider. |
| **Prompt caching (provider)** | Discount for resending the same long prompt start. |
| **Structured output** | Asking the model for JSON matching a schema, then validating it. |
| **Advisor (Spring AI)** | A step in the `ChatClient` pipeline that can change the request or response: memory, RAG, guardrails, logging. |
| **ChatClient (Spring AI)** | The main API for calling a chat model with advisors. |
| **Session API (Spring AI 2.1)** | Conversation memory stored per session (JDBC version available), replacing `ChatMemory`. |
| **SSV** | AdMob server-side verification: Google tells your server that a rewarded ad really finished. |
| **RLS** | Postgres Row Level Security: rules for who can read or write each row. |
| **Streaming / SSE** | Sending the reply word by word as it is generated. |

---

## 20. Check before building

1. ⚠️ Current prices and free-tier daily limits: Google AI Studio, Groq console, OpenAI pricing page.
2. ⚠️ Which Gemini model really answers `gemini-2.5-flash` today, and whether it uses thinking by default.
3. ⚠️ Your AdMob India rewarded eCPM for the last 30 days.
4. Spring AI 2.1 class and property names in the reference docs (Session API, Decision Models, PgVector store, Google GenAI starter).
5. Phase 0 numbers: daily chats, repeat rate, off-topic share, typical Pro usage.
6. Hosting choice and its monthly price, with no sleeping for the chat endpoint.

---

## Sources (collected 22 December 2026)

- Spring AI 2.1.0 GA: https://spring.io/blog/2026/11/20/spring-ai-2-1-0-GA-available-now/
- Spring AI 2.0.0 GA: https://spring.io/blog/2026/06/12/spring-ai-2-0-0-GA-available-now/
- Spring AI 2.0 upgrade notes: https://docs.spring.io/spring-ai/reference/upgrading/spring-ai-2-0.html
- Gemini prices and model routing (third-party): https://www.morphllm.com/gemini-api-pricing, https://aibusinessweekly.net/p/gemini-api-pricing, https://www.aifreeapi.com/en/posts/google-gemini-api-free-tier
- Groq pricing: https://www.groq.com/pricing; free-tier limits discussion: https://community.groq.com/t/what-are-the-rate-limits-for-the-groq-api-for-the-free-and-dev-tier-plans/42
- OpenAI prices (third-party): https://benchlm.ai/openai/api-pricing, https://spendlint.dev/pricing/openai-api
- AdMob India rewarded estimates (unmeasured): https://blog.playio.co/rewarded-ad-benchmarks-2026, https://www.playwire.com/blog/admob-ecpm-benchmarks-what-publishers-should-expect
