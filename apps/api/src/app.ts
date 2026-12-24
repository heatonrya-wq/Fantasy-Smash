import { allows, partOf, partOfAction } from './domain/adminParts.js';
import { fighterCards } from './services/fighterCards.js';
import { itemBoard, proposeItems } from './services/itemVotes.js';
// HTTP API: public /v1, runner /runner, admin /admin. Tests and local demos can use dev auth instead of signing in.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { AuthProvider } from './auth.js';
import { HttpError, many, maybe, one, RuleError, tx, type Db } from './db.js';
import { limits } from './limits.js';
import * as edit from './services/admin.js';
import * as leagues from './services/leagues.js';
import * as results from './services/results.js';
import * as rehearsal from './services/rehearsal.js';
import * as testing from './services/testSeason.js';
import * as runs from './services/testRuns.js';
import * as tools from './services/tools.js';
import { setSummons } from './services/summonAdmin.js';
import { picture, savePicture } from './services/pictures.js';
import * as fantasy from './services/fantasy.js';
import { MANAGER_GUIDE } from './domain/managerGuide.js';
import * as aiOwners from './services/aiOwners.js';
import { chatIsOpen } from './services/chatPush.js';
import { answerNamed, hideLine, sayInChat, sayOwn } from './services/aiTalk.js';
import { computerTrades } from './services/managerComputers.js';
import * as managerKeys from './services/managerKeys.js';
import { ownerRecords } from './services/managerSeason.js';
import { spiritList } from './services/spirits.js';
import * as managerTrades from './services/managerTrades.js';
import * as managerView from './services/managerView.js';
import { PlanError } from './services/managerWeek.js';
import { pastVotes, voteCount } from './services/voteInbox.js';
import { pushConfig, subscribe } from './services/votePush.js';
import * as votes from './services/votes.js';
import * as stepIn from './services/stepIn.js';
import * as pcs from './services/matchPcs.js';
import { pcOrders, pcReports, removePc, renamePc, retryMatch, videoId } from './services/pcOrders.js';
import { teamSheets } from './services/teamSheets.js';
import * as q from './services/queries.js';
import * as runner from './services/runner.js';
import * as live from './services/live.js';
import { liveStats } from './services/liveStats.js';
import { look, setLook } from './services/look.js';
import { setting } from './services/settings.js';
import { videos } from './services/video.js';
import * as youtube from './services/youtube.js';
import { createSeason, setupSeason, currentWeek } from './services/season.js';
import { tick } from './services/tick.js';

const MAX_STREAMS = 500, MAX_STREAMS_EACH = 20, MAX_WAITING_BYTES = 64 * 1024;
const PUBLIC_BODY = 64 * 1024, STAFF_BODY = 1024 * 1024, REPLAY_BODY = 20 * 1024 * 1024; // the most anyone can send at once, in bytes

export interface AppOptions {
  pool: pg.Pool;
  now?: () => Date;
  auth?: AuthProvider;
  /** Trust the x-user-handle header. Never on a public server. */
  devAuth?: boolean;
  adminToken?: string;
  /** Lets the website say which visitor a request is for. See limits.ts. */
  webKey?: string;
  /** Claude writes for the AI owners, so a draft's chat goes to it. */
  claude?: boolean;
  /** Starts a large test run in its own process. Only given where the database is on the same computer. */
  launchRun?: (seasonId: string) => void;
}

