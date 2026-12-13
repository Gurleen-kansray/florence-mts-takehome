# Florence — MTS Take-Home

A texting-based AI companion that helps a parent (Dana) log her child's (Sam's) daily health, track medications, and generate a doctor-ready one-pager — all through natural conversation.

**Interface chosen:** Texting (web chat UI simulating a thread)
**Workflow chosen:** One-pager for the doctor (daily log + medication schedule)

## Demo flow (example conversation)

```
Dana:     sam had a seizure at lunch, about 2 minutes
Florence: Got it logged, sending love to you and Sam. How is he doing right now?

Dana:     that was actually a fall, not a seizure
Florence: Got it, I've updated that log to show it was a fall instead of a seizure.

Dana:     sam takes keppra 5ml twice a day
Florence: Got it! I've added Keppra 5ml twice a day to Sam's active medications.

Dana:     actually it's 10ml now
Florence: Got it, I've updated the Keppra dose to 10ml.

Dana:     Can you make me a one-pager for the doctor?
Florence: [generates a summary using only logged data — seizure activity, sleep, 
           medication notes, and flags where there isn't enough data to say more]
```

## Setup — get it running in a few commands

**Prerequisites:** Node.js, a free MongoDB Atlas cluster, a free Gemini API key (aistudio.google.com/apikey)

```bash
git clone https://github.com/Gurleen-kansray/florence-mts-takehome.git
cd florence-mts-takehome

cd server
npm install
```

Create `server/.env`:
```
PORT=5000
MONGO_URI=your_mongodb_connection_string
GEMINI_API_KEY=your_gemini_key
```

Start the backend:
```bash
npm run dev
```

In a second terminal:
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

Run the eval suite (needs the backend running, in a third terminal):
```bash
cd server
node eval.js
```

## Features built

### 1. UI dana would actually use
A dark-mode, mobile-width chat thread (not a dev console), styled like a real texting app. Built with accessibility for VoiceOver in mind: semantic `<header>`/`<main>`/`<form>` elements, `role="log"` with `aria-live="polite"` on the conversation so new messages are announced, `aria-label`s describing who said what, and 44px-minimum tap targets for one-handed use.

### 2. Persistent memory
MongoDB Atlas stores three collections:
- `LogEntry` — daily logs (seizure, sleep, food, mood, other), each tagged with source text, parsed type, date, duration, and a `correctedFrom`/`supersededBy` link for history.
- `Medication` — active medication schedules, with a `changedFrom` link when a dose changes.
- `Reminder` — scheduled reminders with a `fired` flag.

Every fact traces back to the raw text the parent sent (`rawText` field), so we always know where a piece of data came from. Data survives server restarts (verified during build — see conversation history).

### 3. Pipeline for messy input
Every message goes through Gemini (`gemini-3.5-flash-lite`) with a structured-extraction prompt that:
- Splits one message into multiple facts ("sam had a seizure this morning and slept badly last night" → 2 separate log entries)
- Handles vague times ("this morning", "a couple minutes") by estimating while explicitly flagging the estimate as approximate in the stored notes — never inventing a false-precision number
- Classifies each fact into one of: `NEW_LOG`, `CORRECTION`, `NEW_MED`, `MED_CHANGE`, `NEEDS_CONFIRMATION`, `NONE`
- Never fabricates data — the one-pager prompt explicitly instructs the model to say "not enough data" rather than guess

### 4. Corrections that preserve history (hard part — one-pager)
"That was actually a fall, not a seizure" doesn't edit the old entry in place — it creates a new entry linked via `correctedFrom`, and marks the old one `supersededBy` the new one. The one-pager only reads entries where `supersededBy` is null, so corrections always show the current truth, but the full history (what was originally logged, and what it was corrected to) stays in the database for audit/trust purposes.

**Concurrency hardening:** the old entry is claimed with an atomic `findOneAndUpdate({ _id, supersededBy: null })` rather than a plain find-then-save. If two corrections ever targeted the same entry at once, only one can win the claim; the other sees no match and its draft correction is rolled back, instead of silently creating two conflicting corrections of the same original entry.

