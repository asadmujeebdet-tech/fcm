import { Pool, type PoolClient, type QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __fcmDbPool: Pool | undefined;
}

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  const url = new URL(connectionString);
  // Prevent connection-string SSL flags from replacing the verified TLS options.
  for (const key of ["ssl", "sslmode", "sslrootcert", "sslcert", "sslkey"])
    url.searchParams.delete(key);
  return new Pool({
    connectionString: url.toString(),
    ssl: ["localhost", "127.0.0.1"].includes(url.hostname)
      ? false
      : {
          rejectUnauthorized: true,
          ca: process.env.DATABASE_CA_PEM?.replace(/\\n/g, "\n"),
        },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
}

function db() {
  return (global.__fcmDbPool ??= createPool());
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
) {
  return db().query<T>(text, values);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
