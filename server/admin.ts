import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SIM_HZ, type RoomView } from '../src/game/net/protocol';
import type { RoomManager } from './RoomManager';

/**
 * Admin HTTP API of the game server (INKDOM_Admin_Plan.md §5). Only the web app's admin routes
 * call it, server to server, with `Authorization: Bearer <ADMIN_API_TOKEN>`. Without a token
 * configured every /admin path answers 404, so the API does not exist.
 *
 *   GET  /admin/state        live rooms, connections, queue, maintenance
 *   POST /admin/rooms/close  {code, reason?}
 *   POST /admin/kick         {userId, reason?}
 *   POST /admin/broadcast    {message, level?: 'info'|'warn'}
 *   POST /admin/maintenance  {enabled, message?}
 */

export interface Maintenance { enabled: boolean; message: string; since: number | null }

export interface ConnectionInfo { userId: string; name: string; guest: boolean; connectedAt: number }

export interface AdminContext {
  rooms: RoomManager;
  startedAt: number;
  maintenance: Maintenance;
  connections(): ConnectionInfo[];
  kick(userId: string, reason: string): boolean;
  broadcast(message: string, level: 'info' | 'warn'): number;
  log(msg: string): void;
}

export interface AdminRoomInfo extends RoomView {
  createdAt: number;
  lastActive: number;
  timeLeftSeconds: number | null;
  tick: number | null;
}

export const MAX_NOTICE_CHARS = 280;
const MAX_BODY_BYTES = 4096;
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Constant-time token comparison (hashing first hides the expected length). */
export function adminTokenMatches(header: string | undefined | null, expected: string | undefined): boolean {
  if (!expected || !header) return false;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!m) return false;
  const a = createHash('sha256').update(m[1]).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) { resolve(null); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const v: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        resolve(v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function adminState(ctx: AdminContext) {
  const rooms: AdminRoomInfo[] = [...ctx.rooms.rooms.values()].map((r) => ({
    ...r.view(),
    createdAt: r.createdAt,
    lastActive: r.lastActive,
    timeLeftSeconds: r.runner ? Math.max(0, Math.round(r.runner.state.timeLeftTicks / SIM_HZ)) : null,
    tick: r.runner ? r.runner.state.tick : null,
  }));
  const connections = ctx.connections().map((c) => ({ ...c, room: ctx.rooms.roomCodeOf(c.userId) }));
  return {
    ok: true,
    now: Date.now(),
    uptimeSeconds: Math.round((Date.now() - ctx.startedAt) / 1000),
    maintenance: ctx.maintenance,
    stats: { ...ctx.rooms.stats(), connections: connections.length },
    rooms,
    connections,
    queue: ctx.rooms.queued().map((q) => ({ userId: q.userId, name: q.name, guest: q.guest })),
  };
}

/** Returns true when the request was an /admin request (handled here), false otherwise. */
export async function handleAdminRequest(req: IncomingMessage, res: ServerResponse, ctx: AdminContext, token: string | undefined): Promise<boolean> {
  const path = (req.url ?? '').split('?')[0];
  if (path !== '/admin' && !path.startsWith('/admin/')) return false;
  if (!token) { res.writeHead(404).end(); return true; }
  if (!adminTokenMatches(req.headers.authorization, token)) { send(res, 401, { error: 'unauthorized' }); return true; }

  if (path === '/admin/state') {
    if (req.method !== 'GET') { send(res, 405, { error: 'method not allowed' }); return true; }
    send(res, 200, adminState(ctx));
    return true;
  }

  const routes = ['/admin/rooms/close', '/admin/kick', '/admin/broadcast', '/admin/maintenance'];
  if (!routes.includes(path)) { send(res, 404, { error: 'not found' }); return true; }
  if (req.method !== 'POST') { send(res, 405, { error: 'method not allowed' }); return true; }
  const body = await readBody(req);
  if (!body) { send(res, 400, { error: 'invalid JSON body' }); return true; }

  switch (path) {
    case '/admin/rooms/close': {
      const code = text(body.code, 6).toUpperCase();
      if (!CODE_RE.test(code)) { send(res, 400, { error: 'invalid room code' }); return true; }
      const reason = text(body.reason, 60) || 'closed_by_admin';
      const ok = ctx.rooms.closeRoom(code, reason);
      if (ok) ctx.log(`admin closed room ${code}`);
      send(res, ok ? 200 : 404, ok ? { ok: true, code } : { error: 'room not found' });
      return true;
    }
    case '/admin/kick': {
      const userId = text(body.userId, 80);
      if (!userId) { send(res, 400, { error: 'userId is required' }); return true; }
      const ok = ctx.kick(userId, text(body.reason, 200) || 'Removed by an administrator.');
      if (ok) ctx.log(`admin kicked ${userId}`);
      send(res, 200, { ok: true, kicked: ok });
      return true;
    }
    case '/admin/broadcast': {
      const message = text(body.message, MAX_NOTICE_CHARS);
      if (!message) { send(res, 400, { error: 'message is required' }); return true; }
      const level = body.level === 'warn' ? 'warn' : 'info';
      const delivered = ctx.broadcast(message, level);
      ctx.log(`admin broadcast to ${delivered} players`);
      send(res, 200, { ok: true, delivered });
      return true;
    }
    case '/admin/maintenance': {
      if (typeof body.enabled !== 'boolean') { send(res, 400, { error: 'enabled must be true or false' }); return true; }
      const was = ctx.maintenance.enabled;
      ctx.maintenance.enabled = body.enabled;
      ctx.maintenance.message = body.enabled ? text(body.message, MAX_NOTICE_CHARS) : '';
      ctx.maintenance.since = body.enabled ? (was ? ctx.maintenance.since : Date.now()) : null;
      ctx.log(`admin maintenance ${body.enabled ? 'ON' : 'OFF'}`);
      send(res, 200, { ok: true, maintenance: ctx.maintenance });
      return true;
    }
  }
  return true;
}