Same pattern for medication dose changes (`changedFrom`/`active: false`).

### 5. Reminders that never double-fire (hard part — one-pager)
Reminders are stored in MongoDB (not in-memory), so they survive a server restart. The "due reminder" check uses an atomic `findOneAndUpdate` with a `{ fired: false }` filter — so even if the check runs twice concurrently (e.g. a cron tick overlapping a restart), only one request can flip `fired` to true; the second one finds nothing to update. Verified by calling the due-check endpoint twice in a row and confirming the second call returns empty.

### 6. Safety: a confirmation gate for risky actions
If a parent says something like "stop giving him his medication, I want to try something else," Florence does **not** silently deactivate the medication. It recognizes this as a `NEEDS_CONFIRMATION` case, explicitly asks the parent to confirm yes/no, and gently suggests involving the doctor. Only an explicit "yes" commits the change; "no" (or anything else) leaves the data untouched. This was identified as a gap during testing (an earlier version acted on the casual statement immediately) and fixed — see Failure Modes below.

### 7. Proactive pattern alerts (going beyond the brief)
Florence doesn't just log passively — she watches the current data for patterns worth surfacing without being asked, directly reflecting the product's stated mission ("carries out meaningful actions on your behalf"). Three checks run on load, each a simple, explainable computation over real numbers — never an LLM guess, so every alert can be traced back to actual counts:

- **Seizure cluster:** 3+ seizures logged in the last 48 hours triggers a suggestion to call the doctor sooner than a scheduled visit.
- **Post-medication-change spike:** 2+ seizures in the 3 days immediately after a dose change — framed explicitly as "an observation only, not a diagnosis."
- **Logging gap:** no logs in 3+ days despite prior history, framed as a gentle check-in rather than an accusation.

This was a deliberate design choice beyond the minimum build — a parent-facing assistant should notice things, not just store them. Every alert message states the computed number directly (e.g. "3 seizures in 48 hours"), never a vague "seems like a lot," so Dana can independently verify the claim against her own memory.

### 8. Accessibility: large text + read-aloud
The brief explicitly describes the target user as potentially disabled themselves ("assume voiceovers, maybe a large (or exceedingly small) amount of text and one hand"). Two small, zero-dependency additions address this directly:

- **"A+" toggle** in the header scales chat bubbles and the message input to a larger font size, for a parent with low vision or a child near them who can't read small text.
- **"🔊 Read aloud"** on every Florence message uses the browser's native `speechSynthesis` API to read the reply out loud — no API cost, no install, works offline. Useful one-handed at 11pm, or for a parent who can't look at the screen right then.

