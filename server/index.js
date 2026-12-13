const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

const chatRoutes = require('./routes/chat');
app.use('/api/chat', chatRoutes);

const onepagerRoutes = require('./routes/onepager');
app.use('/api/onepager', onepagerRoutes);

const reminderRoutes = require('./routes/reminders');
app.use('/api/reminders', reminderRoutes);

const checkinRoutes = require('./routes/checkin');
app.use('/api/checkin', checkinRoutes);

const historyRoutes = require('./routes/history');
app.use('/api/history', historyRoutes);

const alertsRoutes = require('./routes/alerts');
app.use('/api/alerts', alertsRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));