# iMessage Interface Mapping

This project uses a web chat interface instead of real iMessage/SMS, for speed of development. Here's how each piece would map to real iMessage mechanics:

## Current build → iMessage equivalents

**Regular logs & multi-fact messages**
Work identically over iMessage — a text is a text. No changes needed.

**Confirmation flow (medication stop/change)**
Currently implemented as typed "yes"/"no". On real iMessage, this should use **tapbacks** (👍/👎) as the primary interaction, since tapbacks are faster for a tired, one-handed parent than typing. Fallback: if the parent types "yes"/"no"/"stop" instead of tapping back, the backend should still recognize it (current regex-based matching already does this).

**Rapid-fire texts (5 messages in 10 seconds)**
Not currently handled — our backend processes each POST request independently and synchronously. On real iMessage, 5 texts arriving in quick succession could cause two problems:
1. Race condition: two messages both trying to correct the same log entry before the first write completes.
2. Context loss: Florence should treat 5 rapid texts as parts of one thought, not 5 separate unrelated messages.

Fix with more time: a short debounce window (e.g. 3-5 seconds) that batches incoming messages per-user before sending to the LLM as one combined context, plus a per-user mutex/queue so corrections apply in order.

**Photo + text arriving as two messages**
Not handled — our build is text-only. On iMessage, a parent might send a photo of a medication bottle followed by a text ("this is the new dose"). These arrive as two separate webhook events. Fix with more time: hold the most recent unconfirmed photo in a short-lived per-user buffer, and when a text arrives within ~30 seconds, treat it as referring to that photo.

**Delivery failures**
Not handled. On iMessage/SMS, a message can fail to deliver silently. Fix with more time: track message status via the provider (e.g. Twilio delivery webhooks) and retry or alert if Florence's reply doesn't deliver.

## Why these weren't built
Given the 6-hour window, we prioritized depth on the core workflow (daily log, corrections, medication tracking, reminders, safety confirmation) over building these iMessage-specific mechanics, per the brief's "depth > breadth" guidance. These are documented here as known gaps with a concrete fix plan, per the submission requirements.