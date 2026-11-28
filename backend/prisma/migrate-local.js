const { initDatabase, prisma } = require('../src/config/db');

async function migrate() {
  console.log('Applying PostgreSQL schema migration (20 tables, constraints, indexes)...');
  await initDatabase();
  console.log('PostgreSQL database migration applied successfully.');
  await prisma.$disconnect();
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
