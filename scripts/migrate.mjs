import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { checkServerIdentity } from 'node:tls';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import nextEnv from '@next/env';

// Next loads .env files automatically; this standalone script must do the same.
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const { Client } = pg;
const connectionString = process.env.DATABASE_URL;
const targetUrl = connectionString ? new URL(connectionString) : null;
const productionTarget = process.env.NODE_ENV === 'production'
  || /(?:\.rlwy\.net|\.railway\.internal)$/i.test(targetUrl?.hostname || '');
const expectedDatabase = process.env.EXPECTED_DATABASE_NAME?.trim();
const expectedHost = process.env.EXPECTED_DATABASE_HOST?.trim();

if (!connectionString) {
  console.error('Migração não iniciada: DATABASE_URL não configurada.');
  process.exitCode = 1;
} else if (productionTarget && (
  process.env.ALLOW_PRODUCTION_DB_MIGRATIONS !== 'YES'
  || !expectedHost || targetUrl?.hostname !== expectedHost
  || !expectedDatabase || decodeURIComponent(targetUrl?.pathname.slice(1) || '') !== expectedDatabase
)) {
  console.error('Migração de produção bloqueada: confirme ALLOW_PRODUCTION_DB_MIGRATIONS=YES e informe o host e banco esperados.');
  process.exitCode = 1;
} else {
  const ca = process.env.DATABASE_CA?.replace(/\\n/g, '\n');
  const servername = process.env.DATABASE_SSL_SERVERNAME?.trim();
  // Keep certificate verification enabled in production. The opt-in exists
  // only to let local development connect to Railway's self-signed TCP proxy.
  const ssl = {
    ...(ca ? { ca } : {}),
    ...(servername ? {
      servername,
      checkServerIdentity: (_hostname, certificate) => checkServerIdentity(servername, certificate)
    } : {}),
    rejectUnauthorized: true
  };
  const client = new Client({
    connectionString,
    ssl,
    connectionTimeoutMillis: 10000
  });

  try {
    const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations');
    const migrationFiles = (await readdir(migrationsDir))
      .filter(file => /^\d+_.+\.sql$/.test(file))
      .sort((left, right) => left.localeCompare(right));

    await client.connect();
    const connectedTarget = await client.query('SELECT current_database() AS database');
    if (productionTarget && connectedTarget.rows[0]?.database !== expectedDatabase) {
      throw new Error('PRODUCTION_DATABASE_TARGET_MISMATCH');
    }
    console.log(`Alvo da migration: ${targetUrl?.hostname}/${connectedTarget.rows[0]?.database}`);
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('metalab-pocket-migrations')::bigint)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS metalab_schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const appliedResult = await client.query('SELECT name FROM metalab_schema_migrations');
    const applied = new Set(appliedResult.rows.map(row => row.name));

    for (const file of migrationFiles) {
      if (applied.has(file)) continue;
      const sql = await readFile(join(migrationsDir, file), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO metalab_schema_migrations (name) VALUES ($1)', [file]);
      console.log(`Migração aplicada: ${file}`);
    }

    await client.query('COMMIT');
    if (migrationFiles.every(file => applied.has(file))) console.log('Banco já estava atualizado.');
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* conexão pode não ter sido aberta */ }
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNEXPECTED';
    const detail = (error instanceof Error ? error.message : 'Erro inesperado')
      .replaceAll(connectionString, '[redacted]')
      .slice(0, 240);
    console.error(`Falha ao aplicar migrações (${code}): ${detail}`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => undefined);
  }
}
