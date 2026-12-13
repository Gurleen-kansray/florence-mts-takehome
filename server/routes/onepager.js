const express = require('express');
const router = express.Router();
const { GoogleGenAI } = require('@google/genai');
const LogEntry = require('../models/LogEntry');
const Medication = require('../models/Medication');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Computes actual seizure counts in the 2-week windows before and after the
// most recent medication change — a real number, not an LLM guess. Returns
// null if there isn't a medication change yet, or not enough log history to
// compare (so we never let the LLM invent a comparison that doesn't exist).
function computeSeizureCorrelation(entries, meds) {
  const changedMeds = meds.filter(m => m.changedFrom);
  if (changedMeds.length === 0) return null;

  const mostRecentChange = changedMeds.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];
  const changeDate = new Date(mostRecentChange.startedAt);

  const twoWeeksMs = 14 * 24 * 60 * 60 * 1000;
  const before = entries.filter(e => {
    const d = new Date(e.date);
    return e.type === 'seizure' && d < changeDate && d >= new Date(changeDate - twoWeeksMs);
  }).length;
  const after = entries.filter(e => {
    const d = new Date(e.date);
    return e.type === 'seizure' && d >= changeDate && d <= new Date(changeDate.getTime() + twoWeeksMs);
  }).length;

  const hasEnoughHistory = entries.some(e => new Date(e.date) < new Date(changeDate - twoWeeksMs));
  if (!hasEnoughHistory) return null;

  return {
    medName: mostRecentChange.name,
    changeDate: changeDate.toDateString(),
    seizuresBefore: before,
    seizuresAfter: after
  };
}

router.get('/', async (req, res) => {
  try {
    const entries = await LogEntry.find({ supersededBy: null }).sort({ date: 1 }).lean();
    const meds = await Medication.find().sort({ startedAt: 1 }).lean();
    const activeMeds = meds.filter(m => m.active);

    if (entries.length === 0 && activeMeds.length === 0) {
      return res.json({ success: true, onepager: 'No logs recorded yet.' });
    }

    const logText = entries.map(e =>
      `${new Date(e.date).toDateString()} - ${e.type}${e.durationMinutes ? ` (${e.durationMinutes} min)` : ''}: ${e.notes || e.rawText}${e.correctedFrom ? ' (corrected entry)' : ''}`
    ).join('\n') || 'none';

    const medText = activeMeds.map(m =>
      `${m.name}, ${m.dosage}, ${m.timesPerDay}x/day (since ${new Date(m.startedAt).toDateString()})`
    ).join('\n') || 'none';

    const correlation = computeSeizureCorrelation(entries, meds);
    const correlationText = correlation
      ? `There were ${correlation.seizuresBefore} seizure(s) logged in the 2 weeks before the ${correlation.medName} dose change on ${correlation.changeDate}, and ${correlation.seizuresAfter} in the 2 weeks after.`
      : 'Not enough log history before/after a medication change to compute a before/after seizure comparison — say so plainly, do not estimate one.';

    const today = new Date().toISOString();
    const prompt = `You are generating a one-page summary for a parent to bring to their child's doctor visit. Today's date is ${today}. Use ONLY the data below — never invent or infer anything not explicitly given to you. If there isn't enough data for a section, say so plainly.

Daily Logs (already corrected, use as current truth):
${logText}

Active Medications:
${medText}

Medication-change / seizure-frequency comparison:
${correlationText}

Write a concise one-pager with sections: Summary, Seizure Activity, Sleep & Mood, Medication Notes, Questions to Ask the Doctor. Put the medication-change/seizure comparison in Medication Notes, using the exact numbers given — never recompute or guess your own numbers. State it as a factual observation only, never as cause-and-effect, and add that only a doctor can interpret what it means. Plain text, no markdown symbols.`;

    const result = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt
    });

    res.json({ success: true, onepager: result.text, correlation });
  } catch (err) {
    console.error('Onepager error:', err);
    res.status(500).json({ success: false, error: 'something went wrong generating the one-pager' });
  }
});

module.exports = router;