export function buildApp(opts: AppOptions) {
  const { pool } = opts;
  let clock = opts.now ?? (() => new Date());
  const stats = liveStats(), privateStats = liveStats();
  const feedFor = async (job: string) => await runner.testJob(pool,job) ? privateStats : stats;
  const video = videos();
  const orders = pcOrders();
  const app = Fastify({ logger: false, bodyLimit: STAFF_BODY });
  const limit = limits(opts.webKey);
  app.addHook('onRoute', route => { if (route.url.startsWith('/v1/')) route.bodyLimit = PUBLIC_BODY; });
  app.addHook('onRequest', async req => limit.check(req)); // before the body is read
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_r, body, done) => done(null, body));

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof PlanError) return reply.status(400).send({ error: 'bad_week_plan', problems: err.problems });
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.code, message: err.message, ...(err instanceof RuleError ? { said: true } : {}) });
    if (err.code === '23505') return reply.status(409).send({ error: 'conflict', message: err.detail });
    if (err.code === '22P02' || err.code === '23503') return reply.status(400).send({ error: 'bad_reference', message: err.message });
    if (err.validation) return reply.status(400).send({ error: 'validation', message: err.message });
    if (err.statusCode >= 400 && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.statusCode === 413 ? 'too_large' : 'bad_request', message: err.message });
    console.error(err);
    return reply.status(500).send({ error: 'internal' });
  });

  /** The signed-in user. Without `required`, visitors who are signed out or not verified yet count as signed out. */
  async function user(req: FastifyRequest, required: false): Promise<any | null>;
  async function user(req: FastifyRequest, required?: true): Promise<any>;
  async function user(req: FastifyRequest, required = true) {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const found = token ? await accountFor(token) : await devUser(req);
    if (!found) {
      if (required) throw new HttpError(401, 'sign_in_required');
      return null;
    }
    if (found.status !== 'active') throw new HttpError(403, 'account_suspended');
    if (!found.email_verified) {
      if (required) throw new HttpError(403, 'email_not_verified', 'verify your email address first');
      return null;
    }
    return found;
  }

  async function accountFor(token: string) {
    if (!opts.auth) throw new HttpError(501, 'auth_not_configured', 'connect the managed auth provider');
    const subject = await opts.auth.verify(token);
    if (!subject) throw new HttpError(401, 'session_expired', 'sign in again');
    const known = await maybe(pool, 'select * from users where auth_subject = $1', [subject]);
    if (known?.email_verified) return known;
    // First visit, or still waiting for the email to be verified.
    const f = await opts.auth.profile(subject);
    const handle = `player_${randomBytes(4).toString('hex')}`;
    return one(pool, `insert into users (auth_subject, handle, display_name, avatar_url, email_verified, phone_verified) values ($1,$2,$3,$4,$5,$6)
      on conflict (auth_subject) do update set email_verified = excluded.email_verified, phone_verified = excluded.phone_verified returning *`,
      [subject, handle, f.displayName ?? handle, f.avatarUrl, f.emailVerified, f.phoneVerified]);
  }

  /** Dev auth: the x-user-handle header names the user; unknown handles are created already verified. */
  async function devUser(req: FastifyRequest) {
    const handle = req.headers['x-user-handle'];
    if (typeof handle !== 'string' || !handle) return null;
    if (!opts.devAuth) throw new HttpError(501, 'auth_not_configured', 'connect the managed auth provider');
    return one(pool, `insert into users (auth_subject, handle, display_name, email_verified, phone_verified) values ($1,$1,$1,true,true)
      on conflict (handle) do update set handle = excluded.handle returning *`, [handle]);
  }
  const hasAdminToken = (req: FastifyRequest) => {
    const given = Buffer.from(String(req.headers['x-admin-token'] ?? '')), wanted = Buffer.from(opts.adminToken ?? '');
    return wanted.length > 0 && given.length === wanted.length && timingSafeEqual(given, wanted);
  };
  /** Admin routes take the admin token (scripts) or a signed-in admin. Returns who is making the change, for the audit log. */
  const admin = async (req: FastifyRequest): Promise<edit.Editor> => {
    if (hasAdminToken(req)) return { id: null, now: clock() };
    const u = await user(req, false);
    if (!u?.is_admin) throw new HttpError(403, 'admin_only');
    if (u.admin_parts) {
      const path = req.routeOptions.url ?? ''; // as it is written here, so an odd spelling of the address changes nothing
      const part = path === '/admin/changes/:id/undo' ? partOfAction((await maybe(pool, 'select action from audit_log where id::text = $1', [p(req).id]))?.action ?? '') : partOf(req.method, path);
      if (!allows(u.admin_parts, part)) throw new HttpError(403, 'not_your_part');
    }
    return { id: u.id, now: clock() };
  };
  const runnerOf = async (req: FastifyRequest) => ({
    ...await runner.authRunner(pool, (req.headers.authorization ?? '').replace(/^Bearer /, '') || undefined),
    session: req.headers['x-match-session'],
  });
  const body = (req: FastifyRequest) => (req.body ?? {}) as any;
  const p = (req: FastifyRequest) => req.params as any;
  const qs = (req: FastifyRequest) => req.query as any;
  /** Pages that show a league's chat ask these again and again while they are open. */
  const CHAT_PAGES = ['/v1/leagues/:id/messages', '/v1/leagues/:id/draft'];
  const league = async (req: FastifyRequest, id: string) => {
    const u = await user(req, false), l = await q.visibleLeague(pool, id, u?.id ?? null);
    if (u && CHAT_PAGES.includes(req.routeOptions.url ?? '')) await chatIsOpen(pool, u.id, l.id);
    return l;
  };
  /** The time in a season. Test seasons keep their own, so anything that depends on the time asks for it by what it belongs to. */
  const SEASON_OF = {
    season: '$1', league: '(select season_id from leagues where id = $1)', fantasyTeam: '(select l.season_id from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1)',
    cpuTeam: '(select season_id from cpu_teams where id = $1)', set: '(select season_id from sets where id = $1)', trade: '(select l.season_id from owner_trades o join leagues l on l.id = o.league_id where o.id = $1)',
    question: '(select w.season_id from vote_questions q join vote_windows w on w.id = q.window_id where q.id = $1)',
  };
  const timeOf = async (of: keyof typeof SEASON_OF, id: string): Promise<Date> => (await maybe(pool, `select test_now from seasons where id = ${SEASON_OF[of]}`, [id]))?.test_now ?? clock();
  const weekOf = async (seasonId: string) => (await currentWeek(pool, seasonId, await timeOf('season', seasonId))).week_number as number;

  /** In a test season, the test owners answer a pick at once. */
  const testPicks = async (leagueId: string, now: Date) => {
    const s = await one(pool, 'select s.id, s.test_now from leagues l join seasons s on s.id = l.season_id where l.id = $1', [leagueId]);
    if (!s.test_now) return null;
    await testing.testOwnersPick(pool, s.id, now);
    return fantasy.draftState(pool, leagueId, now);
  };

  app.get('/health', async () => ({ ok: true, now: clock().toISOString(), matchPcVersion: 2, version: process.env.RENDER_GIT_COMMIT || null }));

  // Account ---------------------------------------------------------------
  app.get('/v1/me', async req => {
    const u = await user(req);
    const teams = await many(pool, `select t.id, t.name, l.id league_id, l.name league_name, l.season_id, l.manager from fantasy_teams t join leagues l on l.id = t.league_id where t.user_id = $1`, [u.id]);
    return { id: u.id, handle: u.handle, displayName: u.display_name, avatarUrl: u.avatar_url, isAdmin: u.is_admin, adminParts: u.is_admin ? u.admin_parts : null, isOwner: u.is_owner, emailVerified: u.email_verified, phoneVerified: u.phone_verified, teams,
      asking: await many(pool, `select l.name league, a.team_name team from league_asks a join leagues l on l.id = a.league_id where a.user_id = $1 and a.status = 'waiting' and l.status = 'forming' order by a.asked_at`, [u.id]) };
  });
  app.patch('/v1/me', async req => {
    const u = await user(req);
    const b = body(req);
    const text = (v: unknown) => (v === undefined ? null : typeof v === 'string' ? v.trim() : '');
    const handle = text(b.handle), displayName = text(b.displayName), avatarUrl = text(b.avatarUrl);
    if (handle !== null && !/^[A-Za-z0-9_]{3,20}$/.test(handle)) throw new HttpError(400, 'bad_handle', 'use 3 to 20 letters, numbers or underscores');
    if (displayName !== null && (!displayName || displayName.length > 40)) throw new HttpError(400, 'bad_display_name', 'use 1 to 40 characters');
    if (avatarUrl !== null && (avatarUrl.length > 1000 || !/^https:\/\/[^\s"'<>]+$/.test(avatarUrl))) throw new HttpError(400, 'bad_avatar');
    if (handle !== null && await maybe(pool, 'select 1 from users where lower(handle) = lower($1) and id <> $2', [handle, u.id])) throw new HttpError(409, 'handle_taken', 'that handle is taken');
    return one(pool, 'update users set handle = coalesce($5, handle), display_name = coalesce($2, display_name), avatar_url = coalesce($3, avatar_url), settings = coalesce($4, settings) where id = $1 returning id, handle, display_name, avatar_url, settings',
      [u.id, displayName, avatarUrl, b.settings ?? null, handle]);
  });
  app.get('/v1/me/shares', async req => {
    const u = await user(req);
    return many(pool, 'select s.cpu_team_id, t.name, s.shares from user_team_shares s join cpu_teams t on t.id = s.cpu_team_id where s.user_id = $1', [u.id]);
  });
  app.get('/v1/me/votes/count', async req => voteCount(pool, (await user(req)).id, clock()));
  app.get('/v1/me/votes/history', async req => pastVotes(pool, (await user(req)).id, clock()));
  app.get('/v1/me/votes/push', async req => {
    await user(req);
    return { publicKey: pushConfig()?.publicKey ?? null };
  });
  app.put('/v1/me/votes/push', async req => {
    const u = await user(req);
    return tx(pool, c => subscribe(c, u.id, body(req)));
  });
  app.delete('/v1/me/votes/push', async req => {
    const u = await user(req);
    await pool.query('delete from vote_push_subscriptions where user_id=$1 and endpoint=$2',[u.id,body(req).endpoint]);
    return { enabled: false };
  });
  app.put('/v1/me/mobile-push', async req => {
    const u = await user(req);
    return tx(pool, c => subscribe(c, u.id, body(req), true));
  });
  app.delete('/v1/me/mobile-push', async req => {
    const u = await user(req);
    await pool.query('delete from mobile_push_subscriptions where user_id=$1 and endpoint=$2',[u.id,body(req).endpoint]);
    return { enabled: false };
  });
  app.get('/v1/me/notifications', async req => {
    const u = await user(req);
    return many(pool, `select * from member_inbox where user_id=$1
      order by (read_at is null) desc, created_at desc, id desc limit 100`, [u.id]);
  });
  app.get('/v1/me/notifications/count', async req => {
    const u = await user(req);
    return one(pool, 'select count(*)::int unread from member_inbox where user_id=$1 and read_at is null', [u.id]);
  });
  app.post('/v1/me/notifications/read', async req => {
    const u = await user(req);
    const ids = body(req).ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 ||
        ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))) {
      throw new HttpError(400, 'invalid_notification_ids');
    }
    const result = await pool.query(`update notifications set read_at=now()
      where user_id=$1 and id=any($2::uuid[]) and read_at is null`, [u.id, ids]);
    return { updated: result.rowCount };
  });

  // Catalog & season --------------------------------------------------------
  app.get('/v1/games', async () => many(pool, 'select id, name, level_min, level_max from games order by id'));
  for (const kind of ['characters', 'stages', 'items'] as const) {
    app.get(`/v1/games/:game/${kind}`, async req => many(pool, `select * from ${kind} where game_id = $1 ${kind === 'items' ? `and kind = 'item'` : ''} order by name`, [p(req).game]));
  }
  // Test seasons and ones still being set up are for admins.
  app.get('/v1/seasons', async req => many(pool, `select id, game_id, number, name, phase, starts_on, test_now is not null test, paused_at is not null paused, mode from seasons where $1 or (test_now is null and phase <> 'setup') order by starts_on desc, array_position(array['melee','smash-remix','ssb64','brawl','project-m','smash4','smash4-3ds','ultimate'], game_id), number desc`,
    [hasAdminToken(req) || !!(await user(req, false).catch(() => null))?.is_admin]));
  app.get('/v1/look', async () => look(pool));
  app.get('/v1/announcement', async () => ({ announcement: await tools.announcement(pool, clock()) }));
  app.get('/v1/seasons/:id', async req => q.seasonSummary(pool, p(req).id, await timeOf('season', p(req).id)));
  app.get('/v1/seasons/:id/owners', async req => { const { regular_weeks: n } = await one(pool, 'select regular_weeks from seasons where id = $1', [p(req).id]); return ownerRecords(pool, p(req).id, n); });
  app.get('/v1/seasons/:id/standings', async req => q.cpuStandings(pool, p(req).id, await timeOf('season', p(req).id)));
  app.get('/v1/seasons/:id/practice', async req => q.practiceMatches(pool, p(req).id));
  app.get('/v1/seasons/:id/schedule', async req => q.schedule(pool, p(req).id, qs(req).week ? +qs(req).week : undefined, qs(req).team));
  app.get('/v1/seasons/:id/bracket', async req => many(pool, `select b.*, t.name team_name from playoff_bracket_slots b left join cpu_teams t on t.id = b.cpu_team_id where b.season_id = $1 order by round, slot`, [p(req).id]));
  app.get('/v1/seasons/:id/fighters', async req => q.fighters(pool, p(req).id));
  app.get('/v1/seasons/:id/stages/:stage/mine', async req => q.stageMine(pool, p(req).id, p(req).stage, (await user(req)).id, await timeOf('season', p(req).id), clock()));
  app.get('/v1/seasons/:id/stages/:stage', async req => q.stagePage(pool, p(req).id, p(req).stage, await timeOf('season', p(req).id)));
  app.get('/v1/seasons/:id/team-sheets', async req => teamSheets(pool, p(req).id, await timeOf('season', p(req).id)));
  app.get('/v1/cpu-teams/:id', async req => q.cpuTeam(pool, p(req).id, await timeOf('cpuTeam', p(req).id)));
  app.get('/v1/fighters/:id', async req => q.fighter(pool, p(req).id));
  // Hover cards and the draft room: a fighter's team, partners, home stages, items and totals. One query for the season, or for one fighter.
  app.get('/v1/seasons/:id/fighter-cards', async req => fighterCards(pool, p(req).id, await weekOf(p(req).id)));
  app.get('/v1/fighters/:id/card', async req => {
    const f = await one(pool, 'select season_id from fighters where id = $1', [p(req).id]);
    const [card] = await fighterCards(pool, f.season_id, await weekOf(f.season_id), [p(req).id]);
    return card;
  });
  // Read-only, short-lived browser source. No runner credentials or video links in OBS.
  app.get('/v1/rehearsal', async (req, reply) => {
    const key = req.headers['x-show-ticket'];
    if (typeof key !== 'string' || !/^[0-9a-f-]{36}$/.test(key)) throw new HttpError(403,'invalid_show_ticket');
    const b = await maybe(pool, `select s.id,s.test_now from test_broadcasts b join seasons s on s.id=b.season_id
      where b.ticket::text=$1 and b.expires_at>now() and s.test_now is not null`, [key]);
    if (!b) throw new HttpError(403,'invalid_show_ticket');
    reply.header('cache-control','private, no-store');
    return { ...await live.liveNow(pool,b.test_now,privateStats.of,b.id), video:null, test:{seasonId:b.id,now:b.test_now,rehearsal:true} };
  });
  app.get('/v1/live', async req => {
    const season = qs(req).season as string | undefined;
    if (!season) return { ...await live.liveNow(pool, clock(), stats.of), video: await video.about(pool, clock()) };
    // An admin stepping through a test season's show.
    await admin(req);
    const { test_now } = await one(pool, 'select test_now from seasons where id = $1', [season]);
    if (!test_now) throw new HttpError(409, 'not_a_test_season');
    const b = await maybe(pool,'select video from test_broadcasts where season_id=$1 and expires_at>now()',[season]);
    return { ...await live.liveNow(pool, test_now, privateStats.of, season), video: b?.video ?? null, test: { seasonId: season, now: test_now, rehearsal: !!b } };
  });
  app.get('/v1/live/video', async req => video.watch(pool, await user(req), clock()));
  // Points and knockouts the moment they happen, as server-sent events. Each message is the whole game so far.
  const streams = new Map<() => void, string | null>(); // how to end each one, and who is watching
  app.addHook('preClose', async () => { for (const end of [...streams.keys()]) end(); });
  // `delay` is how many seconds the video is behind, so a page can hold the news back until it has been seen.
  app.get('/v1/live/stream', async (req, reply) => {
    await video.about(pool, clock());
    if (streams.size >= MAX_STREAMS) throw new HttpError(503, 'too_many_watching');
    const visitor = limit.visitor(req);
    if (visitor && [...streams.values()].filter(v => v === visitor).length >= MAX_STREAMS_EACH) throw new HttpError(429, 'too_many_watching');
    reply.hijack();
    const out = reply.raw, send = (text: string) => { if (out.writableLength < MAX_WAITING_BYTES) out.write(text); }; // someone on a slow connection skips ahead
    out.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
    const tell = (event: 'stats' | 'result', data: object) => send(`${event === 'stats' ? '' : `event: ${event}\n`}data: ${JSON.stringify({ ...data, delay: video.delay(clock()) })}\n\n`);
    const unwatch = stats.watch(tell), alive = setInterval(() => send(': still here\n\n'), 15_000);
    const end = () => { unwatch(); clearInterval(alive); streams.delete(end); out.end(); };
    streams.set(end, visitor);
    req.raw.on('close', end);
    send(': connected\n\n');
    const now = stats.latest();
    if (now) tell('stats', now);
  });
  app.get('/v1/sets/:id', async req => q.setDetail(pool, p(req).id));
  app.get('/v1/games/:id/replay', async req => {
    const g = await one(pool, 'select replay_key from match_games where id = $1', [p(req).id]);
    if (!g.replay_key) throw new HttpError(404, 'no_replay');
    return { key: g.replay_key, url: null, note: 'signed URLs come from object storage once it is configured' };
  });

  // Leagues -------------------------------------------------------------------
  app.get('/v1/leagues', async req => many(pool, `select l.id, l.name, l.max_teams, l.status, (select count(*)::int from fantasy_teams t where t.league_id = l.id) teams
    from leagues l join seasons s on s.id = l.season_id where l.visibility = 'public' and (l.season_id = $1 or ($1::uuid is null and s.test_now is null)) order by l.created_at desc limit 100`, [qs(req).season ?? null]));
  app.post('/v1/leagues', async req => {
    const u = await user(req);
    return tx(pool, async c => {
      const b = body(req);
      if (b.draftAt) await fantasy.checkDraftTime(c, b.seasonId, b.draftAt, await timeOf('season', b.seasonId));
      return fantasy.createLeague(c, u.id, b);
    });
  });
  app.get('/v1/leagues/:id', async req => q.leagueDetail(pool, p(req).id, (await user(req, false))?.id ?? null, await timeOf('league', p(req).id)));
  app.patch('/v1/leagues/:id', async req => {
    const u = await user(req);
    return tx(pool, async c => fantasy.updateLeague(c, u.id, p(req).id, body(req), await timeOf('league', p(req).id)));
  });
  app.delete('/v1/leagues/:id/teams/:teamId', async req => {
    const u = await user(req);
    return tx(pool, c => fantasy.removeTeam(c, u.id, p(req).id, p(req).teamId));
  });
  const letsIn = (u: any) => u.is_admin && allows(u.admin_parts, 'season');
  app.post('/v1/leagues/:id/join', async req => {
    const u = await user(req);
    return tx(pool, c => fantasy.askToJoin(c, u.id, p(req).id, body(req).teamName, body(req).inviteCode, letsIn(u)));
  });
  app.post('/v1/leagues/join-by-code', async req => {
    const u = await user(req);
    const l = await one(pool, 'select id from leagues where invite_code = $1', [body(req).inviteCode]);
    return tx(pool, c => fantasy.askToJoin(c, u.id, l.id, body(req).teamName, body(req).inviteCode, letsIn(u)));
  });
  app.get('/v1/leagues/:id/draft', async req => {
    const l = await league(req, p(req).id), state = await fantasy.draftState(pool, l.id, await timeOf('league', l.id));
    if (!qs(req).talk) return state;
    // Everything on the draft page that changes, in one answer: the page asks for it every two seconds.
    const u = await user(req, false), { config } = await one(pool, 'select config from seasons where id = $1', [l.season_id]);
    const mine = u && await maybe(pool, 'select id from fantasy_teams where league_id = $1 and user_id = $2', [l.id, u.id]);
    return { ...state, messages: l.manager ? await chatOf(l.id, 40, true) : [], queue: mine ? (await fantasy.draftQueue(pool, u.id, mine.id)).fighterIds : null,
      claudeReads: !!opts.claude && setting(config, 'aiTalk.draft') === true && setting(config, 'aiVoice.on') === true };
  });
  app.post('/v1/leagues/:id/draft/start', async req => {
    const u = await user(req);
    const now = await timeOf('league', p(req).id), started = await tx(pool, c => fantasy.startDraft(c, u.id, p(req).id, now));
    return (await testPicks(p(req).id, now)) ?? started;
  });
  app.post('/v1/leagues/:id/draft/picks', async req => {
    const u = await user(req);
    const now = await timeOf('league', p(req).id), picked = await tx(pool, c => fantasy.makePick(c, u.id, p(req).id, body(req).fighterId, now));
    return (await testPicks(p(req).id, now)) ?? picked;
  });
  app.put('/v1/fantasy-teams/:id/draft-queue', async req => {
    const u = await user(req);
    return tx(pool, c => fantasy.setDraftQueue(c, u.id, p(req).id, body(req).fighterIds));
  });
  app.put('/v1/fantasy-teams/:id/auto-pick', async req => {
    const u = await user(req), t = await one(pool, 'select league_id from fantasy_teams where id = $1', [p(req).id]), now = await timeOf('league', t.league_id);
    return tx(pool, c => fantasy.setAutoPick(c, u.id, p(req).id, body(req).on, now));
  });
  // Owners of manager seasons -----------------------------------------------------------
  // A person signs in and names their owner. A key is one owner's, and opens only these addresses.
  const keyring = managerKeys.keyring();
  const ownerOf = async (req: FastifyRequest, keys = true): Promise<string> => {
    if (req.url.includes('fsk_')) throw new HttpError(400, 'key_in_address', 'send the key in the Authorization header, and make a new one: addresses get saved');
    const key = /^Bearer (fsk_.*)$/.exec(req.headers.authorization ?? '')?.[1];
    if (key && keys) return keyring(pool, key);
    if (key) throw new HttpError(403, 'sign_in_required');
    const u = await user(req), id = String(qs(req).owner ?? '');
    // An admin in an owner's place sees what is hidden, so the league is told. Keys stay the owner's own.
    if (qs(req).stepIn === '1' && keys) {
      const by = await admin(req);
      if (!allows(u.admin_parts, 'season')) throw new HttpError(403, 'not_your_part');
      return tx(pool, c => managerView.stepInFor(c, by, id, req.method !== 'GET'));
    }
    const t = await maybe(pool, 'select t.id from fantasy_teams t join leagues l on l.id = t.league_id where t.id::text = $1 and t.user_id = $2 and l.manager', [id, u.id]);
    if (!t) throw new HttpError(403, 'not_your_team');
    return t.id;
  };
  const asOwner = async <T>(req: FastifyRequest, f: (owner: string, now: Date) => Promise<T>) => { const owner = await ownerOf(req); return f(owner, await timeOf('fantasyTeam', owner)); };
  // Nobody but the owner reads a Claude owner's memory or the lines it has written ahead, an admin in its place included.
  const ownWords = (req: FastifyRequest, view: any) => {
    if (qs(req).stepIn !== '1') return view;
    const { memory: _, sayRefused: _s, ...rest } = view;
    return { ...rest, matches: view.matches.map(({ say: _w, ...m }: any) => m) };
  };
  app.get('/v1/manager/guide', async (_req, reply) => reply.type('text/plain; charset=utf-8').send(MANAGER_GUIDE));
  app.get('/v1/manager/week', async req => asOwner(req, async (o, now) => ownWords(req, await managerView.weekView(pool, o, qs(req).week === undefined ? null : Number(qs(req).week), now))));
  app.get('/v1/manager/traits', async req => asOwner(req, o => spiritList(pool, o)));
  app.put('/v1/manager/week', async req => asOwner(req, async (o, now) => ownWords(req, await managerView.saveWeek(pool, o, body(req), now))));
  app.post('/v1/manager/trades', async req => asOwner(req, async (o, now) => {
    let sayRefused: string | null = null;
    const offer = await tx(pool, async c => { const t = await managerTrades.offerTrade(c, o, body(req), now); sayRefused = await sayOwn(c, o, t.id, body(req).say, now); return t; }), { league_id: l } = await one(pool, 'select league_id from fantasy_teams where id = $1', [o]);
    await computerTrades(pool, l, now);
    return { ...await one(pool, 'select id, status from manager_trades where id = $1', [offer.id]), ...(sayRefused ? { sayRefused } : {}) };
  }));
  for (const action of ['accept', 'reject', 'cancel'] as const) app.post(`/v1/manager/trades/:id/${action}`, async req => asOwner(req, (o, now) => tx(pool, async c => {
    const done = await managerTrades.answerTrade(c, o, p(req).id, action, now), sayRefused = await sayOwn(c, o, done.id, (req.body as any)?.say, now);
    return { ...done, ...(sayRefused ? { sayRefused } : {}) };
  })));
  app.post('/v1/manager/messages', async req => asOwner(req, (o, now) => tx(pool, c => sayInChat(c, o, body(req).text, now))));
  app.put('/v1/manager/claims', async req => asOwner(req, (o, now) => tx(pool, c => managerTrades.setClaims(c, o, Array.isArray(req.body) ? req.body : body(req).claims, now, qs(req).stepIn === '1'))));
  app.get('/v1/manager/draft', async req => asOwner(req, (o, now) => managerView.draftView(pool, o, now)));
  app.put('/v1/manager/draft/list', async req => asOwner(req, (o, now) => tx(pool, c => managerView.saveDraft(c, o, body(req), now))));
  app.post('/v1/manager/draft/picks', async req => asOwner(req, (o, now) => tx(pool, c => managerView.pickNow(c, o, body(req).fighter, now))));
  app.get('/v1/manager/memory', async req => {
    if (qs(req).stepIn === '1') throw new HttpError(403, 'not_your_team');
    return asOwner(req, (o, now) => aiOwners.memoryPage(pool, o, qs(req).about, qs(req).before, now));
  });
  app.get('/v1/manager/keys', async req => managerKeys.keysOf(pool, await ownerOf(req, false)));
  app.post('/v1/manager/keys', async req => { const o = await ownerOf(req, false); return tx(pool, c => managerKeys.makeKey(c, o, body(req).name)); });
  app.delete('/v1/manager/keys/:id', async req => { const o = await ownerOf(req, false); return managerKeys.revokeKey(pool, o, p(req).id); });
  app.put('/admin/ai-owners/:id', async req => { const by = await admin(req); return tx(pool, c => aiOwners.setAi(c, by, p(req).id, body(req))); });
  // A Claude session's seat has no person to make its key, so an admin does. It is shown once, like every key.
  app.post('/admin/ai-owners/:id/keys', async req => { const by = await admin(req); return tx(pool, c => aiOwners.keyForClaude(c, by, p(req).id, body(req).name)); });
  app.post('/admin/manager-trades/:id/undo', async req => {
    const by = await admin(req), t = await one(pool, 'select from_id from manager_trades where id::text = $1', [p(req).id]), now = await timeOf('fantasyTeam', t.from_id);
    return tx(pool, c => managerTrades.undoTrade(c, by, p(req).id, now));
  });

  app.get('/v1/fantasy-teams/:id/draft-queue', async req => fantasy.draftQueue(pool, (await user(req)).id, p(req).id));
  app.get('/v1/fantasy-teams/:id', async req => {
    const t = await one(pool, 'select league_id from fantasy_teams where id = $1', [p(req).id]);
    await league(req, t.league_id);
    return q.fantasyTeam(pool, p(req).id, await timeOf('fantasyTeam', p(req).id));
  });
  app.put('/v1/fantasy-teams/:id/lineups/:week', async req => {
    const u = await user(req);
    const now = await timeOf('fantasyTeam', p(req).id);
    return tx(pool, c => fantasy.setLineup(c, u.id, p(req).id, +p(req).week, body(req).starters, now));
  });
  app.get('/v1/leagues/:id/transactions', async req => {
    const u = await user(req);
    const id = p(req).id;
    return fantasy.transactions(pool, id, u.id, await timeOf('league', id));
  });
  app.get('/v1/leagues/:id/free-agents', async req => { await league(req, p(req).id); return q.freeAgentList(pool, p(req).id); });
  app.post('/v1/leagues/:id/waiver-claims', async req => {
    const u = await user(req);
    const team = await one(pool, 'select t.id, l.season_id from fantasy_teams t join leagues l on l.id = t.league_id where t.league_id = $1 and t.user_id = $2', [p(req).id, u.id]);
    // Read before the transaction: one that waits for a second connection can lock up the whole server when ten arrive together.
    const week = await weekOf(team.season_id), now = await timeOf('league', p(req).id);
    return tx(pool, c => fantasy.claimWaiver(c, u.id, team.id, body(req).add, body(req).drop ?? null, week, now));
  });
  app.delete('/v1/waiver-claims/:id', async req => {
    const u = await user(req);
    const r = await pool.query(`update waiver_claims c set status = 'cancelled' from fantasy_teams t where c.id = $1 and t.id = c.fantasy_team_id and t.user_id = $2 and c.status = 'pending'`, [p(req).id, u.id]);
    if (!r.rowCount) throw new HttpError(404, 'not_found');
    return { ok: true };
  });
  app.post('/v1/leagues/:id/trades', async req => {
    const u = await user(req);
    const from = await one(pool, 'select t.id, l.season_id from fantasy_teams t join leagues l on l.id = t.league_id where t.league_id = $1 and t.user_id = $2', [p(req).id, u.id]);
    const b = body(req);
    const week = await weekOf(from.season_id), now = await timeOf('season', from.season_id); // before the transaction, as above
    return tx(pool, c => fantasy.proposeTrade(c, u.id, { fromTeamId: from.id, toTeamId: b.toTeamId, give: b.give, get: b.get }, week, now));
  });
  for (const action of ['accept', 'reject', 'cancel'] as const) {
    app.post(`/v1/trades/:id/${action}`, async req => {
      const u = await user(req);
      const now = await timeOf('trade', p(req).id);
      return tx(pool, c => fantasy.respondTrade(c, u.id, p(req).id, action, now));
    });
  }
  app.post('/v1/trades/:id/veto', async req => {
    const u = await user(req);
    const now = await timeOf('trade', p(req).id);
    return tx(pool, c => fantasy.vetoTrade(c, u.id, p(req).id, now));
  });
  app.get('/v1/leagues/:id/matchups', async req => {
    const l = await league(req, p(req).id);
    return q.matchups(pool, p(req).id, qs(req).week ? +qs(req).week : await weekOf(l.season_id));
  });
  app.get('/v1/leagues/:id/standings', async req => {
    const l = await league(req, p(req).id);
    return fantasy.fantasyStandingsRows(pool, p(req).id, await weekOf(l.season_id));
  });
  /** Newest first. `team` is the writer's team in this league. */
  const chatOf = (leagueId: string, most: number, people = false) => many(pool, `select m.id, m.kind, m.body, m.created_at, u.handle, (select w.name from fantasy_teams w where w.league_id = m.league_id and w.user_id = m.user_id limit 1) team,
    case when m.ai_line_id is not null then t.name end ai, o.character, x.mood, x.pick from league_messages m left join users u on u.id = m.user_id left join ai_lines x on x.id = m.ai_line_id left join fantasy_teams t on t.id = x.fantasy_team_id
    left join ai_owners o on o.fantasy_team_id = t.id where m.league_id = $1 and (m.kind = 'chat' or not $3) order by m.created_at desc, m.id desc limit $2`, [leagueId, most, people]);
  app.get('/v1/leagues/:id/messages', async req => {
    await league(req, p(req).id);
    return chatOf(p(req).id, 200);
  });
  app.post('/v1/leagues/:id/messages', async req => {
    const u = await user(req);
    const member = await maybe(pool, 'select id from fantasy_teams where league_id = $1 and user_id = $2', [p(req).id, u.id]);
    if (!member) throw new HttpError(403, 'members_only');
    if (u.muted) throw new HttpError(403, 'muted');
    const raw = body(req).body;
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text.length > 1000 || text.includes('\0')) throw new HttpError(400, 'invalid_message');
    if (!text) throw new HttpError(400, 'empty_message');
    const now = await timeOf('league', p(req).id);
    return tx(pool, async c => {
      const m = await one(c, `insert into league_messages (league_id, user_id, kind, body, created_at) values ($1,$2,'chat',$3,clock_timestamp()) returning *`, [p(req).id, u.id, text]);
      await answerNamed(c, p(req).id, u.id, m.id, text, now);
      return m;
    });
  });

  // Voting ------------------------------------------------------------------------
  app.get('/v1/vote-windows', async req => q.openWindowsForUser(pool, (await user(req)).id, clock()));
  app.get('/v1/cpu-teams/:id/item-votes', async req => itemBoard(pool, p(req).id, (await user(req)).id, await timeOf('cpuTeam', p(req).id)));
  app.post('/v1/cpu-teams/:id/item-votes', async req => {
    const u = await user(req), b = body(req);
    const now = await timeOf('cpuTeam', p(req).id);
    return tx(pool, c => proposeItems(c, p(req).id, u.id, b.give, b.get, now));
  });
  app.get('/v1/vote-questions/:id/tally', async req => {
    const q = await one(pool, `select type, result from vote_questions where id=$1`, [p(req).id]);
    if (!q.result) throw new HttpError(403, 'vote_in_progress');
    return votes.liveTally(pool, p(req).id);
  });
  app.put('/v1/vote-questions/:id/ballot', async req => {
    const u = await user(req);
    const now = await timeOf('question', p(req).id);
    return tx(pool, c => votes.castBallot(c, u.id, p(req).id, body(req).optionId, now));
  });
  app.post('/v1/cpu-teams/:id/trade-proposals', async req => {
    const u = await user(req);
    const t = await one(pool, 'select season_id from cpu_teams where id = $1', [p(req).id]);
    const b = body(req);
    const now = await timeOf('season', t.season_id);
    return tx(pool, async c => votes.proposeCpuTrade(c, u.id, { seasonId: t.season_id, fromTeamId: p(req).id, toTeamId: b.toTeamId, give: b.give, get: b.get, week: (await currentWeek(c, t.season_id, now)).week_number }, now));
  });

  // Runner -------------------------------------------------------------------------
  app.post('/runner/rehearsal/list', async req => { await runnerOf(req); return rehearsal.choices(pool); });
  app.post('/runner/rehearsal/start', async req => {
    const r = await runnerOf(req);
    return tx(pool,c => rehearsal.begin(c,r.id,body(req).season));
  });
  app.post('/runner/rehearsal/step', async req => rehearsal.drive(pool,await runnerOf(req),body(req),clock()));
  app.post('/runner/rehearsal/wait', async req => rehearsal.wait(pool,await runnerOf(req),body(req)));
  app.post('/runner/rehearsal/stop', async req => {
    const r = await runnerOf(req);
    return tx(pool,async c => { await youtube.letGo(c,clock(),String(body(req).season)); return rehearsal.end(c,r.id,body(req).season); });
  });
  app.post('/runner/rehearsal/video', async req => {
    const b = await rehearsal.session(pool,(await runnerOf(req)).id,body(req).ticket);
    const { videoId, delay } = body(req);
    if (videoId !== null && (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId) || !Number.isInteger(delay) || delay<0 || delay>120))
      throw new HttpError(400,'bad_video');
    await pool.query('update test_broadcasts set video=$2 where ticket=$1',[b.ticket,videoId && { id:videoId, delay, since:clock() }]);
    return { ok:true };
  });
  app.post('/runner/lease', async req => {
    const r = await runnerOf(req);
    return tx(pool,c => pcs.lease(c,r,body(req).session,body(req).stop === true,clock()));
  });
  app.post('/runner/orders', async req => { const r = await runnerOf(req); return tx(pool, c => orders.collect(c, r, body(req), clock())); });
  app.post('/runner/heartbeat', async req => { const r = await runnerOf(req); if (body(req).ticket) await rehearsal.session(pool,r.id,body(req).ticket); await runner.heartbeat(pool, r.id, body(req).status ?? 'online', clock()); return { ok: true }; });
  // A PC lists the games it can play. PCs from before Smash 64 and Remix send nothing and only play Melee.
  app.post('/runner/jobs/claim', async req => {
    const r = await runnerOf(req), { games, traits } = (body(req) ?? {}) as any;
    const list = Array.isArray(games) && games.every((g: unknown) => typeof g === 'string') && games.length ? games as string[] : ['melee'];
    return tx(pool, c => runner.claim(c, r, clock(), null, list, Array.isArray(traits) ? traits.filter(Number.isInteger) : null));
  });
  app.get('/runner/jobs/:id/settings', async req => {
    const r = await runnerOf(req);
    const j = await one(pool, 'select * from runner_jobs where id = $1', [p(req).id]);
    if (j.runner_id !== r.id) throw new HttpError(403, 'not_your_job');
    return runner.jobSettings(pool, j.set_id);
  });
  app.post('/runner/jobs/:id/events', async req => { const r = await runnerOf(req); await tx(pool,c => runner.logEvent(c, r, p(req).id, body(req).type, body(req).data ?? {}, clock())); return { ok: true }; });
  // The only route that takes large uploads, so the token is checked before the recording is read.
  app.post('/runner/jobs/:id/games/:n/replay', { bodyLimit: REPLAY_BODY, onRequest: async req => { await runnerOf(req); } }, async req => {
    const r = await runnerOf(req);
    const stageId = (req.headers['x-stage-id'] as string) ?? '';
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'send the .slp as application/octet-stream');
    const result = await tx(pool, c => runner.completeGameFromReplay(c, r, p(req).id, +p(req).n, stageId, req.body as Buffer, clock(), req.headers['x-song-id'] as string | undefined));
    (await feedFor(p(req).id)).recorded(p(req).id, result.setComplete);
    return result;
  });
  // Emulator-memory games (Smash 64, Smash Remix) send their trace's stats instead of a replay file.
  app.post('/runner/jobs/:id/games/:n/trace', async req => {
    const r = await runnerOf(req);
    const result = await tx(pool, c => runner.completeGameFromTrace(c, r, p(req).id, +p(req).n, body(req).stageId ?? '', body(req).stats, clock(), body(req).songId));
    (await feedFor(p(req).id)).recorded(p(req).id, result.setComplete);
    return result;
  });
  app.post('/runner/jobs/:id/games/:n', async req => {
    const r = await runnerOf(req);
    const result = await tx(pool, c => runner.completeGameFromLines(c, r, p(req).id, { ...body(req), gameNumber: +p(req).n }, clock()));
    (await feedFor(p(req).id)).recorded(p(req).id, result.setComplete);
    return result;
  });
  app.post('/runner/jobs/:id/live', async req => { const r = await runnerOf(req); return (await feedFor(p(req).id)).put(pool, r, p(req).id, body(req)); });
  app.post('/runner/video', async req => {
    const r = await runnerOf(req);
    return tx(pool,async c => {
      await pcs.lock(c);
      if (r.pc_priority != null && !await pcs.owns(c,r,clock()) &&
          (await maybe(c,'select id from runners where pc_active and pc_until > $1',[clock()]) ||
           (body(req).videoId && !await maybe(c,`select 1 from runner_jobs where runner_id=$1 and kind='exhibition' and status in ('claimed','running') limit 1`,[r.id]))))
        throw new HttpError(403,'not_active_pc');
      if (!body(req).videoId) await youtube.letGo(c,clock());
      return video.set(c,body(req),clock());
    });
  });
  // Lives the PC makes, changes and ends on YouTube. The Google sign-in never leaves the PC.
  app.post('/runner/youtube', async req => { const r = await runnerOf(req); return tx(pool, c => youtube.collect(c, r, body(req), clock())); });
  app.post('/runner/youtube/show', async req => { const r = await runnerOf(req); return tx(pool, async c => body(req).kind !== 'test' && await video.byHand(c, clock()) ? { busy: false, live: null } : youtube.forShow(c, r, body(req), clock())); });
  app.post('/runner/practice', async req => { const r = await runnerOf(req); return tx(pool, c => live.startPractice(c, r, body(req).homeTeamId, body(req).awayTeamId, clock())); });
  app.post('/runner/practice/drop', async req => { const r = await runnerOf(req); return tx(pool, c => live.dropPractice(c, r)); });
  app.post('/runner/jobs/:id/fail', async req => { const r = await runnerOf(req); return tx(pool, c => runner.failJob(c, r, p(req).id, body(req).error ?? 'unknown', clock())); });

  // Admin --------------------------------------------------------------------------
  // Makes the first admin. After that, admins add others from the website.
  app.post('/admin/users/:handle/admin', async req => {
    if (!hasAdminToken(req)) throw new HttpError(403, 'admin_token_required');
    return one(pool, 'update users set is_admin = $2, admin_parts = null, is_owner = is_owner or ($2 and not exists (select 1 from users where is_owner)) where lower(handle) = lower($1) returning handle, is_admin', [p(req).handle, body(req).isAdmin !== false]);
  });
  app.get('/admin/seasons', async req => { await admin(req); return stepIn.seasonList(pool); });
  app.post('/admin/seasons', async req => { await admin(req); return tx(pool, c => createSeason(c, body(req))); });
  app.post('/admin/seasons/:id/setup', async req => { await admin(req); const b = body(req); return tx(pool, c => setupSeason(c, p(req).id, b.schedule, b.teams, b.options ?? { seed: Date.now() })); });
  app.get('/admin/runners/connection', async req => {
    await admin(req);
    const view = await runner.runnerView(pool, clock()), reports = await pcReports(pool, clock());
    return { ...view, computers: view.computers.map(pc => ({ ...pc, ...reports[pc.id] })), video: await video.saved(pool, clock()), youtube: await youtube.youtubeView(pool, clock()) };
  });
  app.post('/admin/runners/connection', async req => {
    const by = await admin(req);
    return tx(pool,c => runner.connectRunner(c,body(req).name,by));
  });
  app.patch('/admin/runners/:id/priority',async req => {
    const by = await admin(req);
    return tx(pool,c => pcs.priority(c,by,p(req).id,body(req).priority));
  });
  app.patch('/admin/runners/:id', async req => { const by = await admin(req); return tx(pool, c => renamePc(c, by, p(req).id, body(req).name)); });
  app.delete('/admin/runners/:id', async req => { const by = await admin(req); return tx(pool, c => removePc(c, by, p(req).id)); });
  app.post('/admin/runners/:id/orders', async req => { const by = await admin(req); return tx(pool, c => orders.give(c, by, p(req).id, body(req))); });
  app.post('/admin/sets/:id/retry', async req => { const by = await admin(req); return tx(pool, c => retryMatch(c, by, p(req).id, body(req).takeBack === true)); });
  // The video on the live page, without going through the PC: to fix a wrong link or delay, or take it down.
  app.put('/admin/video', async req => {
    const by = await admin(req), { link, delay } = body(req), before = await video.saved(pool, clock());
    const next = { videoId: link ? videoId(link) : null, delay: delay ?? 0 };
    await video.set(pool, next, clock(), true);
    await edit.record(pool, by, null, 'site.video', 'site_settings', null, before ?? {}, next.videoId ? { id: next.videoId, delay: next.delay } : {});
    return { ok: true };
  });
  app.put('/admin/youtube', async req => { const by = await admin(req); return tx(pool, c => youtube.saveYoutubeSettings(c, by, body(req))); });
  app.post('/admin/runners', async req => { await admin(req); return runner.registerRunner(pool, body(req)); });
  app.post('/admin/tick', async req => { await admin(req); const log: string[] = []; await tick(pool, clock(), m => log.push(m)); return { log }; });
  app.post('/admin/clock', async req => {
    await admin(req);
    const at = body(req).at ? new Date(body(req).at) : null;
    clock = at ? () => at : (opts.now ?? (() => new Date()));
    return { now: clock().toISOString() };
  });
  // Editing the league
  app.get('/admin/seasons/:id/editor', async req => { await admin(req); return edit.editorView(pool, p(req).id, clock()); });
  app.get('/admin/seasons/:id/changes', async req => { await admin(req); return edit.changes(pool, p(req).id); });
  app.post('/admin/changes/:id/undo', async req => { const by = await admin(req); return tx(pool, c => edit.undo(c, by, p(req).id)); });
  app.patch('/admin/seasons/:id/weeks/:week/headliner', async req => {
    const by = await admin(req);
    return tx(pool, c => edit.setHeadliner(c, by, p(req).id, Number(p(req).week), body(req)));
  });
  app.patch('/admin/seasons/:id/rules', async req => { const by = await admin(req); return tx(pool, c => edit.setRules(c, by, p(req).id, body(req))); });
  app.patch('/admin/fighters/:id', async req => {
    const by = await admin(req), b = body(req);
    return tx(pool, async c => {
      if (b.level !== undefined) await edit.setLevel(c, by, p(req).id, b.level);
      if (b.characterId !== undefined) await edit.setCharacter(c, by, p(req).id, b.characterId);
      await tools.setFighterLook(c, by, p(req).id, edit.only(b, ['nickname', 'pictureUrl']));
      return { ok: true };
    });
  });
  app.post('/admin/pictures', async req => { const by = await admin(req); return savePicture(pool, by, req.body); });
  app.get('/v1/pictures/:id', async (req, reply) => {
    const { type, bytes } = await picture(pool, p(req).id);
    return reply.header('content-type', type).header('x-content-type-options', 'nosniff').header('cache-control', 'public, max-age=31536000, immutable').send(bytes);
  });
  app.post('/admin/fighters/:id/swap', async req => { const by = await admin(req); return tx(pool, c => edit.swapTeams(c, by, p(req).id, body(req).with)); });
  app.patch('/admin/cpu-teams/:id', async req => {
    const by = await admin(req), { stageIds, itemIds, summonIds, partners, chemistryMatches, ...b } = body(req);
    return tx(pool, async c => {
      await edit.editTeam(c, by, p(req).id, b);
      if (stageIds !== undefined) await edit.setStages(c, by, p(req).id, stageIds);
      if (itemIds !== undefined) await edit.setItems(c, by, p(req).id, itemIds);
      if (summonIds !== undefined) await edit.setItems(c, by, p(req).id, summonIds, undefined, 'summons');
      if (partners !== undefined) await tools.setPartners(c, by, p(req).id, partners);
      if (chemistryMatches !== undefined) await tools.setChemistry(c, by, p(req).id, chemistryMatches);
      return { ok: true };
    });
  });
  app.post('/admin/seasons/:id/sets', async req => { const by = await admin(req); return tx(pool, c => edit.addSet(c, by, p(req).id, body(req))); });
  app.patch('/admin/sets/:id', async req => { const by = await admin(req); return tx(pool, c => edit.editSet(c, by, p(req).id, body(req))); });
  app.post('/admin/sets/:id/void', async req => { const by = await admin(req); return tx(pool, c => edit.cancelSet(c, by, p(req).id)); });
  app.post('/admin/sets/:id/replay', async req => { const by = await admin(req); return tx(pool, c => edit.replaySet(c, by, p(req).id, body(req))); });
  app.post('/admin/sets/:id/relock', async req => { const by = await admin(req); return tx(pool, c => edit.relockSet(c, by, p(req).id)); });

  // Results and scoring
  app.patch('/admin/sets/:id/result', async req => { const by = await admin(req); return tx(pool, c => results.correctResult(c, by, p(req).id, body(req))); });
  app.patch('/admin/seasons/:id/scoring', async req => { const by = await admin(req); return tx(pool, c => results.setScoring(c, by, p(req).id, body(req))); });

  // The whole season
  app.get('/admin/seasons/:id/tools', async req => { const by = await admin(req); return tools.toolsView(pool, p(req).id, by.now); });
  app.get('/admin/seasons/shapes', async req => { await admin(req); return tools.seasonShapes(pool); });
  app.post('/admin/seasons/new', async req => { const by = await admin(req); return tx(pool, c => tools.newSeason(c, by, body(req))); });
  app.patch('/admin/seasons/:id', async req => { const by = await admin(req); return tx(pool, c => tools.renameSeason(c, by, p(req).id, body(req).name)); });
  app.post('/admin/seasons/:id/open', async req => { const by = await admin(req); return tx(pool, c => tools.openToAll(c, by, p(req).id)); });
  app.post('/admin/seasons/:id/pause', async req => { const by = await admin(req); return tx(pool, c => tools.setPaused(c, by, p(req).id, body(req).paused)); });
  app.post('/admin/seasons/:id/levels', async req => { const by = await admin(req); return tx(pool, c => tools.shuffleLevels(c, by, p(req).id, body(req))); });
  for (const [path, save] of [['settings', tools.setSettings], ['calendar', tools.setCalendar], ['teams', tools.editTeams], ['summons', setSummons]] as const) {
    app.patch(`/admin/seasons/:id/${path}`, async req => { const by = await admin(req); return tx<unknown>(pool, c => save(c, by, p(req).id, body(req))); });
  }
  app.put('/admin/seasons/:id/divisions', async req => { const by = await admin(req); return tx(pool, c => tools.setDivisions(c, by, p(req).id, body(req).conferences)); });
  app.post('/admin/seasons/:id/presets', async req => { const by = await admin(req); return tx(pool, c => tools.savePreset(c, by, p(req).id, body(req).name)); });
  app.post('/admin/seasons/:id/presets/:preset/load', async req => { const by = await admin(req); return tx(pool, c => tools.loadPreset(c, by, p(req).id, p(req).preset, body(req))); });
  app.delete('/admin/presets/:id', async req => { await admin(req); await tools.deletePreset(pool, p(req).id); return { ok: true }; });

  // Test seasons
  app.get('/admin/seasons/:id/test', async req => { await admin(req); return testing.testView(pool, p(req).id); });
  app.post('/admin/seasons/:id/test/jump', async req => { await admin(req); return testing.jump(pool, p(req).id, body(req).to ?? 'next', undefined, body(req).seconds); });
  app.post('/admin/seasons/guided', async req => { const by = await admin(req); return tx(pool, c => testing.startGuided(c, by, body(req))); });
  app.get('/admin/seasons/:id/test/guide', async req => { const by = await admin(req); return testing.guideView(pool, p(req).id, by.id); });
  app.post('/admin/seasons/:id/test/steer', async req => { await admin(req); return testing.steer(pool, p(req).id, body(req)); });
  app.post('/admin/seasons/:id/test/owners', async req => { await admin(req); return tx(pool, c => testing.fillLeagues(c, p(req).id)); });

  // Large automatic test seasons
  app.get('/admin/test-runs', async req => { await admin(req); return { canRun: !!opts.launchRun }; });
  app.post('/admin/test-runs', async req => { const by = await admin(req); return tx(pool, c => runs.create(c, by, body(req))); });
  app.get('/admin/seasons/:id/run', async req => { await admin(req); return { run: await runs.view(pool, p(req).id, !!opts.launchRun) }; });
  app.post('/admin/seasons/:id/run/start', async req => {
    await admin(req);
    const r = await tx(pool, c => runs.start(c, p(req).id, opts.launchRun));
    if (r.launch) opts.launchRun!(p(req).id); // once the run is saved as started
    return { ok: true };
  });
  for (const wants of ['pause', 'stop'] as const) app.post(`/admin/seasons/:id/run/${wants}`, async req => { await admin(req); return runs.ask(pool, p(req).id, wants); });
  app.patch('/admin/seasons/:id/run/real', async req => { await admin(req); return tx(pool, c => runs.chooseReal(c, p(req).id, body(req))); });

  // Fantasy leagues
  app.get('/admin/seasons/:id/leagues', async req => { await admin(req); return leagues.leaguesOf(pool, p(req).id); });
  app.get('/admin/leagues/:id', async req => { const by = await admin(req); return leagues.leagueEditor(pool, p(req).id, by.now, qs(req).week ? +qs(req).week : undefined); });
  app.patch('/admin/leagues/:id', async req => { const by = await admin(req); return tx(pool, c => leagues.editLeague(c, by, p(req).id, body(req))); });
  app.post('/admin/leagues/:id/teams', async req => { const by = await admin(req); return tx(pool, c => leagues.addFantasyTeam(c, by, p(req).id, body(req))); });
  app.patch('/admin/fantasy-teams/:id', async req => { const by = await admin(req); return tx(pool, c => leagues.editFantasyTeam(c, by, p(req).id, body(req))); });
  app.delete('/admin/fantasy-teams/:id', async req => { const by = await admin(req); return tx(pool, c => leagues.removeFantasyTeam(c, by, p(req).id)); });
  app.put('/admin/leagues/:id/rosters', async req => { const by = await admin(req); return tx(pool, c => leagues.setRosters(c, by, p(req).id, body(req).rosters)); });
  app.put('/admin/fantasy-teams/:id/lineups/:week', async req => { const by = await admin(req); return tx(pool, c => leagues.editLineup(c, by, p(req).id, +p(req).week, body(req).starters)); });
  app.patch('/admin/draft-picks/:id', async req => { const by = await admin(req); return tx(pool, c => leagues.editPick(c, by, p(req).id, body(req).fighterId)); });
  app.post('/admin/leagues/:id/draft/pause', async req => { const by = await admin(req); return tx(pool, c => leagues.pauseDraft(c, by, p(req).id, body(req).paused)); });
  // Stepping in: votes, trades, waivers, drafts and chat
  const change = (method: 'post' | 'put' | 'patch' | 'delete', path: string, act: (db: Db, by: edit.Editor, at: any, b: any) => Promise<unknown>) =>
    app[method](path, async req => { const by = await admin(req); return tx(pool, c => act(c, by, p(req), body(req))); });
  app.get('/admin/seasons/:id/votes', async req => { const by = await admin(req); return stepIn.votesView(pool, p(req).id, by.now); });
  change('put', '/admin/votes/:id/result', (c, by, at, b) => stepIn.decideVote(c, by, at.id, b.optionIds ?? null));
  change('patch', '/admin/vote-windows/:id', (c, by, at, b) => stepIn.timeVote(c, by, at.id, b));
  change('post', '/admin/trades/:id', (c, by, at, b) => stepIn.ruleOnTrade(c, by, at.id, b.action));
  change('post', '/admin/waiver-claims/:id', (c, by, at, b) => stepIn.ruleOnClaim(c, by, at.id, b.action));
  change('post', '/admin/leagues/:id/waivers', (c, by, at) => stepIn.waiversNow(c, by, at.id));
  change('put', '/admin/fantasy-teams/:id/adjustments/:week', (c, by, at, b) => stepIn.adjustPoints(c, by, at.id, +at.week, b.points));
  change('post', '/admin/leagues/:id/draft', (c, by, at, b) => stepIn.runDraft(c, by, at.id, b));
  change('post', '/admin/seasons/:id/leagues', (c, by, at, b) => stepIn.makeLeague(c, by, at.id, b));
  change('post', '/admin/leagues/:id/delete', (c, by, at, b) => stepIn.deleteLeague(c, by, at.id, b.name));
  change('post', '/admin/seasons/:id/hide', (c, by, at) => stepIn.hideSeason(c, by, at.id));
  change('post', '/admin/seasons/:id/end', (c, by, at) => stepIn.endSeason(c, by, at.id));
  change('post', '/admin/seasons/:id/reopen', (c, by, at) => stepIn.reopenSeason(c, by, at.id));
  change('post', '/admin/seasons/:id/delete', (c, by, at, b) => stepIn.deleteSeason(c, by, at.id, b.name));
  change('post', '/admin/leagues/:id/invite', (c, by, at) => stepIn.newInvite(c, by, at.id));
  change('post', '/admin/league-asks/:id', (c, by, at, b) => leagues.answerAsk(c, by, at.id, b.letIn));
  change('post', '/admin/leagues/:id/messages', (c, by, at, b) => stepIn.tellLeague(c, by, at.id, b.body));
  change('delete', '/admin/ai-lines/:id', (c, by, at) => hideLine(c, by, at.id));
  change('delete', '/admin/messages/:id', (c, by, at) => stepIn.deleteMessage(c, by, at.id));
  app.patch('/admin/matchups/:id', async req => { const by = await admin(req); return tx(pool, c => leagues.editMatchup(c, by, p(req).id, body(req))); });

  // People and the site
  app.get('/admin/users', async req => { await admin(req); return { ...await tools.findUsers(pool, String(qs(req).q ?? ''), Number(qs(req).page ?? 1)), changes: await tools.siteChanges(pool) }; });
  app.patch('/admin/users/:id', async req => { const by = await admin(req); return tx(pool, c => tools.editUser(c, by, p(req).id, body(req))); });
  app.put('/admin/look', async req => { const by = await admin(req); return tx(pool, c => setLook(c, by, body(req))); });
  app.get('/admin/announcement', async req => { await admin(req); return tools.savedAnnouncement(pool); });
  app.put('/admin/announcement', async req => { const by = await admin(req); return tx(pool, c => tools.announce(c, by, body(req))); });

  return app;
}
