import pg from 'pg';

// Datas (DATE) voltam como texto AAAA-MM-DD e contagens (BIGINT) como número.
pg.types.setTypeParser(1082, value => value);
pg.types.setTypeParser(20, value => Number(value));

// DATABASE_URL, ou POSTGRES_URL quando a integração Supabase da Vercel cria as variáveis.
// O parâmetro sslmode sai da URL porque o SSL é configurado abaixo.
const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const url = raw ? raw.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '') : undefined;
const local = !url || /@(localhost|127\.0\.0\.1)(:|\/)/.test(url);

/**
 * Conexão com o Postgres. No Supabase, use a string do "Transaction pooler" (porta 6543),
 * que funciona bem com funções serverless.
 */
export const pool = new pg.Pool({
  connectionString: url,
  max: Number(process.env.DB_POOL_MAX || 3),
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 8_000,
  ssl: local || process.env.DATABASE_SSL === 'disable' ? undefined
    : process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : { rejectUnauthorized: false }
});
pool.on('error', error => console.error('Erro na conexão com o banco:', error.message));

export type Row = Record<string, any>;
type Runner = { query: (text: string, values?: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null }> };

/** Troca os marcadores `?` pelos parâmetros numerados do Postgres ($1, $2, ...). */
const numbered = (text: string) => {
  let index = 0;
  return text.replace(/\?/g, () => '$' + ++index);
};

export type Db = {
  all: (text: string, ...values: unknown[]) => Promise<Row[]>;
  get: (text: string, ...values: unknown[]) => Promise<Row | undefined>;
  run: (text: string, ...values: unknown[]) => Promise<number>;
};
const wrap = (runner: Runner): Db => ({
  all: async (text, ...values) => (await runner.query(numbered(text), values)).rows,
  get: async (text, ...values) => (await runner.query(numbered(text), values)).rows[0],
  run: async (text, ...values) => (await runner.query(numbered(text), values)).rowCount ?? 0
});
export const db = wrap(pool);

export async function transaction<T>(run: (tx: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(wrap(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Lê um campo JSONB, aceitando também texto. */
export const json = <T>(value: unknown, fallback: T): T => {
  if (value == null) return fallback;
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
};

/** Remove acentos e deixa minúsculo, para buscas por nome. */
export const fold = (expression: string) =>
  `translate(lower(${expression}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`;
