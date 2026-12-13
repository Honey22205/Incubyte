const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

function createDatabase(databasePath) {
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }

  const database = new Database(databasePath);
  database.pragma('foreign_keys = ON');
  database.pragma('journal_mode = WAL');
  database.pragma('busy_timeout = 5000');
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      event_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ticket_price REAL NOT NULL CHECK (ticket_price >= 0),
      seats_available INTEGER NOT NULL CHECK (seats_available >= 0),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      event_id TEXT NOT NULL REFERENCES events(id),
      tickets INTEGER NOT NULL CHECK (tickets > 0),
      total_price REAL NOT NULL CHECK (total_price >= 0),
      booked_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled'))
    );

    CREATE INDEX IF NOT EXISTS events_starts_at_idx ON events(starts_at);
    CREATE INDEX IF NOT EXISTS events_category_idx ON events(category);
    CREATE INDEX IF NOT EXISTS bookings_user_booked_at_idx ON bookings(user_id, booked_at DESC);
  `);

  return database;
}

function seedAdmin(database, { email, password, name = 'Event Administrator' } = {}) {
  if (!email || !password) return;

  const normalizedEmail = email.trim().toLowerCase();
  const user = database.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  const now = new Date().toISOString();

  if (user) {
    database.prepare('UPDATE users SET role = ?, password_hash = ? WHERE id = ?')
      .run('admin', bcrypt.hashSync(password, 12), user.id);
    return;
  }

  database.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, 'admin', ?)
  `).run(require('node:crypto').randomUUID(), name.trim(), normalizedEmail, bcrypt.hashSync(password, 12), now);
}

function seedSampleEvents(database) {
  if (database.prepare('SELECT COUNT(*) AS count FROM events').get().count > 0) return;

  const samples = [
    { eventCode: 'NIGHT-001', name: 'After Hours: Live Sessions', venue: 'The Foundry', category: 'concert', days: 12, price: 38, seats: 120 },
    { eventCode: 'IDEAS-026', name: 'Ideas in Motion', venue: 'Civic Exchange', category: 'conference', days: 20, price: 64, seats: 85 },
    { eventCode: 'STAGE-014', name: 'The Glass Menagerie', venue: 'Northlight Theatre', category: 'theatre', days: 28, price: 52, seats: 46 },
  ];
  const insert = database.prepare(`
    INSERT INTO events (id, event_code, name, venue, category, starts_at, ticket_price, seats_available, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const now = new Date();
  const createdAt = now.toISOString();

  const insertSamples = database.transaction(() => {
    for (const sample of samples) {
      const startsAt = new Date(now.getTime() + sample.days * 24 * 60 * 60 * 1000);
      startsAt.setHours(19, 30, 0, 0);
      insert.run(
        require('node:crypto').randomUUID(),
        sample.eventCode,
        sample.name,
        sample.venue,
        sample.category,
        startsAt.toISOString(),
        sample.price,
        sample.seats,
        createdAt,
      );
    }
  });
  insertSamples();
}

module.exports = { createDatabase, seedAdmin, seedSampleEvents };
