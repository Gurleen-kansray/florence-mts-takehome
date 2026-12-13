const express = require('express');
const router = express.Router();
const LogEntry = require('../models/LogEntry');

router.get('/', async (req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const todayCount = await LogEntry.countDocuments({
      createdAt: { $gte: startOfToday },
      supersededBy: null
    });

    if (todayCount === 0) {
      return res.json({ success: true, shouldPrompt: true, message: "Hi, how's today been going with Sam? You can just tell me in your own words." });
    }
    res.json({ success: true, shouldPrompt: false });
  } catch (err) {
    res.status(500).json({ success: false, error: 'checkin failed' });
  }
});

module.exports = router;