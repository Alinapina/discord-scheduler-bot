const sqlite3 = require("sqlite3").verbose();

// create real database connection
const db = new sqlite3.Database("./schedules.db");

// create table
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      channel_id TEXT,
      message TEXT,
      attachment TEXT,
      time INTEGER,
      status TEXT DEFAULT 'scheduled'
    )
  `);
});

// export the REAL database object
module.exports = db;
