require('dotenv').config();
const path = require('node:path');
const { createApp } = require('./app.js');
const { createDatabase, seedAdmin, seedSampleEvents } = require('./database.js');

const databasePath = process.env.DATABASE_PATH || path.resolve(__dirname, '../data/events.sqlite');
const database = createDatabase(databasePath);
seedAdmin(database, {
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
  name: process.env.ADMIN_NAME || 'Event Administrator',
});
seedSampleEvents(database);

const app = createApp({ database, jwtSecret: process.env.JWT_SECRET });
const port = Number(process.env.PORT || 4000);
const server = app.listen(port, () => {
  console.log(`Event API listening on http://localhost:${port}`);
  console.log(`SQLite database: ${databasePath}`);
});

function shutdown() {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
