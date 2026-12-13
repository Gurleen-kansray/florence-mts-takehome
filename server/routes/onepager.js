const express = require('express');
const router = express.Router();
const { GoogleGenAI } = require('@google/genai');
const LogEntry = require('../models/LogEntry');
const Medication = require('../models/Medication');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

router.get('/', async (req, res) => {
  try {
    const entries = await LogEntry.find({ supersededBy: null }).sort({ date: 1 }).lean();
    const meds = await Medication.find({ active: true }).lean();

    if (entries.length === 0 && meds.length === 0) {
      return res.json({ success: true, onepager: 'No logs recorded yet.' });
    }

    const logText = entries.map(e =>
      `${new Date(e.date).toDateString()} - ${e.type}${e.durationMinutes ? ` (${e.durationMinutes} min)` : ''}: ${e.notes || e.rawText}${e.correctedFrom ? ' (corrected entry)' : ''}`
    ).join('\n') || 'none';

    const medText = meds.map(m =>
      `${m.name}, ${m.dosage}, ${m.timesPerDay}x/day (since ${new Date(m.startedAt).toDateString()})`
    ).join('\n') || 'none';

    const today = new Date().toISOString();
    const prompt = `You are generating a one-page summary for a parent to bring to their child's doctor visit. Today's date is ${today}. Use ONLY the data below — never invent or infer anything not stated. If there isn't enough data for a section, say so plainly.

Daily Logs (already corrected, use as current truth):
${logText}

Active Medications:
${medText}

Write a concise one-pager with sections: Summary, Seizure Activity, Sleep & Mood, Medication Notes, Questions to Ask the Doctor. In Medication Notes, list active medications and note any correlation between medication timing and seizure frequency ONLY if the data actually supports it — otherwise say there isn't enough data to draw a connection. Plain text, no markdown symbols.`;

    const result = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt
    });

    res.json({ success: true, onepager: result.text });
  } catch (err) {
    console.error('Onepager error:', err);
    res.status(500).json({ success: false, error: 'something went wrong generating the one-pager' });
  }
});

module.exports = router;