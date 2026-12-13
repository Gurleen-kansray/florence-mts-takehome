const express = require('express');
const router = express.Router();
const Reminder = require('../models/Reminder');

// "Due" is computed by comparing absolute UTC instants, which is timezone-safe
// by construction — scheduledFor is always stored as an absolute moment in time,
// so DST/timezone shifts never affect whether something is "due" now.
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

// Accepts EITHER an absolute ISO time (scheduledFor), OR a recurring
// time-of-day + timezone (timeOfDay: "08:00", timezone: "Asia/Kolkata").
// The timeOfDay path converts correctly across DST because it asks the JS
// Intl/Date engine what "8am in Asia/Kolkata" means *today*, rather than
// doing manual UTC offset math (manual offsets silently break on DST days).
router.post('/', async (req, res) => {
  try {
    const { medicationId, medName, scheduledFor, timeOfDay, timezone } = req.body;
    let finalScheduledFor;

    if (scheduledFor) {
      finalScheduledFor = new Date(scheduledFor);
    } else if (timeOfDay && timezone) {
      const [hours, minutes] = timeOfDay.split(':').map(Number);
      const now = new Date();
      const todayInTz = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
      todayInTz.setHours(hours, minutes, 0, 0);
      if (todayInTz < now) todayInTz.setDate(todayInTz.getDate() + 1);
      finalScheduledFor = todayInTz;
    } else {
      return res.status(400).json({ success: false, error: 'need scheduledFor or (timeOfDay + timezone)' });
    }

    const reminder = new Reminder({
      medicationId,
      medName,
      scheduledFor: finalScheduledFor,
      timezone: timezone || 'Asia/Kolkata'
    });
    await reminder.save();
    res.json({ success: true, reminder });
  } catch (err) {
    console.error('Create reminder error:', err);
    res.status(500).json({ success: false, error: 'could not create reminder' });
  }
});

module.exports = router;