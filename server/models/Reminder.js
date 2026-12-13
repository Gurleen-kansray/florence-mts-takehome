const mongoose = require('mongoose');

const reminderSchema = new mongoose.Schema({
  medicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medication' },
  medName: { type: String, required: true },
  scheduledFor: { type: Date, required: true },
  timezone: { type: String, default: 'Asia/Kolkata' },
  fired: { type: Boolean, default: false },
  firedAt: { type: Date, default: null }
});

module.exports = mongoose.model('Reminder', reminderSchema);