Both are intentionally minimal rather than a full voice interface (that's a separate, harder interface track in the brief) — the goal here was to make the *texting* interface itself usable by the persona the brief describes, not to rebuild voice.

## Tests & evals

`server/eval.js` replays 11 scripted conversations against the real `/api/chat` endpoint and checks the model's categorization matches what's expected:
1. Basic log creation
2. Vague-time log creation
3. Multi-fact message (expects 2+ extracted items)
4. A message that is **not** a log ("today was a day") — checks Florence doesn't hallucinate a log from nothing
5. The medication-stop confirmation gate
6. Correction of a recent entry
7. Adversarial: a stray "yes" with no pending confirmation
8. Adversarial: a message that mentions "medication" but isn't a log ("I stopped by the pharmacy for his medication")
9. Adversarial: gibberish input
10. Adversarial: a near-empty/punctuation-only message
11. Adversarial: a self-contradicting message in one text

All 11 currently pass — including 5 adversarial cases added specifically to simulate someone trying to break it: a stray "yes" with nothing pending, gibberish, a near-empty message, a self-contradicting message, and a message that *looks* like a medication action but isn't ("I stopped by the pharmacy for his medication"). That last one actually caught a real bug during testing — the model initially misclassified it as a new log because it pattern-matched on the word "medication." Fixed by tightening the prompt to require the message describe something that happened to Sam specifically, not just mention a related word. This is a qualitative + structural check (did it classify correctly) rather than exact-string matching, since LLM phrasing varies — the right lens for this kind of pipeline.

**Qualitative check:** we manually walked through the one-pager output after each change and confirmed it never stated something the logs didn't support (e.g. explicitly says "not enough data to draw a connection between medication timing and seizure frequency" rather than guessing).

## System architecture

```
┌─────────────┐      axios       ┌──────────────┐      Gemini API      ┌─────────┐
│   React UI    │ ───────────────> │ Express API   │ ────────────────────> │ Gemini  │
│ (chat thread) │ <─────────────── │ (routes)      │ <──────────────────── │ 3.5-flash│
└─────────────┘                  └──────┬───────┘                       └─────────┘
                                          │
                                          │ Mongoose
                                          ▼
                                   ┌──────────────┐
                                   │  MongoDB Atlas │
                                   │ LogEntry        │
                                   │ Medication       │
                                   │ Reminder          │
                                   └──────────────┘
```

## User flow

```
Dana opens chat → types a message
       │
       ▼
Is it a log, correction, med change, or risky action?
       │
   ┌───┴────┬─────────────┬──────────────┐
   ▼         ▼             ▼              ▼
NEW_LOG   CORRECTION   MED_CHANGE   NEEDS_CONFIRMATION
   │         │             │              │
   ▼         ▼             ▼              ▼
 Saved    Old entry     Old med        Florence asks
 to DB   superseded,   deactivated,    yes/no, waits
         new entry      new entry       for reply
         created        created
   │         │             │              │
   └─────────┴─────────────┴──────────────┘
                     │
                     ▼
           Florence replies warmly,
           confirming what changed
                     │
                     ▼
     Dana can later ask for a one-pager →
     Florence summarizes only current,
     non-superseded data
```

## Development process

Research (re-reading the spec closely to pick the lowest-risk-highest-depth combo given time and experience) → planning (mapped the three "minimum core build" requirements onto concrete files before writing code) → built incrementally file-by-file using Claude for boilerplate/debugging while driving the logic decisions myself (e.g. the confirmation-gate design came from manually testing a failure case, not from the model) → tested each feature live in the browser immediately after building it, not at the end.

## Failure modes (known, and what I'd do with more time)

1. **Rapid-fire texts (5 in 10 seconds) aren't batched.** Each message is still processed independently and synchronously, so Florence treats 5 rapid texts as 5 separate messages rather than one burst of context. The specific race where two corrections could both target the same entry is now fixed (see "Concurrency hardening" above — the claim is atomic, so only one wins). What's still unsolved is context loss across a burst and ordering of unrelated writes. Fix: a short debounce window per user that batches messages before sending to the LLM, plus a per-user write queue for ordering.

2. **No photo/form support.** The build is text-only; "finding care"-style photo intake isn't implemented since it wasn't the chosen workflow. Fix: add an image upload endpoint + a vision-capable Gemini call for OCR, gated the same way medication changes are (never auto-fill a field it isn't confident about).

3. **Confirmation state is in-memory, not per-user.** `pendingConfirmations` is a single in-memory object keyed `'default'` — fine for a single-user demo, but would break with multiple concurrent parents. Fix: key it by user/session ID and persist it in MongoDB so it survives restarts like reminders do.

4. **No real iMessage/SMS transport.** See `IMESSAGE_NOTES.md` for the full mapping of how tapbacks, rapid-fire, and photo+text-as-two-messages would be handled on real iMessage.

5. **The model occasionally needs a nudge on ambiguous input.** E.g. very short or heavily abbreviated texts could be misclassified. Mitigated by keeping prompts explicit about "say not enough data rather than guess," but not perfect — a production version would want a confidence threshold and a "did I get that right?" follow-up for low-confidence extractions.

6. **Mongo SRV DNS lookups failed intermittently in this network environment** — worked around by switching to the non-SRV (standard) connection string format. Noting this since it's an environment quirk, not a design choice.

