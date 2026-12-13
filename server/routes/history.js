const express = require('express');
const router = express.Router();
const LogEntry = require('../models/LogEntry');
const Medication = require('../models/Medication');

router.get('/', async (req, res) => {
  try {
    const logs = await LogEntry.find().sort({ createdAt: -1 }).lean();
    const meds = await Medication.find().sort({ startedAt: -1 }).lean();
    res.json({ success: true, logs, meds });
  } catch (err) {
    res.status(500).json({ success: false, error: 'history fetch failed' });
  }
});

module.exports = router;