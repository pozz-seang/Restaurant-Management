const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { PrismaClient } = require('@prisma/client');

let prismaInstance = null;
let pgliteInstance = null;
let initializedPromise = null;

function unwrapResult(res) {
  if (res && typeof res === 'object' && 'ok' in res) {
    if (!res.ok) {
      const err = new Error(res.error?.message || 'Database query error');
      err.name = 'DriverAdapterError';
      err.cause = res.error;
      throw err;
    }
    return res.value;
  }
  return res;
}

function createPrisma6PGliteAdapter(pgliteClient) {
  const { PrismaPGlite } = require('pglite-prisma-adapter');
  const rawAdapter = new PrismaPGlite(pgliteClient);

  const connectedAdapter = {
    provider: 'postgres',
    adapterName: 'pglite-prisma6-adapter',
    queryRaw: async (params) => {
      await pgliteClient.waitReady;
      const res = await rawAdapter.queryRaw(params);
      return unwrapResult(res);
    },
    executeRaw: async (params) => {
      await pgliteClient.waitReady;
      const res = await rawAdapter.executeRaw(params);
      return unwrapResult(res);
    },
    executeScript: async (script) => {
      await pgliteClient.waitReady;
      await pgliteClient.exec(script);
    },
    dispose: async () => {},
    getConnectionInfo: () => {
      const res = rawAdapter.getConnectionInfo();
      return {
        ...unwrapResult(res),
        supportsRelationJoins: true,
      };
    },
    startTransaction: async () => {
      await pgliteClient.waitReady;
      const txRes = await rawAdapter.startTransaction();
      const rawTx = unwrapResult(txRes);
      return {
        provider: 'postgres',
        adapterName: 'pglite-prisma6-adapter',
        options: rawTx.options || { usePhantomQuery: false },
        queryRaw: async (params) => unwrapResult(await rawTx.queryRaw(params)),
        executeRaw: async (params) => unwrapResult(await rawTx.executeRaw(params)),
        commit: async () => unwrapResult(await rawTx.commit()),
        rollback: async () => unwrapResult(await rawTx.rollback()),
      };
    },
  };

  return {
    provider: 'postgres',
    adapterName: 'pglite-prisma6-adapter',
    connect: async () => {
      await pgliteClient.waitReady;
      return connectedAdapter;
    },
  };
}

function createPrismaClient() {
  const usePglite = process.env.USE_PGLITE !== 'false';

  if (usePglite) {
    const { PGlite } = require('@electric-sql/pglite');

    const dbDir =
      process.env.NODE_ENV === 'test'
        ? 'memory://'
        : path.resolve(__dirname, '../../', process.env.DATABASE_DIR || './prisma/pglite-data');

    if (dbDir !== 'memory://') {
      fs.mkdirSync(path.dirname(dbDir), { recursive: true });
    }

    pgliteInstance = dbDir === 'memory://' ? new PGlite() : new PGlite(dbDir);
    const adapter = createPrisma6PGliteAdapter(pgliteInstance);
    prismaInstance = new PrismaClient({ adapter });
  } else {
    prismaInstance = new PrismaClient();
  }

  return prismaInstance;
}

const prisma = createPrismaClient();

async function initDatabase() {
  if (initializedPromise) {
    return initializedPromise;
  }

  initializedPromise = (async () => {
    if (pgliteInstance) {
      await pgliteInstance.waitReady;
      const migrationsRoot = path.resolve(__dirname, '../../prisma/migrations');
      if (fs.existsSync(migrationsRoot)) {
        const dirs = fs
          .readdirSync(migrationsRoot, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort();
        for (const dir of dirs) {
          const migrationPath = path.join(migrationsRoot, dir, 'migration.sql');
          if (fs.existsSync(migrationPath)) {
            const sql = fs.readFileSync(migrationPath, 'utf8');
            await pgliteInstance.exec(sql);
          }
        }
      }
    } else {
      await prisma.$connect();
    }
    return prisma;
  })();

  return initializedPromise;
}

module.exports = {
  prisma,
  initDatabase,
  getPglite: () => pgliteInstance,
};
