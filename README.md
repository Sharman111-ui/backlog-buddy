# MicDrop

MicDrop is a full-stack, real-time debate battle app where two speakers clash on a topic while unlimited audience members watch, chat, and vote live.

## Stack
- **Frontend:** React + TailwindCSS + Vite
- **Backend:** Node.js + Express
- **Realtime:** Socket.io
- **Database:** SQLite

## Features
- Username-only signup/login
- Landing page with live debate queue and esports-style dark neon UI
- Debate room with:
  - Speaker A vs Speaker B panels
  - Live round timer (Opening 60s, Rebuttal 30s, Final 30s)
  - Audience chat reactions
  - One-vote-per-user live voting
  - Winner reveal + losing speaker mic-drop animation
- Leaderboard by wins, total debates, and win rate

## Project Structure

```
micdrop/
├── client/   # React frontend
├── server/   # Express + Socket.io + SQLite backend
└── README.md
```

## Setup

```bash
npm install
```

## Run (dev)

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API + sockets: `http://localhost:4000`

## Production Build

```bash
npm run build
npm start
```

## API Summary
- `POST /api/auth/signup` `{ username }`
- `POST /api/auth/login` `{ username }`
- `GET /api/debates`
- `POST /api/debates` `{ topic, speakerA }`
- `GET /api/leaderboard`

## Notes
- SQLite DB file is created at `server/micdrop.db` on first run.
- Voting is enforced by unique `(user_id, debate_id)` in the `votes` table.
