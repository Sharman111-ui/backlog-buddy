import express from 'express';
import cors from 'cors';
import http from 'http';
import { Server } from 'socket.io';
import { initDb, getDb } from './db.js';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 4000;
const rounds = [
  { label: 'Opening', seconds: 60 },
  { label: 'Rebuttal', seconds: 30 },
  { label: 'Final', seconds: 30 }
];
const debateRuntime = new Map();

const sanitizeUser = (row) => ({ id: row.id, username: row.username, wins: row.wins, losses: row.losses });

app.post('/api/auth/signup', async (req, res) => {
  const { username } = req.body;
  if (!username?.trim()) return res.status(400).json({ error: 'Username required' });
  try {
    const db = getDb();
    await db.run('INSERT INTO users (username) VALUES (?)', username.trim());
    const user = await db.get('SELECT * FROM users WHERE username = ?', username.trim());
    res.json({ user: sanitizeUser(user) });
  } catch {
    res.status(409).json({ error: 'Username already exists' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { username } = req.body;
  const user = await getDb().get('SELECT * FROM users WHERE username = ?', username?.trim());
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: sanitizeUser(user) });
});

app.get('/api/debates', async (_req, res) => {
  const debates = await getDb().all(`
    SELECT d.*, ua.username as speakerAName, ub.username as speakerBName
    FROM debates d
    LEFT JOIN users ua ON d.speakerA = ua.id
    LEFT JOIN users ub ON d.speakerB = ub.id
    WHERE d.status IN ('waiting', 'live')
    ORDER BY d.id DESC
  `);
  res.json({ debates });
});

app.post('/api/debates', async (req, res) => {
  const { topic, speakerA } = req.body;
  if (!topic?.trim() || !speakerA) return res.status(400).json({ error: 'topic and speakerA required' });
  const result = await getDb().run('INSERT INTO debates (topic, speakerA, status) VALUES (?, ?, ?)', topic.trim(), speakerA, 'waiting');
  const debate = await getDb().get('SELECT * FROM debates WHERE id = ?', result.lastID);
  res.json({ debate });
  io.emit('debates:updated');
});

app.get('/api/leaderboard', async (_req, res) => {
  const rows = await getDb().all(`
    SELECT id, username, wins, losses,
    (wins + losses) as totalDebates,
    CASE WHEN (wins + losses) = 0 THEN 0 ELSE ROUND((wins * 100.0) / (wins + losses), 1) END as winRate
    FROM users
    ORDER BY wins DESC, winRate DESC
    LIMIT 100
  `);
  res.json({ leaderboard: rows });
});

function getRuntime(debateId) {
  if (!debateRuntime.has(debateId)) {
    debateRuntime.set(debateId, { roundIndex: 0, timeLeft: rounds[0].seconds, interval: null, finished: false });
  }
  return debateRuntime.get(debateId);
}

async function finishDebate(debateId) {
  const db = getDb();
  const debate = await db.get('SELECT * FROM debates WHERE id = ?', debateId);
  if (!debate || debate.status === 'finished') return;

  const winner = debate.votesA === debate.votesB ? null : debate.votesA > debate.votesB ? 'A' : 'B';
  await db.run('UPDATE debates SET status = ? WHERE id = ?', 'finished', debateId);

  if (winner === 'A') {
    await db.run('UPDATE users SET wins = wins + 1 WHERE id = ?', debate.speakerA);
    await db.run('UPDATE users SET losses = losses + 1 WHERE id = ?', debate.speakerB);
  }
  if (winner === 'B') {
    await db.run('UPDATE users SET wins = wins + 1 WHERE id = ?', debate.speakerB);
    await db.run('UPDATE users SET losses = losses + 1 WHERE id = ?', debate.speakerA);
  }

  io.to(`debate:${debateId}`).emit('debate:finished', {
    winner,
    votesA: debate.votesA,
    votesB: debate.votesB,
    loser: winner === 'A' ? 'B' : winner === 'B' ? 'A' : null
  });
  io.emit('debates:updated');
}

function startTimer(debateId) {
  const runtime = getRuntime(debateId);
  if (runtime.interval || runtime.finished) return;

  runtime.interval = setInterval(async () => {
    runtime.timeLeft -= 1;
    io.to(`debate:${debateId}`).emit('debate:tick', {
      round: rounds[runtime.roundIndex].label,
      timeLeft: runtime.timeLeft
    });

    if (runtime.timeLeft <= 0) {
      runtime.roundIndex += 1;
      if (runtime.roundIndex >= rounds.length) {
        clearInterval(runtime.interval);
        runtime.interval = null;
        runtime.finished = true;
        await finishDebate(debateId);
        return;
      }
      runtime.timeLeft = rounds[runtime.roundIndex].seconds;
      io.to(`debate:${debateId}`).emit('debate:round', {
        round: rounds[runtime.roundIndex].label,
        timeLeft: runtime.timeLeft
      });
    }
  }, 1000);
}

io.on('connection', (socket) => {
  socket.on('debate:join', async ({ debateId, userId, asSpeaker }) => {
    const db = getDb();
    const debate = await db.get('SELECT * FROM debates WHERE id = ?', debateId);
    if (!debate) return;

    socket.join(`debate:${debateId}`);

    if (asSpeaker === 'B' && !debate.speakerB) {
      await db.run('UPDATE debates SET speakerB = ?, status = ? WHERE id = ?', userId, 'live', debateId);
      io.emit('debates:updated');
    }

    const updated = await db.get('SELECT * FROM debates WHERE id = ?', debateId);
    if (updated.status === 'live') startTimer(debateId);

    const runtime = getRuntime(debateId);
    socket.emit('debate:state', {
      debate: updated,
      round: rounds[runtime.roundIndex].label,
      timeLeft: runtime.timeLeft
    });
  });

  socket.on('debate:chat', ({ debateId, username, message }) => {
    io.to(`debate:${debateId}`).emit('debate:chat', { username, message, at: Date.now() });
  });

  socket.on('debate:vote', async ({ debateId, userId, choice }) => {
    const db = getDb();
    try {
      await db.run('INSERT INTO votes (user_id, debate_id) VALUES (?, ?)', userId, debateId);
    } catch {
      socket.emit('debate:error', { message: 'You already voted in this debate.' });
      return;
    }

    if (choice === 'A') await db.run('UPDATE debates SET votesA = votesA + 1 WHERE id = ?', debateId);
    if (choice === 'B') await db.run('UPDATE debates SET votesB = votesB + 1 WHERE id = ?', debateId);

    const debate = await db.get('SELECT votesA, votesB FROM debates WHERE id = ?', debateId);
    io.to(`debate:${debateId}`).emit('debate:votes', debate);
  });
});

initDb().then(() => {
  server.listen(PORT, () => console.log(`MicDrop server running on ${PORT}`));
});
