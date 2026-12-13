const mongoose = require('mongoose');

const medicationSchema = new mongoose.Schema({
  childName: { type: String, default: 'Sam' },
  name: { type: String, required: true },
  dosage: { type: String, required: true },
  timesPerDay: { type: Number, default: 1 },
  times: [{ type: String }],
  active: { type: Boolean, default: true },
  changedFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'Medication', default: null },
  startedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Medication', medicationSchema);