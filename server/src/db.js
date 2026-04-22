import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

let db;

export async function initDb() {
  db = await open({ filename: './server/micdrop.db', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS debates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic TEXT NOT NULL,
      speakerA INTEGER,
      speakerB INTEGER,
      votesA INTEGER DEFAULT 0,
      votesB INTEGER DEFAULT 0,
      status TEXT DEFAULT 'waiting',
      FOREIGN KEY (speakerA) REFERENCES users(id),
      FOREIGN KEY (speakerB) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS votes (
      user_id INTEGER NOT NULL,
      debate_id INTEGER NOT NULL,
      PRIMARY KEY (user_id, debate_id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (debate_id) REFERENCES debates(id)
    );
  `);

  return db;
}

export function getDb() {
  if (!db) throw new Error('Database not initialized');
  return db;
}
