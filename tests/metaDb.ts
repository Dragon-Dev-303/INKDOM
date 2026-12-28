import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/** A real Postgres in memory with all migrations applied, for tests of the database functions. */
const DIR = path.resolve(__dirname, '..', 'supabase', 'migrations');
/** The parts of Supabase the migrations build on. */
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), last_sign_in_at timestamptz, email_confirmed_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as 'select null::uuid';
  grant usage on schema public, auth to anon, authenticated, service_role;`;

export interface MetaDb {
  pg: PGlite;
  /** Same shape as supabase-js `rpc`, so the server code runs on it unchanged. */
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: { message: string; code: string } | null }>;
  /** Value of a function call; throws the error code when a rule is broken. */
  call<T = Record<string, unknown>>(name: string, args?: Record<string, unknown>): Promise<T>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T>;
  /** `ref` = signed up with a friend's code. */
  user(name: string, points?: number, ref?: string): Promise<string>;
}

export async function metaDb(upTo?: string): Promise<MetaDb> {
  const pg = new PGlite();
  await pg.exec(SUPABASE);
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.sql') && (!upTo || x < upTo)).sort()) {
    try {
      await pg.exec(fs.readFileSync(path.join(DIR, f), 'utf8'));
    } catch (e) {
      throw new Error(`${f}: ${(e as Error).message} ${(e as { position?: string }).position ?? ''}`);
    }
  }
  const one = async <T,>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows[0];
  const rpc: MetaDb['rpc'] = async (name, args = {}) => {
    const keys = Object.keys(args);
    try {
      const values = keys.map((k) => { const v = args[k]; return v && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v; });
      const { rows } = await pg.query<Record<string, unknown>>(`select * from public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as value`, values);
      const row = rows[0];
      return { data: row && Object.keys(row).length === 1 ? Object.values(row)[0] : rows, error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message, code: (e as { code?: string }).code ?? '' } };
    }
  };
  return {
    pg, rpc, one,
    async call<T>(name: string, args?: Record<string, unknown>) {
      const r = await rpc(name, args);
      if (r.error) throw new Error(r.error.message);
      return r.data as T;
    },
    async user(name, points = 0, ref) {
      const { id } = await one<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [`${name}@example.com`, JSON.stringify({ username: name, ...(ref ? { ref } : {}) })]);
      if (points) await pg.query('select public.admin_adjust_points($1, $2, $3)', [id, points, 'test']);
      return id;
    },
  };
}
