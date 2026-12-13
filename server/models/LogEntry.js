const mongoose = require('mongoose');

const logEntrySchema = new mongoose.Schema({
  childName: { type: String, default: 'Sam' },
  rawText: { type: String, required: true },
  type: { type: String, enum: ['seizure', 'sleep', 'food', 'mood', 'medication', 'other'], default: 'other' },
  date: { type: Date, required: true },
  durationMinutes: { type: Number, default: null },
  notes: { type: String, default: '' },
  source: { type: String, default: 'text' },
  correctedFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'LogEntry', default: null },
  supersededBy: { type: mongoose.Schema.Types.ObjectId, ref: 'LogEntry', default: null },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('LogEntry', logEntrySchema);