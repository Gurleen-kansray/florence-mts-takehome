import { useState, useRef, useEffect } from 'react';
import axios from 'axios';

interface Message {
  sender: 'dana' | 'florence';
  text: string;
}
interface HistoryLog {
  _id: string;
  type: string;
  notes: string;
  rawText: string;
  date: string;
  correctedFrom: string | null;
  supersededBy: string | null;
}
interface HistoryMed {
  _id: string;
  name: string;
  dosage: string;
  timesPerDay: number;
  active: boolean;
  changedFrom: string | null;
}

function App() {
  const [messages, setMessages] = useState<Message[]>([
    { sender: 'florence', text: "Hi, I'm Florence. Tell me how today went, or ask me anything." }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [historyLogs, setHistoryLogs] = useState<HistoryLog[]>([]);
  const [historyMeds, setHistoryMeds] = useState<HistoryMed[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    axios.get('http://localhost:5000/api/checkin').then(res => {
      if (!cancelled && res.data.shouldPrompt) {
        setMessages(prev => [...prev, { sender: 'florence', text: res.data.message }]);
      }
    }).catch(() => {});

    axios.get('http://localhost:5000/api/alerts').then(res => {
      if (cancelled) return;
      const alerts = res.data.alerts || [];
      alerts.forEach((a: any) => {
        setMessages(prev => [...prev, { sender: 'florence', text: `⚠️ ${a.message}` }]);
      });
    }).catch(() => {});

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userText = input;
    setMessages(prev => [...prev, { sender: 'dana', text: userText }]);
    setInput('');
    setLoading(true);

    try {
      const res = await axios.post('http://localhost:5000/api/chat', { message: userText });
      setMessages(prev => [...prev, { sender: 'florence', text: res.data.reply || "Got it." }]);
    } catch (err) {
      setMessages(prev => [...prev, { sender: 'florence', text: "Sorry, something went wrong. Try again?" }]);
    } finally {
      setLoading(false);
    }
  };

  const fetchOnePager = async () => {
    setMessages(prev => [...prev, { sender: 'dana', text: 'Can you make me a one-pager for the doctor?' }]);
    setLoading(true);
    try {
      const res = await axios.get('http://localhost:5000/api/onepager');
      setMessages(prev => [...prev, { sender: 'florence', text: res.data.onepager }]);
    } catch (err) {
      setMessages(prev => [...prev, { sender: 'florence', text: "Couldn't generate the one-pager right now." }]);
    } finally {
      setLoading(false);
    }
  };

  const checkReminders = async () => {
    setLoading(true);
    try {
      const res = await axios.get('http://localhost:5000/api/reminders/due');
      const fired = res.data.fired || [];
      if (fired.length === 0) {
        setMessages(prev => [...prev, { sender: 'florence', text: "No reminders due right now." }]);
      } else {
        fired.forEach((r: any) => {
          setMessages(prev => [...prev, { sender: 'florence', text: `⏰ Time for ${r.medName}'s dose.` }]);
        });
      }
    } catch (err) {
      setMessages(prev => [...prev, { sender: 'florence', text: "Couldn't check reminders right now." }]);
    } finally {
      setLoading(false);
    }
  };

    const speak = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel(); // stop any currently playing speech first
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  };

  const fetchHistory = async () => {
    try {
      const res = await axios.get('http://localhost:5000/api/history');
      setHistoryLogs(res.data.logs || []);
      setHistoryMeds(res.data.meds || []);
      setShowHistory(true);
    } catch (err) {
      setMessages(prev => [...prev, { sender: 'florence', text: "Couldn't load history right now." }]);
    }
  };

  return (
    <div style={{ maxWidth: 480, margin: '0 auto', height: '100vh', display: 'flex', flexDirection: 'column', background: '#000', color: '#fff', fontFamily: 'sans-serif' }}>
      <header style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #222', flexWrap: 'wrap', gap: 8 }}>
        <h1 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>Florence</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={checkReminders}
            aria-label="Check for due medication reminders"
            style={{ background: 'none', border: '1px solid #444', color: '#fff', borderRadius: 12, padding: '8px 12px', fontSize: 13, cursor: 'pointer', minHeight: 44 }}
          >
            Reminders
          </button>
          <button
            onClick={fetchOnePager}
            aria-label="Generate one-pager summary for the doctor"
            style={{ background: 'none', border: '1px solid #444', color: '#fff', borderRadius: 12, padding: '8px 12px', fontSize: 13, cursor: 'pointer', minHeight: 44 }}
          >
            One-pager
          </button>
          <button
            onClick={fetchHistory}
            aria-label="View log and medication history"
            style={{ background: 'none', border: '1px solid #444', color: '#fff', borderRadius: 12, padding: '8px 12px', fontSize: 13, cursor: 'pointer', minHeight: 44 }}
          >
            History
          </button>
          <button
            onClick={() => setLargeText(prev => !prev)}
            aria-label={largeText ? 'Switch to normal text size' : 'Switch to large text size'}
            aria-pressed={largeText}
            style={{ background: largeText ? '#007aff' : 'none', border: '1px solid #444', color: '#fff', borderRadius: 12, padding: '8px 12px', fontSize: 13, cursor: 'pointer', minHeight: 44 }}
          >
            A+
          </button>
        </div>
      </header>

      {showHistory && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', zIndex: 10, overflowY: 'auto', padding: 20 }}>
          <div style={{ maxWidth: 480, margin: '0 auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ fontSize: 18, margin: 0 }}>History</h2>
              <button
                onClick={() => setShowHistory(false)}
                aria-label="Close history"
                style={{ background: 'none', border: '1px solid #444', color: '#fff', borderRadius: 12, padding: '8px 12px', cursor: 'pointer', minHeight: 44 }}
              >
                Close
              </button>
            </div>

            <h3 style={{ fontSize: 14, color: '#888', marginBottom: 8 }}>Medications</h3>
            {historyMeds.length === 0 && <p style={{ color: '#666', fontSize: 14 }}>None yet.</p>}
            {historyMeds.map(m => (
              <div key={m._id} style={{ background: '#1c1c1e', borderRadius: 10, padding: 12, marginBottom: 8, fontSize: 14 }}>
                <strong>{m.name}</strong> — {m.dosage}, {m.timesPerDay}x/day
                {' '}{m.active ? <span style={{ color: '#4caf50' }}>(active)</span> : <span style={{ color: '#888' }}>(replaced)</span>}
                {m.changedFrom && <div style={{ color: '#888', fontSize: 12, marginTop: 4 }}>Changed from a previous dose</div>}
              </div>
            ))}

            <h3 style={{ fontSize: 14, color: '#888', margin: '16px 0 8px' }}>Daily Logs</h3>
            {historyLogs.length === 0 && <p style={{ color: '#666', fontSize: 14 }}>None yet.</p>}
            {historyLogs.map(l => (
              <div key={l._id} style={{ background: '#1c1c1e', borderRadius: 10, padding: 12, marginBottom: 8, fontSize: 14, opacity: l.supersededBy ? 0.5 : 1 }}>
                <div style={{ fontSize: 12, color: '#888' }}>{new Date(l.date).toDateString()} · {l.type}</div>
                <div>{l.notes || l.rawText}</div>
                {l.supersededBy && <div style={{ color: '#ff9800', fontSize: 12, marginTop: 4 }}>⚠ corrected — see newer entry</div>}
                {l.correctedFrom && <div style={{ color: '#4caf50', fontSize: 12, marginTop: 4 }}>✓ this is a correction of an earlier entry</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      <main
        role="log"
        aria-live="polite"
        aria-label="Conversation with Florence"
        style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        {messages.map((m, i) => (
          <div
            key={i}
            role="article"
            aria-label={m.sender === 'dana' ? `You said: ${m.text}` : `Florence said: ${m.text}`}
            style={{
              alignSelf: m.sender === 'dana' ? 'flex-end' : 'flex-start',
              background: m.sender === 'dana' ? '#007aff' : '#262626',
              color: '#fff',
              padding: '10px 14px',
              borderRadius: 18,
              maxWidth: '85%',
              fontSize: largeText ? 22 : 16,
              lineHeight: 1.4,
              whiteSpace: 'pre-wrap',
              display: 'flex',
              flexDirection: 'column',
              gap: 6
            }}
          >
            <span>{m.text}</span>
            {m.sender === 'florence' && (
              <button
                onClick={() => speak(m.text)}
                aria-label="Read this message aloud"
                style={{ alignSelf: 'flex-start', background: 'none', border: '1px solid #555', color: '#ccc', borderRadius: 10, padding: '4px 8px', fontSize: 12, cursor: 'pointer', minHeight: 32 }}
              >
                🔊 Read aloud
              </button>
            )}
          </div>
        ))}
        {loading && <div role="status" aria-live="polite" style={{ color: '#888', fontSize: 13 }}>Florence is typing...</div>}
        <div ref={bottomRef} />
      </main>

      <form
        onSubmit={e => { e.preventDefault(); sendMessage(); }}
        style={{ display: 'flex', padding: 12, gap: 8, borderTop: '1px solid #222' }}
      >
        <label htmlFor="message-input" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
          Type a message to Florence
        </label>
        <input
          id="message-input"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Message"
          style={{ flex: 1, padding: '12px 14px', borderRadius: 20, border: 'none', background: '#1c1c1e', color: '#fff', fontSize: largeText ? 20 : 16, minHeight: 44 }}
        />
        <button
          type="submit"
          aria-label="Send message"
          style={{ background: '#007aff', border: 'none', borderRadius: 20, padding: '0 18px', color: '#fff', cursor: 'pointer', minHeight: 44, minWidth: 44, fontSize: 16 }}
        >
          Send
        </button>
      </form>
    </div>
  );
}

export default App;