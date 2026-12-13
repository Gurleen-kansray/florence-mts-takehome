const express = require('express');
const router = express.Router();
const { GoogleGenAI } = require('@google/genai');
const LogEntry = require('../models/LogEntry');
const Medication = require('../models/Medication');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// in-memory pending confirmations (fine for a take-home demo; would be per-session/persisted in prod)
const pendingConfirmations = {};

router.post('/', async (req, res) => {
  try {
    const { message } = req.body;
    if (!message || !message.trim()) {
      return res.status(400).json({ success: false, error: 'empty message' });
    }

    // Check if this message is a yes/no reply to a pending confirmation
    const pending = pendingConfirmations['default'];
    if (pending) {
      const isYes = /^(yes|yep|yeah|confirm|do it|go ahead)/i.test(message.trim());
      const isNo = /^(no|nope|don't|stop|cancel|wait)/i.test(message.trim());
      if (isYes) {
        delete pendingConfirmations['default'];
        const oldMed = await Medication.findById(pending.medicationId);
        if (oldMed) {
          oldMed.active = false;
          await oldMed.save();
        }
        return res.json({ success: true, reply: `Done — I've stopped logging ${pending.medName} as active. Please make sure this is discussed with Sam's doctor before stopping any medication in real life.` });
      } else if (isNo) {
        delete pendingConfirmations['default'];
        return res.json({ success: true, reply: "Okay, I haven't changed anything. Let me know if you'd like to talk it through." });
      }
      // if unclear, fall through and let it re-prompt below via normal flow, but keep pending active
    }

    const recentLogs = await LogEntry.find().sort({ createdAt: -1 }).limit(5).lean();
    const recentLogsText = recentLogs.map(l =>
      `id:${l._id} | ${new Date(l.date).toDateString()} | ${l.type} | ${l.notes || l.rawText}`
    ).join('\n');

    const activeMeds = await Medication.find({ active: true }).lean();
    const activeMedsText = activeMeds.map(m =>
      `id:${m._id} | ${m.name} | ${m.dosage} | ${m.timesPerDay}x/day`
    ).join('\n');

    const today = new Date().toISOString();
    const prompt = `You are Florence, an AI assistant for a parent of a child with disabilities. Today's date/time is ${today}. The parent just texted: "${message}"

This message may contain MULTIPLE separate facts. Extract each as a separate item.

Recent log entries, with ids:
${recentLogsText || 'none yet'}

Active medications, with ids:
${activeMedsText || 'none yet'}

IMPORTANT SAFETY RULE: If the parent says anything about STOPPING, CHANGING, or REPLACING a medication (e.g. "stop giving him X", "I want to try something else instead of X"), do NOT treat it as a direct action. Instead set category to "NEEDS_CONFIRMATION" and identify which medication they mean. Never silently deactivate or change a medication based on an emotional/casual statement alone — medication decisions must be confirmed and should involve the child's doctor.

IMPORTANT NEW_LOG RULE: Only use NEW_LOG when the message describes something that actually happened TO Sam or something Sam did (a seizure, how he slept, what he ate, his mood). A parent mentioning their own errands, unrelated chat, or a word like "medication"/"pharmacy" in passing (e.g. "I stopped by the pharmacy for his medication") is NOT a log of anything — use NONE instead, since no actual fact about Sam's condition or care was reported.

IMPORTANT MOOD RULE: "mood" logs are specifically about SAM's mood/demeanor (e.g. "he was cranky all day", "he seemed happy at therapy"), never the PARENT's own emotional state. If the parent is venting about their own exhaustion, stress, or feelings ("today was awful, I can't do this anymore") with no mention of how Sam himself was doing, that is NOT a log — use NONE, and let replyToUser respond with empathy instead. Never write the parent's own emotional state into Sam's medical record.

For vague times, estimate reasonably but note the imprecision in "notes".

Respond ONLY with JSON, no markdown, no backticks:
{
  "items": [
    {
      "category": "NEW_LOG" | "CORRECTION" | "NEW_MED" | "MED_CHANGE" | "NEEDS_CONFIRMATION" | "NONE",
      "targetId": "id from lists above if relevant, else null",
      "type": "seizure" | "sleep" | "food" | "mood" | "medication" | "other" | null,
      "durationMinutes": number or null,
      "date": "ISO date string",
      "notes": "brief summary",
      "medName": "medication name if relevant",
      "medDosage": "dosage if relevant",
      "medTimesPerDay": number or null
    }
  ],
  "replyToUser": "short, warm message. If NEEDS_CONFIRMATION, explicitly ask the parent to confirm yes/no before anything changes, and gently suggest discussing with the doctor."
}`;

    const result = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt
    });

    const text = result.text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(text);

    for (const item of parsed.items || []) {
      if (item.category === 'NEEDS_CONFIRMATION' && item.targetId) {
        pendingConfirmations['default'] = { medicationId: item.targetId, medName: item.medName };
      } else if (item.category === 'CORRECTION' && item.targetId) {
        const oldEntryCheck = await LogEntry.findById(item.targetId).lean();
        if (oldEntryCheck && !oldEntryCheck.supersededBy) {
          const newEntry = new LogEntry({
            rawText: message,
            type: item.type || oldEntryCheck.type,
            date: item.date ? new Date(item.date) : oldEntryCheck.date,
            durationMinutes: item.durationMinutes ?? oldEntryCheck.durationMinutes,
            notes: item.notes || oldEntryCheck.notes,
            correctedFrom: oldEntryCheck._id
          });
          await newEntry.save();

          // Atomically claim the old entry: only succeeds if it's still
          // unsuperseded. If a concurrent correction already claimed it,
          // this matches nothing, and we roll back the new entry we just
          // made so we don't leave an orphaned duplicate correction.
          const claimed = await LogEntry.findOneAndUpdate(
            { _id: oldEntryCheck._id, supersededBy: null },
            { supersededBy: newEntry._id }
          );
          if (!claimed) {
            await LogEntry.findByIdAndDelete(newEntry._id);
          }
        }
      } else if (item.category === 'NEW_LOG') {
        const entry = new LogEntry({
          rawText: message,
          type: item.type || 'other',
          date: item.date ? new Date(item.date) : new Date(),
          durationMinutes: item.durationMinutes,
          notes: item.notes || ''
        });
        await entry.save();
      } else if (item.category === 'NEW_MED') {
        const med = new Medication({
          name: item.medName || 'unknown',
          dosage: item.medDosage || 'unknown',
          timesPerDay: item.medTimesPerDay || 1
        });
        await med.save();
      } else if (item.category === 'MED_CHANGE' && item.targetId) {
        const oldMed = await Medication.findById(item.targetId);
        if (oldMed) {
          oldMed.active = false;
          await oldMed.save();
          const newMed = new Medication({
            name: item.medName || oldMed.name,
            dosage: item.medDosage || oldMed.dosage,
            timesPerDay: item.medTimesPerDay || oldMed.timesPerDay,
            changedFrom: oldMed._id
          });
          await newMed.save();
        }
      }
    }

    res.json({ success: true, reply: parsed.replyToUser, parsed });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ success: false, error: 'something went wrong processing that' });
  }
});

module.exports = router;