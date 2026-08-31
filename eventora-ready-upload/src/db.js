const Database = require("better-sqlite3");
const path = require("path");
const bcrypt = require("bcryptjs");

const db = new Database(path.join(__dirname, "..", "data", "eventora.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      event_date TEXT NOT NULL,
      venue TEXT NOT NULL,
      description TEXT,
      capacity INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS passes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      name TEXT NOT NULL,
      price INTEGER NOT NULL,
      UNIQUE(event_id, name),
      FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      guest_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      pass_type TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL,
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      qr_data_url TEXT,
      checked_in INTEGER NOT NULL DEFAULT 0,
      checked_in_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(event_id) REFERENCES events(id)
    );
  `);

  const adminEmail = process.env.ADMIN_EMAIL || "admin@eventora.local";
  const existingAdmin = db.prepare("SELECT id FROM admins WHERE email = ?").get(adminEmail);
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD || "ChangeThis123!", 10);
    db.prepare("INSERT INTO admins (email,password_hash,created_at) VALUES (?,?,?)")
      .run(adminEmail, hash, new Date().toISOString());
  }

  const count = db.prepare("SELECT COUNT(*) AS c FROM events").get().c;
  if (count === 0) {
    const insertEvent = db.prepare(`
      INSERT INTO events (id,name,event_date,venue,description,capacity,status,created_at)
      VALUES (?,?,?,?,?,?,?,?)
    `);
    const insertPass = db.prepare("INSERT INTO passes (event_id,name,price) VALUES (?,?,?)");

    const now = new Date().toISOString();
    insertEvent.run(
      "newyear-2026",
      "Midnight Ahmedabad 2026",
      "2026-12-31T20:00:00+05:30",
      "Ahmedabad, Gujarat",
      "Premium New Year's Eve celebration with music, lights and live entertainment.",
      1000,
      "active",
      now
    );
    [["Single",999],["Couple",1799],["VIP",2999]].forEach(p => insertPass.run("newyear-2026", p[0], p[1]));

    insertEvent.run(
      "neon-pulse",
      "Neon Pulse Live",
      "2026-11-14T19:30:00+05:30",
      "Ahmedabad, Gujarat",
      "High-energy live music event with immersive production.",
      1200,
      "active",
      now
    );
    [["Single",699],["Couple",1299],["VIP",2199]].forEach(p => insertPass.run("neon-pulse", p[0], p[1]));
  }
}

function getEvents() {
  const events = db.prepare("SELECT * FROM events WHERE status='active' ORDER BY event_date ASC").all();
  const passStmt = db.prepare("SELECT name,price FROM passes WHERE event_id=? ORDER BY price ASC");
  const soldStmt = db.prepare(`
    SELECT COALESCE(SUM(quantity),0) AS sold FROM bookings
    WHERE event_id=? AND status IN ('confirmed','demo-confirmed')
  `);

  return events.map(e => {
    const passes = Object.fromEntries(passStmt.all(e.id).map(p => [p.name, p.price]));
    const sold = soldStmt.get(e.id).sold || 0;
    return {...e, passes, sold, remaining: Math.max(0, e.capacity - sold)};
  });
}

module.exports = { db, initDb, getEvents };
