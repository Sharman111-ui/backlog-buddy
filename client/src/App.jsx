import { useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';

const API = 'http://localhost:4000/api';
const socket = io('http://localhost:4000');

async function req(path, options) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function Auth({ onReady }) {
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');

  const submit = async (type) => {
    setError('');
    try {
      const data = await req(`/auth/${type}`, { method: 'POST', body: JSON.stringify({ username }) });
      onReady(data.user);
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
      <div className="glow-card p-8 w-full max-w-md">
        <h1 className="text-4xl font-black text-cyber mb-2">MicDrop</h1>
        <p className="text-slate-300 mb-6">Enter the arena. Debate. Dominate.</p>
        <input className="w-full mb-4 bg-slate-800 p-3 rounded border border-slate-700" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <div className="flex gap-3">
          <button onClick={() => submit('signup')} className="flex-1 bg-magenta font-bold p-3 rounded">Sign Up</button>
          <button onClick={() => submit('login')} className="flex-1 bg-cyber text-slate-900 font-bold p-3 rounded">Login</button>
        </div>
        {error && <p className="text-red-400 mt-4">{error}</p>}
      </div>
    </div>
  );
}

function Landing({ user, onStart, onJoin, debates, leaderboard }) {
  return (
    <div className="min-h-screen bg-slate-950 p-6 md:p-10">
      <h1 className="text-5xl font-black text-cyber">MicDrop</h1>
      <p className="text-slate-300 mt-2">Welcome, {user.username}. Campus debate battles are LIVE.</p>

      <div className="grid md:grid-cols-3 gap-6 mt-8">
        <div className="glow-card p-6 md:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold">Ongoing Debates</h2>
            <div className="flex gap-2">
              <button onClick={onStart} className="bg-neon text-slate-900 font-bold px-4 py-2 rounded">Start Debate</button>
              <button onClick={onJoin} className="bg-cyber text-slate-900 font-bold px-4 py-2 rounded">Join Debate</button>
            </div>
          </div>
          <div className="mt-4 space-y-3 max-h-80 overflow-auto">
            {debates.length === 0 && <p className="text-slate-400">No debates in queue.</p>}
            {debates.map((d) => (
              <div key={d.id} className="p-4 rounded-lg bg-slate-800 border border-slate-700">
                <p className="font-semibold">#{d.id} {d.topic}</p>
                <p className="text-slate-300 text-sm">A: {d.speakerAName || 'TBD'} vs B: {d.speakerBName || 'Open slot'} · <span className="uppercase">{d.status}</span></p>
              </div>
            ))}
          </div>
        </div>

        <div className="glow-card p-6">
          <h2 className="text-2xl font-bold mb-4">Leaderboard</h2>
          <div className="space-y-3 max-h-80 overflow-auto">
            {leaderboard.map((row, i) => (
              <div key={row.id} className="bg-slate-800 rounded p-3 border border-slate-700">
                <p className="font-bold text-neon">#{i + 1} {row.username}</p>
                <p className="text-xs text-slate-300">Wins: {row.wins} · Total: {row.totalDebates} · Win Rate: {row.winRate}%</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function DebateRoom({ user, debateId, role, onExit }) {
  const [topic, setTopic] = useState('');
  const [votes, setVotes] = useState({ votesA: 0, votesB: 0 });
  const [round, setRound] = useState('Opening');
  const [timeLeft, setTimeLeft] = useState(60);
  const [message, setMessage] = useState('');
  const [chat, setChat] = useState([]);
  const [winner, setWinner] = useState(null);
  const [loser, setLoser] = useState(null);

  useEffect(() => {
    socket.emit('debate:join', { debateId, userId: user.id, asSpeaker: role });

    const onState = ({ debate, round, timeLeft }) => {
      setTopic(debate.topic);
      setVotes({ votesA: debate.votesA, votesB: debate.votesB });
      setRound(round);
      setTimeLeft(timeLeft);
    };

    socket.on('debate:state', onState);
    socket.on('debate:votes', setVotes);
    socket.on('debate:tick', ({ round, timeLeft }) => { setRound(round); setTimeLeft(timeLeft); });
    socket.on('debate:round', ({ round, timeLeft }) => { setRound(round); setTimeLeft(timeLeft); });
    socket.on('debate:chat', (payload) => setChat((c) => [...c.slice(-49), payload]));
    socket.on('debate:finished', ({ winner, loser, votesA, votesB }) => {
      setWinner(winner);
      setLoser(loser);
      setVotes({ votesA, votesB });
    });

    return () => {
      socket.off('debate:state', onState);
      socket.off('debate:votes');
      socket.off('debate:tick');
      socket.off('debate:round');
      socket.off('debate:chat');
      socket.off('debate:finished');
    };
  }, [debateId, role, user.id]);

  const canVote = role !== 'A' && role !== 'B' && !winner;
  const title = useMemo(() => winner ? `Winner: Speaker ${winner}` : `${round} · ${timeLeft}s`, [winner, round, timeLeft]);

  return (
    <div className="min-h-screen bg-slate-950 p-6">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-3xl font-black text-cyber">{topic || `Debate #${debateId}`}</h2>
        <button onClick={onExit} className="bg-slate-700 px-4 py-2 rounded">Leave</button>
      </div>

      <p className="font-bold text-neon mb-6">{title}</p>

      <div className="grid md:grid-cols-4 gap-4">
        <div className={`glow-card p-4 md:col-span-1 ${loser === 'A' ? 'micdrop' : ''}`}>
          <h3 className="font-black text-xl mb-2">Speaker A</h3>
          <p className="text-slate-300">Vote Count: {votes.votesA}</p>
          <button disabled={!canVote} onClick={() => socket.emit('debate:vote', { debateId, userId: user.id, choice: 'A' })} className="mt-3 w-full bg-magenta p-2 rounded font-bold disabled:opacity-40">Vote Speaker A</button>
        </div>

        <div className={`glow-card p-4 md:col-span-1 ${loser === 'B' ? 'micdrop' : ''}`}>
          <h3 className="font-black text-xl mb-2">Speaker B</h3>
          <p className="text-slate-300">Vote Count: {votes.votesB}</p>
          <button disabled={!canVote} onClick={() => socket.emit('debate:vote', { debateId, userId: user.id, choice: 'B' })} className="mt-3 w-full bg-cyber text-slate-900 p-2 rounded font-bold disabled:opacity-40">Vote Speaker B</button>
        </div>

        <div className="glow-card p-4 md:col-span-2">
          <h3 className="font-black text-xl mb-3">Audience Chat</h3>
          <div className="h-64 overflow-auto bg-slate-800 rounded p-3 space-y-2">
            {chat.map((c, i) => <p key={i}><span className="text-neon">{c.username}:</span> {c.message}</p>)}
          </div>
          <div className="flex mt-3 gap-2">
            <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="React to the battle..." className="flex-1 bg-slate-800 rounded p-2 border border-slate-700" />
            <button onClick={() => { if (message.trim()) { socket.emit('debate:chat', { debateId, username: user.username, message }); setMessage(''); }}} className="bg-neon text-slate-900 px-4 rounded font-bold">Send</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [debates, setDebates] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [currentDebate, setCurrentDebate] = useState(null);

  const load = async () => {
    const [d, l] = await Promise.all([req('/debates'), req('/leaderboard')]);
    setDebates(d.debates);
    setLeaderboard(l.leaderboard);
  };

  useEffect(() => {
    if (!user) return;
    load();
    socket.on('debates:updated', load);
    return () => socket.off('debates:updated', load);
  }, [user]);

  if (!user) return <Auth onReady={setUser} />;

  if (currentDebate) {
    return <DebateRoom user={user} debateId={currentDebate.id} role={currentDebate.role} onExit={() => { setCurrentDebate(null); load(); }} />;
  }

  return (
    <Landing
      user={user}
      debates={debates}
      leaderboard={leaderboard}
      onStart={async () => {
        const topic = prompt('Debate topic?');
        if (!topic) return;
        const { debate } = await req('/debates', { method: 'POST', body: JSON.stringify({ topic, speakerA: user.id }) });
        setCurrentDebate({ id: debate.id, role: 'A' });
      }}
      onJoin={() => {
        const id = Number(prompt('Enter Debate ID to join (as speaker B if open, else audience):'));
        if (!id) return;
        const d = debates.find((x) => x.id === id);
        const role = d && !d.speakerB ? 'B' : 'audience';
        setCurrentDebate({ id, role });
      }}
    />
  );
}
