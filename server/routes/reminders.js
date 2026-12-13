const express = require('express');
const router = express.Router();
const Reminder = require('../models/Reminder');

// Check for due reminders that haven't fired yet. Call this periodically (e.g. every minute).
// Using findOneAndUpdate with fired:false as a filter makes this atomic — prevents double-firing
// even if called twice at once (e.g. after a restart + a cron tick overlapping).
router.get('/due', async (req, res) => {
  try {
    const now = new Date();
    const dueReminders = [];

    const pending = await Reminder.find({ fired: false, scheduledFor: { $lte: now } });

    for (const reminder of pending) {
      const updated = await Reminder.findOneAndUpdate(
        { _id: reminder._id, fired: false },
        { fired: true, firedAt: new Date() },
        { new: true }
      );
      if (updated) dueReminders.push(updated);
    }

    res.json({ success: true, fired: dueReminders });
  } catch (err) {
    console.error('Reminder check error:', err);
    res.status(500).json({ success: false, error: 'reminder check failed' });
  }
});

// Create a reminder for a medication dose
router.post('/', async (req, res) => {
  try {
    const { medicationId, medName, scheduledFor, timezone } = req.body;
    const reminder = new Reminder({ medicationId, medName, scheduledFor: new Date(scheduledFor), timezone });
    await reminder.save();
    res.json({ success: true, reminder });
  } catch (err) {
    res.status(500).json({ success: false, error: 'could not create reminder' });
  }
});

module.exports = router;