const express = require('express');
const router = express.Router();
const LogEntry = require('../models/LogEntry');
const Medication = require('../models/Medication');

// Looks for patterns in the CURRENT, non-superseded data that a parent would
// want flagged proactively — never a diagnosis, just an observable fact plus
// a suggestion to involve the doctor. Each check is a simple, explainable
// computation (a count over a time window), never an LLM guess, so every
// alert can be traced back to real numbers.
async function computeAlerts() {
  const alerts = [];
  const entries = await LogEntry.find({ supersededBy: null }).lean();
  const meds = await Medication.find().lean();

  // Alert 1: seizure cluster — 3+ seizures in the last 48 hours
  const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const recentSeizures = entries.filter(e => e.type === 'seizure' && new Date(e.date) >= twoDaysAgo);
  if (recentSeizures.length >= 3) {
    alerts.push({
      type: 'seizure_cluster',
      message: `${recentSeizures.length} seizures logged in the last 48 hours — more frequent than a single isolated event. You may want to call Sam's doctor sooner than a scheduled visit, rather than waiting.`
    });
  }

  // Alert 2: seizure spike right after a medication change (within 3 days)
  const recentMedChange = meds
    .filter(m => m.changedFrom)
    .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];
  if (recentMedChange) {
    const changeDate = new Date(recentMedChange.startedAt);
    const threeDaysAfter = new Date(changeDate.getTime() + 3 * 24 * 60 * 60 * 1000);
    const seizuresAfterChange = entries.filter(e =>
      e.type === 'seizure' && new Date(e.date) >= changeDate && new Date(e.date) <= threeDaysAfter
    );
    if (seizuresAfterChange.length >= 2) {
      alerts.push({
        type: 'post_medication_change_spike',
        message: `${seizuresAfterChange.length} seizures logged in the 3 days right after the ${recentMedChange.name} dose change on ${changeDate.toDateString()}. This is an observation only, not a diagnosis — worth mentioning to the doctor.`
      });
    }
  }

  // Alert 3: no logs at all in the last 3 days (silence can also be a signal worth surfacing)
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const recentAny = entries.filter(e => new Date(e.createdAt) >= threeDaysAgo);
  if (entries.length > 0 && recentAny.length === 0) {
    alerts.push({
      type: 'logging_gap',
      message: "No logs in the last 3 days. If things have been fine, that's great — just checking in, since gaps also make it harder to track patterns for the doctor."
    });
  }

  return alerts;
}

router.get('/', async (req, res) => {
  try {
    const alerts = await computeAlerts();
    res.json({ success: true, alerts });
  } catch (err) {
    console.error('Alerts error:', err);
    res.status(500).json({ success: false, error: 'alerts check failed' });
  }
});

module.exports = router;