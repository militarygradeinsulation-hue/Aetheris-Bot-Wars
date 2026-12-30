import {
  ARENA_LAYOUTS,
  sanitizeCustomArena,
  type ArenaLayoutId,
  type ArenaRules,
  type CustomArenaSpec,
} from './src/shared/arenaLayouts.ts';
import {
  type FunctionDeclaration,
  GoogleGenAI,
  type LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AI_RIVAL_PRESETS,
  createInitialSnapshot,
  stepArenaPhysics,
  type BotRosterTemplate,
} from './src/shared/physicsEngine.ts';
import {
  applyAdminFullUnlock,
  ARENA_CATALOG,
  type ArenaId,
  type ArenaSnapshot,
  type BotConfig,
  type ClanChatMessage,
  type ClanInfo,
  type CombatTeamInfo,
  computeBotStats,
  DEFAULT_BOT_CONFIG,
  DEFAULT_SKILLS,
  getBotChassisStyles,
  getBotWeapons,
  isAdminIdentifier,
  type LeaderboardEntry,
  type OnlinePresence,
  type PilotConnectionRecord,
  type PilotDirectoryEntry,
  type PlayerInputState,
  type PlayerProfile,
  type PvpMatchResult,
  type PvpRecord,
  type SeasonalEvent,
  type SkillTree,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.join(DATA_DIR, 'arena-store.json');

interface PersistentStore {
  pvp?: PvpRecord[];
  leaderboard: LeaderboardEntry[];
  clans: ClanInfo[];
  seasonalEvents: SeasonalEvent[];
  accounts?: Record<string, PlayerProfile>;
  pilots?: Record<string, PilotDirectoryEntry>;
  usernames?: Record<string, { uid: string; username: string; updatedAt: number }>;
  accessCodes?: Record<string, string>;
  connections?: Record<string, PilotConnectionRecord>;
  teams?: Record<string, CombatTeamInfo>;
}

function seedStore(): PersistentStore {
  const now = new Date().toISOString();
  return {
    leaderboard: [
      {
        id: 'seed_0',
        name: 'Commander Orion',
        clanTag: 'AETH',
        rating: 1940,
        wins: 54,
        losses: 7,
        kos: 42,
        botName: 'Omega Prime',
        weapon: 'railgun',
        armor: 'aetherium',
        powerScore: 925,
        updatedAt: now,
      },
      {
        id: 'seed_1',
        name: 'Kaelen Vance',
        clanTag: 'IRON',
        rating: 1840,
        wins: 42,
        losses: 9,
        kos: 31,
        botName: 'Obsidian Maul',
        weapon: 'hammer',
        armor: 'reactive_era',
        powerScore: 862,
        updatedAt: now,
      },
      {
        id: 'seed_2',
        name: 'Nora Takahashi',
        clanTag: 'APEX',
        rating: 1765,
        wins: 36,
        losses: 11,
        kos: 28,
        botName: 'Redline Edge',
        weapon: 'vspinner',
        armor: 'titanium',
        powerScore: 815,
        updatedAt: now,
      },
      {
        id: 'seed_3',
        name: 'Viktor Volkov',
        clanTag: 'NOVA',
        rating: 1715,
        wins: 33,
        losses: 11,
        kos: 26,
        botName: 'Hellfire Howitzer',
        weapon: 'mortar',
        armor: 'tungsten',
        powerScore: 804,
        updatedAt: now,
      },
      {
        id: 'seed_4',
        name: 'Devon Mercer',
        clanTag: 'VOLT',
        rating: 1690,
        wins: 29,
        losses: 12,
        kos: 22,
        botName: 'Tesla Catapult',
        weapon: 'tesla',
        armor: 'kevlar',
        powerScore: 770,
        updatedAt: now,
      },
      {
        id: 'seed_5',
        name: 'Sora Lindqvist',
        clanTag: 'CRYO',
        rating: 1620,
        wins: 24,
        losses: 14,
        kos: 19,
        botName: 'Glacier Drum',
        weapon: 'cryo_jet',
        armor: 'nanoweave',
        powerScore: 748,
        updatedAt: now,
      },
    ],
    clans: [
      {
        id: 'clan_aether',
        name: 'Aetheris Prime',
        tag: 'AETH',
        motto: 'Quantum energy shields, railgun precision, and orbital supremacy.',
        perkLabel: '+8% Energy Regen & Aether Shield Synergy',
        warPoints: 2890,
        memberCount: 24,
        wins: 78,
        tournamentSeed: 1,
        chat: [
          {
            id: 'c0',
            sender: 'Commander Orion',
            text: 'Aetheris Nexus low-gravity qualifier is live. Equip Tesla or Railgun slots!',
            timestamp: now,
          },
        ],
      },
      {
        id: 'clan_iron',
        name: 'Iron Vanguard',
        tag: 'IRON',
        motto: 'Heavy steel hulls, ERA blast plating, and relentless frontal pressure.',
        perkLabel: '+10% Armor Zone Durability & Ramming Mass',
        warPoints: 2640,
        memberCount: 19,
        wins: 69,
        tournamentSeed: 2,
        chat: [
          {
            id: 'c1',
            sender: 'Kaelen Vance',
            text: 'Reactive ERA blocks shred horizontal spinners in 2v2 Clan Wars.',
            timestamp: now,
          },
        ],
      },
      {
        id: 'clan_apex',
        name: 'Apex Torque',
        tag: 'APEX',
        motto: 'Maximum flywheel RPM and surgical rear-deck strikes.',
        perkLabel: '+8% Rotor Spin-Up & Kinetic Impulse',
        warPoints: 2410,
        memberCount: 17,
        wins: 61,
        tournamentSeed: 3,
        chat: [
          {
            id: 'c2',
            sender: 'Nora Takahashi',
            text: 'Vertical spinner torque upgrades pay off in 4-bot brawls.',
            timestamp: now,
          },
        ],
      },
      {
        id: 'clan_volt',
        name: 'Volt Syndicate',
        tag: 'VOLT',
        motto: 'High-speed interceptors, Tesla arcs, and pneumatic ring-outs.',
        perkLabel: '+6% Top Speed & EMP Discharge Power',
        warPoints: 2180,
        memberCount: 15,
        wins: 54,
        tournamentSeed: 4,
        chat: [],
      },
      {
        id: 'clan_cryo',
        name: 'Cryo Breach',
        tag: 'CRYO',
        motto: 'Sub-zero nitrogen jets and low-friction drift mastery.',
        perkLabel: '+15% Freeze Duration & Ice Traction',
        warPoints: 1960,
        memberCount: 14,
        wins: 48,
        tournamentSeed: 5,
        chat: [],
      },
      {
        id: 'clan_nova',
        name: 'Nova Artillery',
        tag: 'NOVA',
        motto: 'Long-range Gauss rail spikes and dorsal plasma mortar barrages.',
        perkLabel: '+10% Artillery & Railgun Impact Force',
        warPoints: 1820,
        memberCount: 12,
        wins: 43,
        tournamentSeed: 6,
        chat: [],
      },
    ],
    seasonalEvents: [
      {
        id: 's5_aether_ascension',
        seasonName: 'Season 05 · Aetheris Ascension',
        title: 'Quantum Nexus Trial',
        description: 'Harness low-gravity physics and +40% energy recharge in the Aetheris Quantum Nexus to score 2 wins.',
        arenaId: 'aether_nexus',
        modifierLabel: 'Low Gravity · Twin EMP Rings',
        targetWins: 2,
        rewardScrap: 450,
        rewardSkillPoints: 2,
        badgeTitle: 'Quantum Vanguard',
        endsAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 's5_foundry_clash',
        seasonName: 'Season 05 · Aetheris Ascension',
        title: 'Foundry Crucible Qualifier',
        description: 'Win 4 arena matches in Molten Foundry amidst floor saws and explosive fuel drums.',
        arenaId: 'foundry',
        modifierLabel: 'Floor Saws & Explosive Drums',
        targetWins: 4,
        rewardScrap: 550,
        rewardSkillPoints: 2,
        badgeTitle: 'Forge Master',
        endsAt: '2026-12-05T00:00:00Z',
      },
      {
        id: 's5_cryo_drift',
        seasonName: 'Season 05 · Aetheris Ascension',
        title: 'Sub-Zero Drift Masters',
        description: 'Adapt to low-friction ice physics in the Cryo Pit and score 6 total wins.',
        arenaId: 'cryo',
        modifierLabel: 'Low Traction Ice + Launch Pads',
        targetWins: 6,
        rewardScrap: 700,
        rewardSkillPoints: 3,
        badgeTitle: 'Sub-Zero Drift King',
        endsAt: '2026-12-10T00:00:00Z',
      },
      {
        id: 's5_scrapyard_survivor',
        seasonName: 'Season 05 · Aetheris Ascension',
        title: 'Acid Scrapyard Reclamation',
        description: 'Outlast corrosive acid pools and twin hydraulic crushers for 8 total wins.',
        arenaId: 'toxic_scrapyard',
        modifierLabel: 'Corrosive Acid Pool + Extra Crates',
        targetWins: 8,
        rewardScrap: 850,
        rewardSkillPoints: 3,
        badgeTitle: 'Scrapyard Warlord',
        endsAt: '2026-12-14T00:00:00Z',
      },
      {
        id: 's5_caldera_inferno',
        seasonName: 'Season 05 · Aetheris Ascension',
        title: 'Magma Caldera Siege',
        description: 'Conquer erupting thermal vents and quadruple saws in the Magma Caldera for 10 wins.',
        arenaId: 'volcano_caldera',
        modifierLabel: 'Erupting Lava Vents · Quad Saws',
        targetWins: 10,
        rewardScrap: 1000,
        rewardSkillPoints: 4,
        badgeTitle: 'Caldera Warlord',
        endsAt: '2026-12-18T00:00:00Z',
      },
      {
        id: 's5_cyber_overdrive',
        seasonName: 'Season 05 · Aetheris Ascension',
        title: 'Neon Cyber Grid Grand Prix',
        description: 'Dominate the high-grip synthwave circuit and reach 12 career arena victories.',
        arenaId: 'cyber_grid',
        modifierLabel: 'High Grip · +35% Energy · Rotors',
        targetWins: 12,
        rewardScrap: 1250,
        rewardSkillPoints: 5,
        badgeTitle: 'Aetheris Grand Champion',
        endsAt: '2026-12-25T00:00:00Z',
      },
    ],
  };
}

function loadStore(): PersistentStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      return JSON.parse(raw) as PersistentStore;
    }
  } catch {
    // Fallback to fresh seed
  }
  const initial = seedStore();
  saveStore(initial);
  return initial;
}

function saveStore(store: PersistentStore) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
  } catch {
    // Ignore write failure in read-only edge envs
  }
}

const store = loadStore();
if (!Array.isArray(store.pvp)) store.pvp = [];
if (!store.accounts || typeof store.accounts !== 'object') store.accounts = {};
if (!store.pilots || typeof store.pilots !== 'object') store.pilots = {};
if (!store.usernames || typeof store.usernames !== 'object') store.usernames = {};
if (!store.accessCodes || typeof store.accessCodes !== 'object') store.accessCodes = {};
if (!store.connections || typeof store.connections !== 'object') store.connections = {};
if (!store.teams || typeof store.teams !== 'object') store.teams = {};

// Live PvP ladder: Elo between real pilots, recorded by the server when a room finishes
function pvpBoard(): PvpRecord[] {
  return [...(store.pvp ?? [])]
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins)
    .slice(0, 50);
}

function getPvpRecord(id: string, name: string, clanTag: string, botName: string): PvpRecord {
  let rec = store.pvp!.find((r) => r.id === id);
  if (!rec) {
    rec = {
      id,
      name,
      clanTag,
      botName,
      rating: 1200,
      wins: 0,
      losses: 0,
      draws: 0,
      kos: 0,
      streak: 0,
      bestStreak: 0,
      lastMatchAt: new Date().toISOString(),
    };
    store.pvp!.push(rec);
  }
  rec.name = name.slice(0, 24);
  rec.clanTag = clanTag.slice(0, 5).toUpperCase();
  rec.botName = botName.slice(0, 24);
  return rec;
}

function recordRoomResult(room: ArenaRoom): PvpMatchResult[] {
  const snap = room.snapshot;
  if (!snap) return [];
  const humans =
    room.participants ??
    Array.from(room.players.values()).map((p) => ({ id: p.id, name: p.name, clanTag: p.clanTag, botName: p.config.name }));
  const ranked = humans.length >= 2;
  const outcomeFor = (id: string): 'win' | 'loss' | 'draw' => {
    const bot = snap.bots.find((b) => b.id === id);
    if (snap.winnerId) return snap.winnerId === id ? 'win' : 'loss';
    if (snap.winningTeam !== undefined && snap.winningTeam !== null && bot) {
      return bot.team === snap.winningTeam ? 'win' : 'loss';
    }
    return 'draw';
  };
  const recs = humans.map((h) => ({
    h,
    rec: getPvpRecord(h.id, h.name, h.clanTag, h.botName),
    outcome: outcomeFor(h.id),
    bot: snap.bots.find((b) => b.id === h.id),
  }));
  const deltas = new Map<string, number>();
  if (ranked) {
    // Pairwise Elo across every pair of real pilots in the room
    for (let i = 0; i < recs.length; i++) {
      for (let j = i + 1; j < recs.length; j++) {
        const a = recs[i];
        const b = recs[j];
        const scoreA =
          a.outcome === b.outcome
            ? 0.5
            : a.outcome === 'win' || (a.outcome === 'draw' && b.outcome === 'loss')
              ? 1
              : 0;
        const expectedA = 1 / (1 + Math.pow(10, (b.rec.rating - a.rec.rating) / 400));
        const k = 32 / Math.max(1, recs.length - 1);
        const d = k * (scoreA - expectedA);
        deltas.set(a.h.id, (deltas.get(a.h.id) ?? 0) + d);
        deltas.set(b.h.id, (deltas.get(b.h.id) ?? 0) - d);
      }
    }
  }
  const results: PvpMatchResult[] = [];
  for (const r of recs) {
    const delta = Math.round(deltas.get(r.h.id) ?? 0);
    if (ranked) {
      r.rec.rating = Math.max(100, r.rec.rating + delta);
      if (r.outcome === 'win') {
        r.rec.wins += 1;
        r.rec.streak = Math.max(1, r.rec.streak + 1);
        r.rec.bestStreak = Math.max(r.rec.bestStreak, r.rec.streak);
      } else if (r.outcome === 'loss') {
        r.rec.losses += 1;
        r.rec.streak = Math.min(-1, r.rec.streak - 1);
      } else {
        r.rec.draws += 1;
        r.rec.streak = 0;
      }
      r.rec.kos += r.bot?.kos ?? 0;
      r.rec.lastMatchAt = new Date().toISOString();
    }
    results.push({ playerId: r.h.id, outcome: r.outcome, ratingDelta: ranked ? delta : 0, record: { ...r.rec }, ranked });
  }
  if (ranked) saveStore(store);
  return results;
}

// Presence: who is connected and what they are doing
const clientIdentity = new Map<WebSocket, { id: string; name: string; clanTag: string }>();
let presenceTimer: NodeJS.Timeout | null = null;
let wssRef: WebSocketServer | null = null;

function buildPresence(): OnlinePresence {
  const pilots: OnlinePresence['pilots'] = [];
  clientIdentity.forEach((ident, ws) => {
    const link = clientRoomMap.get(ws);
    const room = link ? rooms.get(link.roomId) : undefined;
    pilots.push({
      ...ident,
      status: room ? (room.snapshot ? 'fighting' : 'searching') : 'idle',
    });
  });
  return {
    online: wssRef ? wssRef.clients.size : pilots.length,
    searching: pilots.filter((p) => p.status === 'searching').length,
    fighting: pilots.filter((p) => p.status === 'fighting').length,
    pilots: pilots.slice(0, 40),
  };
}

function schedulePresence() {
  if (presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    broadcastAll({ type: 'presence', presence: buildPresence(), rooms: openRoomSummaries() });
  }, 400);
}

function broadcastAll(payload: unknown) {
  if (!wssRef) return;
  const encoded = JSON.stringify(payload);
  wssRef.clients.forEach((c) => {
    if (c.readyState === WebSocket.OPEN) c.send(encoded);
  });
}

function openRoomSummaries() {
  return Array.from(rooms.values())
    .filter((r) => !r.snapshot)
    .map(serializeRoomSummary);
}

// Multiplayer Room Management
interface RoomPlayer {
  id: string;
  name: string;
  clanTag: string;
  config: BotConfig;
  skills: SkillTree;
  ws: WebSocket;
  input: PlayerInputState;
}

interface ArenaRoom {
  id: string;
  mode: 'duel_1v1' | 'brawl_4bot';
  arenaId: ArenaId;
  layout?: ArenaLayoutId;
  rules?: ArenaRules;
  customArena?: CustomArenaSpec | null;
  durationSeconds: number;
  maxHumans: number;
  players: Map<string, RoomPlayer>;
  snapshot: ArenaSnapshot | null;
  interval: NodeJS.Timeout | null;
  createdAt: number;
  /** Real pilots locked in when the fight started (leavers still count). */
  participants?: Array<{ id: string; name: string; clanTag: string; botName: string }>;
}

const rooms = new Map<string, ArenaRoom>();
const clientRoomMap = new Map<WebSocket, { roomId: string; playerId: string }>();

function serializeRoomSummary(room: ArenaRoom) {
  return {
    id: room.id,
    mode: room.mode,
    arenaId: room.arenaId,
    playerCount: room.players.size,
    maxPlayers: room.maxHumans,
    inProgress: Boolean(room.snapshot),
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      clanTag: p.clanTag,
      botName: p.config.name,
    })),
  };
}

function broadcastRoom(room: ArenaRoom, payload: unknown) {
  const encoded = JSON.stringify(payload);
  room.players.forEach((p) => {
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(encoded);
    }
  });
}

function startRoomMatch(room: ArenaRoom) {
  if (room.snapshot) return;
  const roster: BotRosterTemplate[] = [];
  let teamIdx = 0;
  room.players.forEach((p) => {
    roster.push({
      id: p.id,
      name: p.name,
      clanTag: p.clanTag,
      config: p.config,
      skills: p.skills,
      isBot: false,
      team: teamIdx++,
    });
  });

  // Fill remaining slots up to target capacity with server-authoritative tiered AI bots
  const targetTotal = room.mode === 'duel_1v1' ? 2 : 4;
  let aiIdx = 0;
  while (roster.length < targetTotal) {
    const preset = AI_RIVAL_PRESETS[(aiIdx + 1) % AI_RIVAL_PRESETS.length];
    roster.push({
      id: `srv_ai_${room.id}_${aiIdx}`,
      name: preset.config.name,
      clanTag: preset.clanTag,
      botLevel: preset.botLevel,
      weightClassOverride: preset.weightClass,
      scaleOverride: preset.scale,
      hpMult: preset.hpMult,
      speedMult: preset.speedMult,
      dmgMult: preset.dmgMult,
      config: preset.config,
      skills: { ...DEFAULT_SKILLS, chassisReinforcement: 2, weaponTorque: 2 },
      isBot: true,
      team: teamIdx++,
    });
    aiIdx++;
  }

  room.snapshot = createInitialSnapshot('multiplayer', room.arenaId, roster, room.durationSeconds, {
    layout: room.layout,
    rules: room.rules,
    customArena: room.customArena ?? null,
  });
  room.participants = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    clanTag: p.clanTag,
    botName: p.config.name,
  }));
  schedulePresence();
  broadcastRoom(room, {
    type: 'match:started',
    roomId: room.id,
    snapshot: room.snapshot,
  });

  const dt = 1 / 30;
  room.interval = setInterval(() => {
    if (!room.snapshot) return;
    const inputs: Record<string, PlayerInputState> = {};
    room.players.forEach((p) => {
      inputs[p.id] = p.input;
    });
    stepArenaPhysics(room.snapshot, inputs, dt, 0.85);
    broadcastRoom(room, {
      type: 'match:snapshot',
      roomId: room.id,
      snapshot: room.snapshot,
    });

    if (room.snapshot.phase === 'finished') {
      if (room.interval) {
        clearInterval(room.interval);
        room.interval = null;
      }
      const results = recordRoomResult(room);
      broadcastRoom(room, { type: 'match:result', roomId: room.id, results });
      if (results.some((r) => r.ranked)) broadcastAll({ type: 'pvp:board', board: pvpBoard() });
      schedulePresence();
      setTimeout(() => {
        rooms.delete(room.id);
      }, 6000);
    }
  }, 33);
}

function removePlayerFromRoom(ws: WebSocket) {
  const link = clientRoomMap.get(ws);
  if (!link) return;
  clientRoomMap.delete(ws);

  const room = rooms.get(link.roomId);
  if (!room) return;
  room.players.delete(link.playerId);

  // Leaving a live fight is a forfeit: the bot powers down and counts as knocked out
  if (room.snapshot && room.snapshot.phase !== 'finished') {
    const bot = room.snapshot.bots.find((b) => b.id === link.playerId);
    if (bot && !bot.isDead) {
      bot.hp = 0;
      bot.isDead = true;
    }
  }

  if (room.players.size === 0) {
    if (room.interval) clearInterval(room.interval);
    rooms.delete(room.id);
  } else {
    broadcastRoom(room, {
      type: 'room:lobby',
      room: serializeRoomSummary(room),
    });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  const tryCreateGenAiClient = (): GoogleGenAI | null => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return null;
    }
    return new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  };

  interface MediaHistoryRecord {
    id: number;
    kind: string;
    title: string;
    prompt: string;
    modelUsed: string;
    createdAt: string;
  }
  const mediaHistoryStore: MediaHistoryRecord[] = [];
  let mediaIdSeq = 1;
  const recordMediaHistory = (kind: string, title: string, prompt: string, modelUsed: string) => {
    mediaHistoryStore.unshift({
      id: mediaIdSeq++,
      kind,
      title: title.slice(0, 64),
      prompt: prompt.slice(0, 240),
      modelUsed,
      createdAt: new Date().toISOString(),
    });
    if (mediaHistoryStore.length > 30) mediaHistoryStore.pop();
  };

  app.get('/api/ai/status', (_req, res) => {
    const configured = Boolean(process.env.GEMINI_API_KEY);
    res.json({
      aiConfigured: configured,
      billingRequired: false,
      mode: configured ? 'hybrid_free' : 'zero_billing_local',
    });
  });

  app.get('/api/ai/history', (_req, res) => {
    res.json({ items: mediaHistoryStore, history: mediaHistoryStore });
  });

  const synthesizeArenaAnthemWav = (prompt: string, mode: 'clip' | 'full') => {
    const lower = prompt.toLowerCase();
    const isCyber = /cyber|dubstep|wobble|synth|neon|electro|techno/.test(lower);
    const isOrchestral = /symphonic|orchestr|colosseum|choir|epic|brass/.test(lower);
    const bpmMatch = prompt.match(/(\d{2,3})\s*bpm/i);
    const bpm = bpmMatch ? Math.max(95, Math.min(180, Number(bpmMatch[1]))) : isCyber ? 140 : isOrchestral ? 128 : 148;

    const sampleRate = 22050;
    const durationSec = mode === 'full' ? 28 : 16;
    const totalSamples = sampleRate * durationSec;
    const pcm = Buffer.alloc(totalSamples * 2);

    const stepSec = 60 / bpm / 4; // 16th-note step
    const bassScale = isOrchestral
      ? [55, 55, 65.41, 73.42, 82.41, 73.42, 65.41, 61.74]
      : isCyber
        ? [49, 49, 58.27, 65.41, 73.42, 49, 87.31, 65.41]
        : [55, 55, 61.74, 65.41, 55, 73.42, 82.41, 65.41];
    const leadPattern = isOrchestral
      ? [220, 0, 261.63, 293.66, 329.63, 0, 392, 329.63, 293.66, 0, 261.63, 246.94, 220, 261.63, 293.66, 0]
      : isCyber
        ? [196, 196, 0, 293.66, 233.08, 0, 349.23, 293.66, 196, 0, 261.63, 233.08, 196, 392, 349.23, 293.66]
        : [220, 0, 220, 261.63, 220, 293.66, 329.63, 0, 220, 0, 246.94, 261.63, 293.66, 261.63, 246.94, 196];

    let noiseSeed = 1337;
    const nextNoise = () => {
      noiseSeed = (noiseSeed * 1664525 + 1013904223) >>> 0;
      return (noiseSeed / 0xffffffff) * 2 - 1;
    };

    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      const stepIdx = Math.floor(t / stepSec);
      const stepPos = (t % stepSec) / stepSec;
      const barStep = stepIdx % 16;
      const barNum = Math.floor(stepIdx / 16);

      // Kick on 0, 4, 8, 12 (+ double-kick on 14 for metal/industrial)
      const isKick = barStep % 4 === 0 || (!isOrchestral && barStep === 14);
      let kick = 0;
      if (isKick && stepPos < 0.85) {
        const kt = stepPos * stepSec;
        const kFreq = 135 * Math.exp(-kt * 24) + 46;
        kick = Math.sin(2 * Math.PI * kFreq * kt) * Math.exp(-kt * 13) * 0.55;
      }

      // Snare / metallic anvil hit on 4 & 12
      const isSnare = barStep === 4 || barStep === 12;
      let snare = 0;
      if (isSnare && stepPos < 0.9) {
        const st = stepPos * stepSec;
        const clang = Math.sin(2 * Math.PI * 310 * st) * 0.35 + Math.sin(2 * Math.PI * 468 * st) * 0.25;
        snare = (nextNoise() * 0.55 + clang) * Math.exp(-st * 18) * 0.4;
      }

      // Crisp hi-hat on odd 8ths
      let hat = 0;
      if (barStep % 2 === 1) {
        const ht = stepPos * stepSec;
        hat = nextNoise() * Math.exp(-ht * 55) * 0.12;
      }

      // Bassline wave
      const bassFreq = bassScale[(Math.floor(stepIdx / 4) + barNum) % bassScale.length];
      const bassEnv = stepIdx % 2 === 0 ? Math.exp(-stepPos * 1.8) : 0.75;
      const bassSaw = ((t * bassFreq) % 1) * 2 - 1;
      const bassSub = Math.sin(2 * Math.PI * bassFreq * t);
      const wobble = isCyber ? 0.55 + 0.45 * Math.sin(2 * Math.PI * (bpm / 30) * t) : 1;
      const bass = (bassSaw * 0.42 * wobble + bassSub * 0.58) * bassEnv * 0.32;

      // Lead / Brass riff (enters after 2 bars or active immediately on clip)
      let lead = 0;
      const leadFreq = leadPattern[barStep];
      if (leadFreq > 0 && (mode === 'clip' || barNum >= 1)) {
        const lt = stepPos * stepSec;
        const env = Math.exp(-lt * (isOrchestral ? 4 : 7));
        const sq = Math.sin(2 * Math.PI * leadFreq * t) >= 0 ? 1 : -1;
        const fifth = Math.sin(2 * Math.PI * leadFreq * 1.5 * t);
        lead = (sq * 0.45 + fifth * 0.35 + Math.sin(2 * Math.PI * leadFreq * t) * 0.35) * env * 0.22;
      }

      // Fade in/out cleanly
      const fadeIn = Math.min(1, t / 0.15);
      const fadeOut = Math.min(1, (durationSec - t) / 0.6);
      const sample = Math.tanh((kick + snare + hat + bass + lead) * fadeIn * fadeOut * 1.15);
      pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), i * 2);
    }

    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcm.length, 40);

    const wavBuf = Buffer.concat([header, pcm]);
    const styleLabel = isCyber ? 'Cyberpunk Bass Synth' : isOrchestral ? 'Symphonic Colosseum Brass' : 'Industrial Metal Forge';
    return {
      audioDataUrl: `data:audio/wav;base64,${wavBuf.toString('base64')}`,
      lyrics: `[${styleLabel} • ${bpm} BPM • ${durationSec}s Loop]\nArrangement: Kick/Anvil percussion, sub-bass drive, and arena lead riff synthesized locally with zero billing required.`,
      model: 'aetheris-local-synth',
    };
  };

  // Zero-Billing Built-In Arena Anthem Synthesizer
  app.post('/api/ai/music', async (req, res) => {
    const { prompt, mode, title } = (req.body || {}) as {
      prompt?: string;
      mode?: 'clip' | 'full';
      title?: string;
    };
    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) {
      res.status(400).json({ error: 'Music prompt is required.' });
      return;
    }
    const trackTitle = String(title || 'Custom Arena Anthem').trim().slice(0, 60);
    const synth = synthesizeArenaAnthemWav(cleanPrompt, mode === 'full' ? 'full' : 'clip');
    recordMediaHistory('music', trackTitle, cleanPrompt, synth.model);
    res.json({
      audioDataUrl: synth.audioDataUrl,
      lyrics: synth.lyrics,
      model: synth.model,
      title: trackTitle,
    });
  });

  // Zero-Billing Technical Blueprint & Concept Card Renderer
  app.post('/api/ai/image', async (req, res) => {
    const {
      prompt,
      aspectRatio = '16:9',
      title = 'Bot Concept Art',
    } = (req.body || {}) as {
      prompt?: string;
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
      title?: string;
    };

    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) {
      res.status(400).json({ error: 'Image prompt is required.' });
      return;
    }

    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const dims: Record<string, [number, number]> = {
      '1:1': [800, 800],
      '16:9': [960, 540],
      '9:16': [540, 960],
      '4:3': [800, 600],
      '3:4': [600, 800],
    };
    const [w, h] = dims[aspectRatio] || [960, 540];
    const safeTitle = esc(String(title).slice(0, 40));
    const safePrompt = esc(cleanPrompt.slice(0, 92));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0b1017"/>
          <stop offset="55%" stop-color="#131c29"/>
          <stop offset="100%" stop-color="#1c140d"/>
        </linearGradient>
        <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1e293b" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <rect width="${w}" height="${h}" fill="url(#grid)" opacity="0.65"/>
      <rect x="24" y="24" width="${w - 48}" height="${h - 48}" rx="16" fill="none" stroke="#f59e0b" stroke-opacity="0.45" stroke-width="2"/>
      <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) * 0.25}" fill="none" stroke="#38bdf8" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="10 6"/>
      <polygon points="${w / 2},${h / 2 - 85} ${w / 2 + 115},${h / 2 + 45} ${w / 2 - 115},${h / 2 + 45}" fill="#1e293b" stroke="#f59e0b" stroke-width="4"/>
      <circle cx="${w / 2}" cy="${h / 2 - 8}" r="36" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>
      <text x="44" y="64" fill="#f59e0b" font-family="monospace" font-size="18" font-weight="bold">${safeTitle}</text>
      <text x="44" y="${h - 44}" fill="#cbd5e1" font-family="sans-serif" font-size="14">${safePrompt}</text>
    </svg>`;
    const imageUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    const model = 'aetheris-blueprint-renderer';
    recordMediaHistory('image', String(title), cleanPrompt, model);
    res.json({
      imageUrl,
      text: 'Rendered locally with the built-in zero-billing studio engine.',
      model,
    });
  });

  // Zero-Billing Highlight Reel Metadata & History Endpoint (canvas WebM rendered in browser)
  app.post('/api/ai/video', async (req, res) => {
    const {
      prompt,
      aspectRatio = '16:9',
      duration = '5s',
      title = 'Combat Highlight Video',
    } = (req.body || {}) as {
      prompt?: string;
      aspectRatio?: '16:9' | '9:16';
      duration?: '5s' | '10s';
      title?: string;
    };

    const cleanPrompt =
      String(prompt || '').trim() ||
      'Dynamic combat robot spinning its weapon on the steel arena floor with sparks flying.';

    recordMediaHistory('video', String(title), cleanPrompt, 'aetheris-canvas-reel');
    res.json({
      mode: 'client_canvas_reel',
      prompt: cleanPrompt,
      aspectRatio,
      duration,
    });
  });

  const buildLocalCombatIntel = (query: string) => {
    const q = query.toLowerCase();
    const sections: string[] = [];
    if (/(armor|ar500|titanium|uhmw|steel|plate|thickness)/.test(q)) {
      sections.push(
        'Armor Metallurgy Comparison (250lb Heavyweight Class):\n' +
          '• AR500 Steel (500 BHN): Extreme impact and abrasion resistance for vertical/horizontal spinner shields. Typical thickness: 3/16" to 3/8" (4.7–9.5 mm) sloped at 30–45°.\n' +
          '• Grade 5 Titanium (Ti-6Al-4V): ~43% lighter than steel with high yield strength (~880 MPa). Best for forks, wedges, and shock-mounted side skirts (1/4" to 3/8").\n' +
          '• UHMW-PE: Ultra-high impact absorption and low friction; absorbs big hits without brittle cracking. Ideal at 1/2" to 1" for back plates, wheel guards, and sacrificial bumpers.',
      );
    }
    if (/(spinner|flipper|tip speed|kinetic|hammer|weapon|energy|rpm)/.test(q)) {
      sections.push(
        'Weapon Physics & Tip Speed Guidelines:\n' +
          '• Tip Speed Cap: Major tournaments cap spinning weapon tip speed at 250 mph (~111.8 m/s). Increasing diameter lets you lower RPM while keeping maximum tip velocity.\n' +
          '• Kinetic Energy Formula: E = 0.5 × I × ω². Concentrating mass near the outer rim (bar/disk flywheel) maximizes stored Joules per pound.\n' +
          '• Flippers vs Spinners: Pneumatic/hydraulic flippers excel at ring-outs and flipping unbalanced vertical spinners; vertical disks deliver massive uppercuts into opponent baseplates.',
      );
    }
    if (/(rule|lipo|battery|active|motor|brushless|esc|vesc|drive)/.test(q)) {
      sections.push(
        'Powertrain, LiPo & Active Weapon Rules:\n' +
          '• Active Weapon Requirement: Bots must field an independently powered active weapon (spinner, lifter, flipper, hammer, or crusher) rather than pure wedge bricks.\n' +
          '• LiPo Safety: 6S–12S packs rated at 40C–70C paired with VESC or high-current brushless ESCs prevent voltage sag on rapid weapon spin-up.',
      );
    }
    if (sections.length === 0) {
      sections.push(
        'Combat Robotics Engineering Summary:\n' +
          '• Balance chassis center of gravity low and slightly forward over your drive wheels so wedges keep ground bite.\n' +
          '• Shock-mount electronics (receiver, ESCs, LiPo cells) inside high-density foam or TPU cradles to survive 50G+ weapon impacts.\n' +
          '• Match your armor profile to opponent threats: sloped AR500 steel against horizontal bars, hinged Ti forks against wedges.',
      );
    }
    return {
      text: sections.join('\n\n'),
      sources: [
        { uri: 'https://battlebots.com/rules/', title: 'Heavyweight Combat Robotics Rules & Tip Speed Reference' },
        { uri: 'https://www.riobotz.com/tutorials', title: 'RioBotz Combat Robot Tutorial (Armor & Weapon Design)' },
      ],
    };
  };

  // Combat Robotics Engineering Intel (optional free-tier Gemini with instant zero-billing local knowledge fallback)
  app.post('/api/ai/search-intel', async (req, res) => {
    const { query } = (req.body || {}) as { query?: string };
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    const ai = tryCreateGenAiClient();
    if (ai) {
      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: cleanQuery,
          system_instruction:
            'You are the Chief Combat Robotics Engineer for ForgeClash. Provide concise, accurate mechanical engineering and combat robotics insights.',
          tools: [{ type: 'google_search' }],
          store: false,
        });
        const typedInteraction = interaction as unknown as {
          output_text?: string;
          outputs?: Array<{ type?: string; text?: string }>;
        };
        let text = typedInteraction.output_text || '';
        if (!text && Array.isArray(typedInteraction.outputs)) {
          for (const out of typedInteraction.outputs) {
            if (out.type === 'text' && out.text) {
              text += out.text;
            }
          }
        }
        if (text.trim()) {
          res.json({
            text: text.trim(),
            sources: [],
          });
          return;
        }
      } catch {
        // Fall through cleanly to local zero-billing engineering intel
      }
    }

    res.json(buildLocalCombatIntel(cleanQuery));
  });

  // Zero-Billing Robotics & Fabrication Scouting
  app.post('/api/ai/maps-scouting', async (req, res) => {
    const { query, lat, lng } = (req.body || {}) as {
      query?: string;
      lat?: number;
      lng?: number;
    };
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) {
      res.status(400).json({ error: 'Maps query is required.' });
      return;
    }

    const hasCoords =
      typeof lat === 'number' && typeof lng === 'number' && !Number.isNaN(lat) && !Number.isNaN(lng);
    const encodedQuery = encodeURIComponent(cleanQuery);
    const coordSuffix = hasCoords ? `/@${lat},${lng},12z` : '';

    res.json({
      text:
        (hasCoords
          ? `Prepared zero-billing scouting links centered near (${lat}, ${lng}) for "${cleanQuery}".\n\n`
          : `Prepared zero-billing scouting links for "${cleanQuery}".\n\n`) +
        'Tip: Look for waterjet / laser-cutting metal shops for AR500 plates, local makerspaces with 3-axis CNC mills & TIG welders, and regional combat robotics leagues (NHRL, Robot Ruckus, Maker Faire).',
      places: [
        {
          uri: `https://www.google.com/maps/search/${encodedQuery}${coordSuffix}`,
          title: `Search Google Maps: ${cleanQuery.slice(0, 48)}`,
          reviews: ['Direct map search link — no Cloud Billing or API quota required.'],
        },
        {
          uri: `https://www.openstreetmap.org/search?query=${encodedQuery}`,
          title: `Search OpenStreetMap: ${cleanQuery.slice(0, 48)}`,
          reviews: ['Open community map search for fabrication shops, makerspaces, and venues.'],
        },
        {
          uri: 'https://www.robotcombatevents.com/',
          title: 'Robot Combat Events Global Directory',
          reviews: ['Find active antweight, beetleweight, and heavyweight bot combat tournaments.'],
        },
      ],
    });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json({
      leaderboard: store.leaderboard.slice(0, 25),
      pvpBoard: pvpBoard(),
      presence: buildPresence(),
      clans: store.clans,
      seasonalEvents: store.seasonalEvents,
      activeRooms: Array.from(rooms.values())
        .filter((r) => !r.snapshot)
        .map(serializeRoomSummary),
    });
  });

  app.get('/api/pvp', (_req, res) => {
    res.json({ board: pvpBoard(), presence: buildPresence() });
  });

  const normalizeAccessCodeKey = (raw: string): string =>
    raw.trim().toUpperCase().replace(/\s+/g, '');

  const generateUniqueAccessCode = (): string => {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let attempt = 0; attempt < 50; attempt++) {
      let partA = '';
      let partB = '';
      for (let i = 0; i < 4; i++) {
        partA += alphabet[Math.floor(Math.random() * alphabet.length)];
        partB += alphabet[Math.floor(Math.random() * alphabet.length)];
      }
      const candidate = `AETH-${partA}-${partB}`;
      if (!store.accessCodes?.[candidate]) {
        return candidate;
      }
    }
    return `AETH-${Date.now().toString(36).toUpperCase()}`;
  };

  const ensureAdminMasterAccount = (starterTemplate?: Partial<PlayerProfile>): PlayerProfile => {
    const adminUid = 'admin_the_architect';
    const existing = store.accounts?.[adminUid];
    const base: PlayerProfile = existing ?? {
      id: adminUid,
      email: 'aisystemsarchitect@gmail.com',
      callsign: 'The_Architect',
      usernameClaimed: true,
      accessCode: '9822',
      pilotTitle: 'Grand Architect · Supreme Admin',
      clanId: 'clan_aether',
      clanTag: 'AETH',
      teamId: null,
      teamName: null,
      rating: 2400,
      level: 50,
      xp: 50000,
      coins: 99999,
      scrap: 99999,
      skillPoints: 50,
      wins: 50,
      losses: 0,
      kos: 40,
      gauntletStage: 10,
      claimedEvents: [],
      botConfig: starterTemplate?.botConfig ?? { ...DEFAULT_BOT_CONFIG, name: 'Architect Prime' },
      savedLoadouts: starterTemplate?.savedLoadouts ?? [{ ...DEFAULT_BOT_CONFIG, name: 'Architect Prime' }],
      customGarageBots: starterTemplate?.customGarageBots ?? [],
      activeLoadoutSlot: 0,
      selectedWingmanIndex: 0,
      skills: {
        chassisReinforcement: 5,
        weaponTorque: 5,
        gyroStabilizer: 5,
        kineticArmor: 5,
        batteryCore: 5,
        coolingSystem: 5,
        naniteRepair: 5,
        overclockCore: 5,
      },
      batteryMode: 'balanced',
      muted: false,
      commentaryMuted: true,
      commentaryDefaultOffApplied: true,
      masterVolume: 0.85,
      musicVolume: 0.65,
      sfxVolume: 0.85,
      crowdVolume: 0.7,
      commentaryVolume: 0.9,
      traditionalMode: false,
      touchControlsMode: 'auto',
      controlScheme: 'wasd_drive',
      deviceLayoutMode: 'auto',
      ownedParts: [],
      unlockedArenas: [],
      partUpgrades: {},
      campaignStars: {},
      arenaWins: {},
      bestSurvivalWave: 25,
      isAdmin: true,
    };

    const unlocked = applyAdminFullUnlock({
      ...base,
      id: adminUid,
      callsign: 'The_Architect',
      accessCode: '9822',
      isAdmin: true,
      usernameClaimed: true,
    });

    store.accounts![adminUid] = unlocked;
    store.usernames!['the_architect'] = {
      uid: adminUid,
      username: 'The_Architect',
      updatedAt: Date.now(),
    };
    store.accessCodes!['9822'] = adminUid;
    store.accessCodes!['ARCH-9822'] = adminUid;
    const stats = computeBotStats(unlocked.botConfig, unlocked.skills, unlocked.partUpgrades);
    store.pilots![adminUid] = {
      uid: adminUid,
      username: 'The_Architect',
      usernameLower: 'the_architect',
      pilotTitle: unlocked.pilotTitle,
      clanId: unlocked.clanId ?? 'clan_aether',
      clanTag: unlocked.clanTag || 'AETH',
      teamId: unlocked.teamId ?? null,
      teamName: unlocked.teamName ?? null,
      level: unlocked.level,
      rating: unlocked.rating,
      wins: unlocked.wins,
      losses: unlocked.losses,
      kos: unlocked.kos,
      powerScore: Math.round(stats.powerScore),
      botName: unlocked.botConfig.name || 'Architect Prime',
      primaryWeapon: getBotWeapons(unlocked.botConfig)[0] ?? 'railgun',
      primaryArmor: unlocked.botConfig.armor ?? 'aetherium',
      isOnline: true,
      isPublic: true,
      status: 'garage',
      lastSeenAt: Date.now(),
    };
    saveStore(store);
    return unlocked;
  };

  app.post('/api/admin/verify', (req, res) => {
    const code = String((req.body as { code?: string })?.code || '').trim();
    const ok = isAdminIdentifier(code);
    res.json({ valid: ok, verified: ok, isAdmin: ok });
  });

  app.post('/api/cloud/code-auth/register', (req, res) => {
    const { username, starterProfile, pilotEntry } = (req.body || {}) as {
      username?: string;
      starterProfile?: PlayerProfile;
      pilotEntry?: PilotDirectoryEntry;
    };
    const raw = String(username || '').trim();
    if (!raw) {
      res.status(400).json({ ok: false, error: 'Please enter a username.' });
      return;
    }

    // Check if the input is an Admin identifier (9822, The Architect, aistystemsarchitect@gmail.com, etc.)
    if (isAdminIdentifier(raw)) {
      const adminProfile = ensureAdminMasterAccount(starterProfile);
      res.json({
        ok: true,
        uid: adminProfile.id,
        code: '9822',
        isAdmin: true,
        profile: adminProfile,
      });
      return;
    }

    const display = raw.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24);
    const lowerKey = display.toLowerCase();
    if (lowerKey.length < 3) {
      res.json({
        ok: false,
        error: 'Username must be 3–24 characters using letters, numbers, or underscores.',
      });
      return;
    }

    const existingReservation = store.usernames?.[lowerKey];
    if (existingReservation) {
      res.json({
        ok: false,
        error: `Username "${display}" is already taken. Enter your login code in "Login with Code" or pick another username.`,
      });
      return;
    }

    const uid = `pilot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const code = generateUniqueAccessCode();
    const codeKey = normalizeAccessCodeKey(code);

    const newProfile: PlayerProfile = {
      ...(starterProfile ?? ({} as PlayerProfile)),
      id: uid,
      callsign: display,
      usernameClaimed: true,
      accessCode: code,
      isAdmin: false,
    };

    store.accounts![uid] = newProfile;
    store.usernames![lowerKey] = {
      uid,
      username: display,
      updatedAt: Date.now(),
    };
    store.accessCodes![codeKey] = uid;

    const stats = computeBotStats(newProfile.botConfig, newProfile.skills, newProfile.partUpgrades);
    store.pilots![uid] = {
      ...(pilotEntry ?? {}),
      uid,
      username: display,
      usernameLower: lowerKey,
      pilotTitle: newProfile.pilotTitle ?? 'Aetheris Initiate',
      clanId: newProfile.clanId ?? 'clan_aether',
      clanTag: newProfile.clanTag || 'AETH',
      teamId: newProfile.teamId ?? null,
      teamName: newProfile.teamName ?? null,
      level: newProfile.level || 1,
      rating: newProfile.rating || 1200,
      wins: newProfile.wins || 0,
      losses: newProfile.losses || 0,
      kos: newProfile.kos || 0,
      powerScore: Math.round(stats.powerScore),
      botName: newProfile.botConfig?.name || 'Aetheris MK-I',
      primaryWeapon: getBotWeapons(newProfile.botConfig)[0] ?? 'vspinner',
      primaryArmor: newProfile.botConfig?.armor ?? 'titanium',
      isOnline: true,
      isPublic: true,
      status: 'garage',
      lastSeenAt: Date.now(),
    };

    saveStore(store);
    res.json({
      ok: true,
      uid,
      code,
      isAdmin: false,
      profile: newProfile,
    });
  });

  app.post('/api/cloud/code-auth/login', (req, res) => {
    const { code, starterProfile } = (req.body || {}) as {
      code?: string;
      starterProfile?: Partial<PlayerProfile>;
    };
    const raw = String(code || '').trim();
    if (!raw) {
      res.status(400).json({ ok: false, error: 'Please enter your access code.' });
      return;
    }

    if (isAdminIdentifier(raw)) {
      const adminProfile = ensureAdminMasterAccount(starterProfile);
      res.json({
        ok: true,
        uid: adminProfile.id,
        code: '9822',
        isAdmin: true,
        profile: adminProfile,
      });
      return;
    }

    const codeKey = normalizeAccessCodeKey(raw);
    let targetUid = store.accessCodes?.[codeKey];

    // Also allow matching without dashes if the user typed the code without hyphens
    if (!targetUid) {
      const strippedInput = codeKey.replace(/-/g, '');
      for (const [savedCode, uidVal] of Object.entries(store.accessCodes ?? {})) {
        if (savedCode.replace(/-/g, '') === strippedInput) {
          targetUid = uidVal;
          break;
        }
      }
    }

    // Also check accounts directly in case accessCode was stored on account
    if (!targetUid) {
      for (const [uidVal, acc] of Object.entries(store.accounts ?? {})) {
        if (
          acc.accessCode &&
          normalizeAccessCodeKey(acc.accessCode).replace(/-/g, '') === codeKey.replace(/-/g, '')
        ) {
          targetUid = uidVal;
          break;
        }
      }
    }

    if (!targetUid || !store.accounts?.[targetUid]) {
      res.json({
        ok: false,
        error: 'Access code not found. Check your code and try again, or create a new username.',
      });
      return;
    }

    const account = store.accounts[targetUid];
    const hydrated: PlayerProfile =
      account.isAdmin || isAdminIdentifier(account.callsign) || isAdminIdentifier(account.email)
        ? applyAdminFullUnlock(account)
        : {
            ...account,
            usernameClaimed: true,
          };

    store.accounts[targetUid] = hydrated;
    if (store.pilots?.[targetUid]) {
      store.pilots[targetUid].isOnline = true;
      store.pilots[targetUid].status = 'garage';
      store.pilots[targetUid].lastSeenAt = Date.now();
    }
    saveStore(store);

    res.json({
      ok: true,
      uid: targetUid,
      code: hydrated.accessCode || raw,
      isAdmin: Boolean(hydrated.isAdmin),
      profile: hydrated,
    });
  });

  // Persistent Cloud Account, Username, Pilot Directory, Connections, Teams & Clans API
  app.get('/api/cloud/state', (req, res) => {
    const uid = String(req.query.uid || '').trim();
    const clanId = String(req.query.clanId || '').trim();
    const now = Date.now();
    const pilots = Object.values(store.pilots ?? {}).map((p) => ({
      ...p,
      isOnline: Boolean(p.isOnline) && now - (p.lastSeenAt || 0) < 180_000,
    }));
    pilots.sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      if (b.level !== a.level) return b.level - a.level;
      return b.rating - a.rating;
    });

    const connections = uid
      ? Object.values(store.connections ?? {}).filter(
          (c) => Array.isArray(c.users) && c.users.includes(uid),
        )
      : [];

    const teams = Object.values(store.teams ?? {}).sort(
      (a, b) => b.wins - a.wins || b.rating - a.rating,
    );

    const clans = [...store.clans]
      .sort((a, b) => b.warPoints - a.warPoints)
      .map((c, idx) => ({ ...c, tournamentSeed: idx + 1 }));

    const targetClan = clanId ? store.clans.find((c) => c.id === clanId) : undefined;
    const clanMessages: ClanChatMessage[] = targetClan?.chat ?? [];

    res.json({
      pilots,
      connections,
      teams,
      clans,
      clanMessages,
    });
  });

  app.post('/api/cloud/account/load', (req, res) => {
    const { uid, email, starterProfile, pilotEntry } = (req.body || {}) as {
      uid?: string;
      email?: string;
      starterProfile?: PlayerProfile;
      pilotEntry?: PilotDirectoryEntry;
    };
    if (!uid) {
      res.status(400).json({ error: 'uid is required' });
      return;
    }
    const existing = store.accounts?.[uid];
    if (existing) {
      const lowerKey = (existing.callsign || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 24);
      const claimed =
        Boolean(existing.usernameClaimed) ||
        Boolean(lowerKey && store.usernames?.[lowerKey]?.uid === uid);
      const hydrated: PlayerProfile = {
        ...existing,
        id: uid,
        email: email || existing.email,
        usernameClaimed: claimed,
      };
      store.accounts![uid] = hydrated;
      if (pilotEntry) {
        store.pilots![uid] = {
          ...pilotEntry,
          uid,
          username: hydrated.callsign,
          usernameLower: lowerKey || pilotEntry.usernameLower,
          clanId: hydrated.clanId ?? null,
          clanTag: hydrated.clanTag || pilotEntry.clanTag,
          teamId: hydrated.teamId ?? null,
          teamName: hydrated.teamName ?? null,
          level: hydrated.level,
          rating: hydrated.rating,
          wins: hydrated.wins,
          losses: hydrated.losses,
          kos: hydrated.kos,
          isOnline: true,
          status: 'garage',
          lastSeenAt: Date.now(),
        };
      }
      saveStore(store);
      res.json({ exists: true, profile: hydrated });
      return;
    }

    if (starterProfile) {
      store.accounts![uid] = {
        ...starterProfile,
        id: uid,
        email: email || starterProfile.email,
      };
    }
    if (pilotEntry) {
      store.pilots![uid] = {
        ...pilotEntry,
        uid,
        isOnline: true,
        isPublic: true,
        lastSeenAt: Date.now(),
      };
    }
    saveStore(store);
    res.json({ exists: false, profile: store.accounts![uid] ?? starterProfile });
  });

  app.post('/api/cloud/account/save', (req, res) => {
    const { uid, profile, pilotEntry } = (req.body || {}) as {
      uid?: string;
      profile?: PlayerProfile;
      pilotEntry?: PilotDirectoryEntry;
    };
    if (!uid || !profile) {
      res.status(400).json({ error: 'uid and profile are required' });
      return;
    }
    store.accounts![uid] = { ...profile, id: uid };
    if (pilotEntry) {
      store.pilots![uid] = {
        ...(store.pilots![uid] ?? {}),
        ...pilotEntry,
        uid,
        isPublic: true,
        lastSeenAt: Date.now(),
      };
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/cloud/pilot/status', (req, res) => {
    const { uid, status } = (req.body || {}) as {
      uid?: string;
      status?: 'garage' | 'searching' | 'fighting' | 'offline';
    };
    if (!uid || !status) {
      res.status(400).json({ error: 'uid and status required' });
      return;
    }
    const existing = store.pilots?.[uid];
    if (existing) {
      existing.isOnline = status !== 'offline';
      existing.status = status;
      existing.lastSeenAt = Date.now();
      saveStore(store);
    }
    res.json({ ok: true });
  });

  app.post('/api/cloud/username/claim', (req, res) => {
    const { uid, display, newKey, oldKey, profile, pilotEntry } = (req.body || {}) as {
      uid?: string;
      display?: string;
      newKey?: string;
      oldKey?: string;
      profile?: PlayerProfile;
      pilotEntry?: PilotDirectoryEntry;
    };
    if (!uid || !display || !newKey) {
      res.status(400).json({ ok: false, error: 'Missing username parameters.' });
      return;
    }
    const currentReservation = store.usernames?.[newKey];
    if (currentReservation && currentReservation.uid !== uid) {
      res.json({ ok: false, error: `Username "${display}" is already taken.` });
      return;
    }
    if (oldKey && oldKey !== newKey && store.usernames?.[oldKey]?.uid === uid) {
      delete store.usernames![oldKey];
    }
    store.usernames![newKey] = {
      uid,
      username: display,
      updatedAt: Date.now(),
    };
    if (profile) {
      store.accounts![uid] = {
        ...(store.accounts![uid] ?? profile),
        ...profile,
        id: uid,
        callsign: display,
        usernameClaimed: true,
      };
    } else if (store.accounts?.[uid]) {
      store.accounts[uid].callsign = display;
      store.accounts[uid].usernameClaimed = true;
    }
    if (pilotEntry) {
      store.pilots![uid] = {
        ...(store.pilots![uid] ?? {}),
        ...pilotEntry,
        uid,
        username: display,
        usernameLower: newKey,
        isPublic: true,
        lastSeenAt: Date.now(),
      };
    } else if (store.pilots?.[uid]) {
      store.pilots[uid].username = display;
      store.pilots[uid].usernameLower = newKey;
      store.pilots[uid].lastSeenAt = Date.now();
    }
    saveStore(store);
    res.json({ ok: true, username: display });
  });

  app.post('/api/cloud/connections/request', (req, res) => {
    const { connId, record } = (req.body || {}) as {
      connId?: string;
      record?: PilotConnectionRecord;
    };
    if (!connId || !record) {
      res.status(400).json({ error: 'connId and record required' });
      return;
    }
    store.connections![connId] = record;
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/cloud/connections/respond', (req, res) => {
    const { connId, decision } = (req.body || {}) as {
      connId?: string;
      decision?: 'accepted' | 'declined';
    };
    if (!connId || !decision) {
      res.status(400).json({ error: 'connId and decision required' });
      return;
    }
    if (decision === 'declined') {
      delete store.connections![connId];
    } else if (store.connections?.[connId]) {
      store.connections[connId].status = 'accepted';
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/cloud/connections/remove', (req, res) => {
    const { connId } = (req.body || {}) as { connId?: string };
    if (connId && store.connections?.[connId]) {
      delete store.connections[connId];
      saveStore(store);
    }
    res.json({ ok: true });
  });

  app.post('/api/cloud/teams/create', (req, res) => {
    const { uid, team } = (req.body || {}) as {
      uid?: string;
      team?: CombatTeamInfo;
    };
    if (!uid || !team) {
      res.status(400).json({ error: 'uid and team required' });
      return;
    }
    store.teams![team.id] = team;
    if (store.accounts?.[uid]) {
      store.accounts[uid].teamId = team.id;
      store.accounts[uid].teamName = team.name;
    }
    if (store.pilots?.[uid]) {
      store.pilots[uid].teamId = team.id;
      store.pilots[uid].teamName = team.name;
    }
    saveStore(store);
    res.json({ ok: true, team });
  });

  app.post('/api/cloud/teams/join', (req, res) => {
    const { uid, callsign, teamId } = (req.body || {}) as {
      uid?: string;
      callsign?: string;
      teamId?: string;
    };
    if (!uid || !teamId) {
      res.status(400).json({ error: 'uid and teamId required' });
      return;
    }
    const team = store.teams?.[teamId];
    if (!team) {
      res.json({ ok: false, team: null });
      return;
    }
    if (!team.memberIds.includes(uid) && team.memberIds.length < 6) {
      team.memberIds.push(uid);
      team.memberNames.push((callsign || 'Pilot').slice(0, 24));
    }
    if (store.accounts?.[uid]) {
      store.accounts[uid].teamId = team.id;
      store.accounts[uid].teamName = team.name;
    }
    if (store.pilots?.[uid]) {
      store.pilots[uid].teamId = team.id;
      store.pilots[uid].teamName = team.name;
    }
    saveStore(store);
    res.json({ ok: true, team });
  });

  app.post('/api/cloud/teams/leave', (req, res) => {
    const { uid, teamId } = (req.body || {}) as { uid?: string; teamId?: string };
    if (uid && teamId && store.teams?.[teamId]) {
      const team = store.teams[teamId];
      const idx = team.memberIds.indexOf(uid);
      if (idx >= 0) {
        if (team.leaderId === uid || team.memberIds.length <= 1) {
          delete store.teams[teamId];
        } else {
          team.memberIds = team.memberIds.filter((id) => id !== uid);
          team.memberNames = team.memberNames.filter((_, i) => i !== idx);
        }
      }
    }
    if (uid && store.accounts?.[uid]) {
      store.accounts[uid].teamId = null;
      store.accounts[uid].teamName = null;
    }
    if (uid && store.pilots?.[uid]) {
      store.pilots[uid].teamId = null;
      store.pilots[uid].teamName = null;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/cloud/clans/join', (req, res) => {
    const { uid, clan } = (req.body || {}) as { uid?: string; clan?: ClanInfo };
    if (!uid || !clan) {
      res.status(400).json({ error: 'uid and clan required' });
      return;
    }
    const existing = store.clans.find((c) => c.id === clan.id);
    if (!existing) {
      store.clans.push({
        ...clan,
        chat: clan.chat ?? [],
      });
    } else {
      existing.memberCount = Math.max(1, (existing.memberCount || 1) + 1);
    }
    if (store.accounts?.[uid]) {
      store.accounts[uid].clanId = clan.id;
      store.accounts[uid].clanTag = clan.tag;
    }
    if (store.pilots?.[uid]) {
      store.pilots[uid].clanId = clan.id;
      store.pilots[uid].clanTag = clan.tag;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/cloud/clans/create', (req, res) => {
    const { uid, clan } = (req.body || {}) as { uid?: string; clan?: ClanInfo };
    if (!uid || !clan) {
      res.status(400).json({ error: 'uid and clan required' });
      return;
    }
    if (!store.clans.some((c) => c.id === clan.id)) {
      store.clans.push({
        ...clan,
        chat: clan.chat ?? [],
      });
    }
    if (store.accounts?.[uid]) {
      store.accounts[uid].clanId = clan.id;
      store.accounts[uid].clanTag = clan.tag;
    }
    if (store.pilots?.[uid]) {
      store.pilots[uid].clanId = clan.id;
      store.pilots[uid].clanTag = clan.tag;
    }
    saveStore(store);
    res.json({ ok: true, clan });
  });

  app.post('/api/cloud/clans/message', (req, res) => {
    const { uid, callsign, clan, text } = (req.body || {}) as {
      uid?: string;
      callsign?: string;
      clan?: ClanInfo;
      text?: string;
    };
    const cleanText = String(text || '').trim().slice(0, 200);
    if (!uid || !clan || !cleanText) {
      res.status(400).json({ error: 'uid, clan, and text required' });
      return;
    }
    let target = store.clans.find((c) => c.id === clan.id);
    if (!target) {
      target = { ...clan, chat: [] };
      store.clans.push(target);
    }
    const chatMsg: ClanChatMessage = {
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      sender: (callsign || 'Pilot').slice(0, 24),
      text: cleanText,
      timestamp: new Date().toISOString(),
    };
    target.chat = [...(target.chat ?? []).slice(-29), chatMsg];
    saveStore(store);

    broadcastAll({
      type: 'clan:chat_message',
      clanId: target.id,
      message: chatMsg,
    });
    res.json({ ok: true, message: chatMsg });
  });

  // Server-side Gemini 3.8 Human Broadcast Voice Commentary TTS with in-memory LRU cache
  const ttsCache = new Map<string, string>();

  const pcm16ToWavBuffer = (pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer => {
    const byteRate = (sampleRate * channels * bitsPerSample) / 8;
    const blockAlign = (channels * bitsPerSample) / 8;
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(channels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitsPerSample, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
  };

  const extractPcmFromAudioBuffer = (buf: Buffer): Buffer => {
    if (buf.length >= 44 && buf.subarray(0, 4).toString('ascii') === 'RIFF') {
      return buf.subarray(44);
    }
    return buf;
  };

  const ensureWavBase64 = (base64Audio: string): string => {
    const buf = Buffer.from(base64Audio, 'base64');
    const pcm = extractPcmFromAudioBuffer(buf);
    const tailPad = Buffer.alloc(Math.floor(24000 * 0.08) * 2);
    return pcm16ToWavBuffer(Buffer.concat([pcm, tailPad]), 24000, 1, 16).toString('base64');
  };

  const extractWavBase64FromParts = (
    parts?: Array<{ inlineData?: { data?: string } }>,
  ): string => {
    if (!parts || parts.length === 0) return '';
    const pcmChunks: Buffer[] = [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const rawBuf = Buffer.from(part.inlineData.data, 'base64');
        const pcm = extractPcmFromAudioBuffer(rawBuf);
        if (pcm.length > 0) {
          pcmChunks.push(pcm);
        }
      }
    }
    if (pcmChunks.length === 0) return '';
    const tailPad = Buffer.alloc(Math.floor(24000 * 0.08) * 2);
    return pcm16ToWavBuffer(Buffer.concat([...pcmChunks, tailPad]), 24000, 1, 16).toString('base64');
  };

  const synthesizeSpeechViaLive = async (
    ai: GoogleGenAI,
    script: string,
    voiceName: 'Puck' | 'Kore' | 'Zephyr',
    personaGuide: string,
  ): Promise<Buffer> => {
    return await new Promise<Buffer>((resolve, reject) => {
      const pcmChunks: Buffer[] = [];
      let settled = false;
      let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        try {
          liveSession?.close();
        } catch {
          // Ignore close errors
        }
        if (err) {
          reject(err);
        } else if (pcmChunks.length === 0) {
          reject(new Error('Gemini Live TTS returned empty audio stream'));
        } else {
          resolve(Buffer.concat(pcmChunks));
        }
      };

      const timeoutId = setTimeout(() => {
        if (pcmChunks.length > 0) {
          finish();
        } else {
          finish(new Error('Gemini Live TTS timed out'));
        }
      }, 14000);

      ai.live
        .connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction: `${personaGuide} Speak the user's exact broadcast line verbatim from start to finish with authentic human broadcast energy, natural pacing, and complete sentence closure. Output only the spoken line.`,
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
                }
              }
              if (content?.turnComplete) {
                finish();
              }
            },
            onerror: (err: unknown) => {
              const detail =
                err instanceof Error
                  ? err.message
                  : typeof err === 'object' && err !== null && 'message' in err
                    ? String((err as { message?: unknown }).message)
                    : JSON.stringify(err);
              finish(new Error(`Gemini Live TTS error: ${detail}`));
            },
            onclose: (ev?: { code?: number; reason?: string }) => {
              if (!settled) {
                if (pcmChunks.length > 0) finish();
                else finish(new Error(`Gemini Live TTS closed (${ev?.code ?? 'no-code'}: ${ev?.reason || 'no-reason'})`));
              }
            },
          },
        })
        .then((session) => {
          liveSession = session;
          if (settled) {
            try {
              session.close();
            } catch {
              // Ignore
            }
            return;
          }
          session.sendClientContent({
            turns: [
              {
                role: 'user',
                parts: [{ text: script }],
              },
            ],
            turnComplete: true,
          });
        })
        .catch((err) => {
          finish(err instanceof Error ? err : new Error(`Failed to open Gemini Live TTS session: ${String(err)}`));
        });
    });
  };

  app.post('/api/tts/commentary', async (req, res) => {
    const { text, speaker } = (req.body || {}) as { text?: string; speaker?: 'rex' | 'kira' };
    const cleanText = String(text || '').trim().slice(0, 260);
    if (!cleanText) {
      res.status(400).json({ error: 'Commentary text is required' });
      return;
    }
    const voiceRole = speaker === 'kira' ? 'kira' : 'rex';
    const cacheKey = `${voiceRole}:${cleanText}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.json({ audioBase64: cached, mimeType: 'audio/wav', cached: true });
      return;
    }

    try {
      const ai = tryCreateGenAiClient();
      if (!ai) {
        res.json({ audioBase64: '', mimeType: 'audio/wav', fallback: 'browser_speech' });
        return;
      }
      const voiceName: 'Puck' | 'Kore' = voiceRole === 'rex' ? 'Puck' : 'Kore';
      const stylePrompt =
        voiceRole === 'rex'
          ? 'Live sports play-by-play arena announcer, natural, warm, excited, authentic human broadcast voice'
          : 'Live robotics combat analyst and color commentator, natural, expressive, conversational human voice';

      let wavBase64 = '';
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        wavBase64 = extractWavBase64FromParts(response.candidates?.[0]?.content?.parts);
      } catch {
        // Fallback to live or browser speech below
      }

      if (!wavBase64) {
        try {
          const pcm = await synthesizeSpeechViaLive(ai, cleanText, voiceName, stylePrompt);
          const tailPad = Buffer.alloc(Math.floor(24000 * 0.08) * 2);
          wavBase64 = pcm16ToWavBuffer(Buffer.concat([pcm, tailPad]), 24000, 1, 16).toString('base64');
        } catch {
          res.json({ audioBase64: '', mimeType: 'audio/wav', fallback: 'browser_speech' });
          return;
        }
      }

      if (ttsCache.size >= 120) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cacheKey, wavBase64);

      res.json({ audioBase64: wavBase64, mimeType: 'audio/wav' });
    } catch {
      res.json({ audioBase64: '', mimeType: 'audio/wav', fallback: 'browser_speech' });
    }
  });

  app.post('/api/tts/dialogue', async (req, res) => {
    const { rexText, kiraText } = req.body as {
      rexText?: string;
      kiraText?: string;
    };
    const cleanRex = String(rexText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);
    const cleanKira = String(kiraText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);

    if (!cleanRex && !cleanKira) {
      res.status(400).json({ error: 'rexText or kiraText is required' });
      return;
    }

    const cacheKey = `duo:${cleanRex}||${cleanKira}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.json({ audioBase64: cached, mimeType: 'audio/wav', cached: true });
      return;
    }

    try {
      const ai = tryCreateGenAiClient();
      if (!ai) {
        res.json({ audioBase64: '', mimeType: 'audio/wav', fallback: 'browser_speech' });
        return;
      }

      let wavBase64 = '';
      const isSingleSpeaker = Boolean(cleanRex) !== Boolean(cleanKira);

      if (isSingleSpeaker) {
        const singleText = cleanRex || cleanKira;
        const voiceName: 'Puck' | 'Kore' = cleanRex ? 'Puck' : 'Kore';
        const stylePrompt = cleanRex
          ? 'Live sports play-by-play arena announcer, natural, excited, crisp human broadcast delivery'
          : 'Live robotics combat analyst, natural, sharp, expressive human broadcast delivery';
        try {
          const response = await ai.models.generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: singleText,
                    speechMetadata: {
                      style: stylePrompt,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          });
          wavBase64 = extractWavBase64FromParts(response.candidates?.[0]?.content?.parts);
        } catch {
          // Fallback cleanly below
        }
      } else {
        try {
          const parts: Array<{
            text: string;
            speechMetadata: { speaker: string; style: string };
          }> = [];
          if (cleanRex) {
            parts.push({
              text: `Rex: ${cleanRex}\n`,
              speechMetadata: {
                speaker: 'Rex',
                style:
                  'Live sports play-by-play arena host, natural, warm, energetic, conversational human broadcast voice',
              },
            });
          }
          if (cleanKira) {
            parts.push({
              text: `Kira: ${cleanKira}`,
              speechMetadata: {
                speaker: 'Kira',
                style:
                  'Live robotics combat analyst, natural, sharp, reactive, conversational human broadcast voice',
              },
            });
          }

          const response = await ai.models.generateContent({
            model: 'gemini-3.8-flash-tts',
            contents: [
              {
                role: 'user',
                parts,
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    {
                      speaker: 'Rex',
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: 'Puck' },
                      },
                    },
                    {
                      speaker: 'Kira',
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: 'Kore' },
                      },
                    },
                  ],
                },
              },
            },
          });

          wavBase64 = extractWavBase64FromParts(response.candidates?.[0]?.content?.parts);
        } catch {
          // Fallback cleanly below
        }
      }

      if (!wavBase64) {
        try {
          const tracks = await Promise.all([
            cleanRex
              ? synthesizeSpeechViaLive(
                  ai,
                  cleanRex,
                  'Puck',
                  'You are Rex Vance, energetic human sports play-by-play host.',
                )
              : Promise.resolve(Buffer.alloc(0)),
            cleanKira
              ? synthesizeSpeechViaLive(
                  ai,
                  cleanKira,
                  'Kore',
                  'You are Kira Volt, sharp, expressive human robotics color analyst.',
                )
              : Promise.resolve(Buffer.alloc(0)),
          ]);
          const silenceGap = cleanRex && cleanKira ? Buffer.alloc(Math.floor(24000 * 0.12) * 2) : Buffer.alloc(0);
          const tailPad = Buffer.alloc(Math.floor(24000 * 0.08) * 2);
          const combinedPcm = Buffer.concat([tracks[0], silenceGap, tracks[1], tailPad]);
          if (tracks[0].length === 0 && tracks[1].length === 0) {
            res.json({ audioBase64: '', mimeType: 'audio/wav', fallback: 'browser_speech' });
            return;
          }
          wavBase64 = pcm16ToWavBuffer(combinedPcm, 24000, 1, 16).toString('base64');
        } catch {
          res.json({ audioBase64: '', mimeType: 'audio/wav', fallback: 'browser_speech' });
          return;
        }
      }

      if (ttsCache.size >= 160) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cacheKey, wavBase64);

      res.json({ audioBase64: wavBase64, mimeType: 'audio/wav' });
    } catch {
      res.json({ audioBase64: '', mimeType: 'audio/wav', fallback: 'browser_speech' });
    }
  });

  app.post('/api/profile/sync', (req, res) => {
    const body = req.body as {
      id?: string;
      name?: string;
      clanTag?: string;
      rating?: number;
      wins?: number;
      losses?: number;
      kos?: number;
      botConfig?: BotConfig;
      skills?: SkillTree;
    };
    if (!body?.id || !body?.name || !body?.botConfig) {
      res.status(400).json({ error: 'Invalid profile payload' });
      return;
    }
    const safeWeapons = getBotWeapons(body.botConfig);
    const safeStyles = getBotChassisStyles(body.botConfig);
    const safeBotConfig: BotConfig = {
      ...body.botConfig,
      weapon: safeWeapons[0],
      weapons: safeWeapons,
      chassis: safeStyles[0],
      chassisStyles: safeStyles,
      wheelLayout: body.botConfig.wheelLayout || '4wd_wide',
    };
    const stats = computeBotStats(safeBotConfig, body.skills || DEFAULT_SKILLS);
    const entry: LeaderboardEntry = {
      id: body.id,
      name: body.name.slice(0, 24),
      clanTag: (body.clanTag || 'SOLO').slice(0, 5).toUpperCase(),
      rating: Number(body.rating ?? 1200),
      wins: Number(body.wins ?? 0),
      losses: Number(body.losses ?? 0),
      kos: Number(body.kos ?? 0),
      botName: body.botConfig.name.slice(0, 24),
      weapon: body.botConfig.weapon,
      armor: body.botConfig.armor,
      powerScore: stats.powerScore,
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = store.leaderboard.findIndex((e) => e.id === entry.id);
    if (existingIdx >= 0) {
      store.leaderboard[existingIdx] = entry;
    } else {
      store.leaderboard.push(entry);
    }
    store.leaderboard.sort((a, b) => b.rating - a.rating || b.wins - a.wins);
    store.leaderboard = store.leaderboard.slice(0, 50);
    saveStore(store);

    res.json({ leaderboard: store.leaderboard.slice(0, 25) });
  });

  app.post('/api/clans', (req, res) => {
    const { name, tag, motto } = req.body as { name?: string; tag?: string; motto?: string };
    if (!name || !tag) {
      res.status(400).json({ error: 'Clan name and tag are required' });
      return;
    }
    const cleanTag = tag.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
    if (cleanTag.length < 2) {
      res.status(400).json({ error: 'Tag must be 2-4 alphanumeric characters' });
      return;
    }
    const newClan: ClanInfo = {
      id: `clan_${Date.now()}`,
      name: name.trim().slice(0, 28),
      tag: cleanTag,
      motto: (motto || 'Built for arena supremacy.').trim().slice(0, 80),
      warPoints: 500,
      memberCount: 1,
      wins: 0,
      tournamentSeed: store.clans.length + 1,
      chat: [],
    };
    store.clans.push(newClan);
    saveStore(store);
    res.json({ clan: newClan, clans: store.clans });
  });

  app.post('/api/clans/:id/join', (req, res) => {
    const { id } = req.params;
    const { previousClanId } = req.body as { previousClanId?: string | null };
    const target = store.clans.find((c) => c.id === id);
    if (!target) {
      res.status(404).json({ error: 'Clan not found' });
      return;
    }
    if (previousClanId && previousClanId !== id) {
      const prev = store.clans.find((c) => c.id === previousClanId);
      if (prev && prev.memberCount > 1) prev.memberCount -= 1;
    }
    if (previousClanId !== id) {
      target.memberCount += 1;
    }
    saveStore(store);
    res.json({ clan: target, clans: store.clans });
  });

  app.post('/api/clans/:id/tournament', (req, res) => {
    const { id } = req.params;
    const { won, warPointsDelta } = req.body as { won?: boolean; warPointsDelta?: number };
    const target = store.clans.find((c) => c.id === id);
    if (!target) {
      res.status(404).json({ error: 'Clan not found' });
      return;
    }
    if (won) target.wins += 1;
    target.warPoints += Number(warPointsDelta ?? (won ? 120 : 30));
    store.clans.sort((a, b) => b.warPoints - a.warPoints);
    store.clans.forEach((c, idx) => {
      c.tournamentSeed = idx + 1;
    });
    saveStore(store);
    res.json({ clans: store.clans });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const liveVoiceWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname === '/live-voice') {
      liveVoiceWss.handleUpgrade(request, socket, head, (ws) => {
        liveVoiceWss.emit('connection', ws, request);
      });
    }
  });

  // Real-time bidirectional voice conversation via Gemini Live API (gemini-4-live) with zero-billing local fallback
  const liveVoiceTools: FunctionDeclaration[] = [
    {
      name: 'configureBotLoadout',
      description:
        'Update the player robot loadout in the 3D Hangar: equip weapons, change chassis, armor, paint color, or generate a random bot name.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          weapon: {
            type: Type.STRING,
            description:
              'Optional weapon ID to equip (e.g. vspinner, hbar, body_spinner, sawblade, drum, flipper, hammer, crush_jaw, flame, cryo_jet, tesla, laser, railgun, mortar, lance, magnet, missiles, lightning_strike, bomb_drop)',
          },
          chassis: {
            type: Type.STRING,
            description:
              'Optional chassis ID (e.g. wedge, juggernaut, shell_spinner, spider, hover_disc, katana, phantom, viper, goliath, twin_fang, ufo, scorpion)',
          },
          armor: {
            type: Type.STRING,
            description:
              'Optional armor ID (e.g. titanium, reactive_era, aetherium, tungsten, nanoweave, kevlar, magma_plate, cryo_alloy)',
          },
          randomizeName: {
            type: Type.BOOLEAN,
            description: 'Set true to generate a random bot name.',
          },
        },
      },
    },
    {
      name: 'controlThreeScene',
      description:
        'Control the 3D Three.js scene inspector, exploded view separation, studio lighting rig, or launch a live battle in an arena.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          explodedRatio: {
            type: Type.NUMBER,
            description: 'Exploded 3D view separation from 0 (assembled) to 1 (fully exploded).',
          },
          lightingPreset: {
            type: Type.STRING,
            description: '3D studio lighting preset: arena, cyber_neon, golden_forge, or cryo_lab.',
          },
          arenaId: {
            type: Type.STRING,
            description:
              'Optional arena ID to switch to (foundry, cryo, reactor, colosseum, aether_nexus, toxic_scrapyard, volcano_caldera, cyber_grid, skyforge, storm).',
          },
          startBattleMode: {
            type: Type.STRING,
            description: 'Optional battle mode to start immediately: practice, duel_1v1, brawl_4bot, or survival.',
          },
        },
      },
    },
  ];

  liveVoiceWss.on('connection', (clientWs, request) => {
    const reqUrl = new URL(request.url || '/live-voice', 'http://localhost');
    const persona = reqUrl.searchParams.get('persona') || 'engineer';
    const botSummary = reqUrl.searchParams.get('context') || 'Aetheris custom combat robot';

    const voiceName =
      persona === 'rex' ? 'Puck' : persona === 'kira' ? 'Kore' : 'Zephyr';

    const personaInstruction =
      persona === 'rex'
        ? `You are Rex Vance, the energetic, human-sounding play-by-play host of Aetheris Bot Wars. You are talking live on voice comms with the pilot. Current pilot telemetry: ${botSummary}. Keep responses punchy, enthusiastic, and natural (1-3 sentences). You can also call configureBotLoadout or controlThreeScene when the pilot asks to change weapons, inspect the 3D exploded view, change lighting, or start a battle.`
        : persona === 'kira'
          ? `You are Kira Volt, the sharp combat robotics engineer and tactical analyst for Aetheris Bot Wars. Current pilot telemetry: ${botSummary}. Give crisp, insightful tactical advice on weapon counters, armor seams, drift angles, and arena hazards in 1-3 natural spoken sentences. Call configureBotLoadout or controlThreeScene whenever the pilot asks to adjust their bot or 3D scene.`
          : `You are Chief Forge Engineer Orion, the pilot's real-time AI Pit Chief and 3D Hangar Voice Copilot in Aetheris Bot Wars. Current pilot telemetry: ${botSummary}. Speak naturally and concisely (1-3 sentences), helping the pilot tune their bot, inspect the 3D exploded view, switch studio lighting, or deploy into battle using your tools.`;

    let sessionClosed = false;
    let activeSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

    const sessionPromise = (async () => {
      try {
        const ai = tryCreateGenAiClient();
        if (!ai) {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ type: 'local_mode', reason: 'zero_billing_local' }));
          }
          return null;
        }
        const session = await ai.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: liveVoiceTools }],
            systemInstruction: personaInstruction,
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (clientWs.readyState !== WebSocket.OPEN) return;
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({
                    type: 'input_transcript',
                    text: content.inputTranscription.text,
                  }),
                );
              }
              if (content?.outputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({
                    type: 'output_transcript',
                    text: content.outputTranscription.text,
                  }),
                );
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  clientWs.send(
                    JSON.stringify({
                      type: 'audio',
                      audio: part.inlineData.data,
                    }),
                  );
                }
              }
              if (content?.interrupted) {
                clientWs.send(JSON.stringify({ type: 'interrupted' }));
              }
              if (content?.turnComplete) {
                clientWs.send(JSON.stringify({ type: 'turn_complete' }));
              }
              for (const call of message.toolCall?.functionCalls ?? []) {
                clientWs.send(
                  JSON.stringify({
                    type: 'tool_call',
                    id: call.id,
                    name: call.name,
                    args: call.args || {},
                  }),
                );
                session.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { status: 'applied_in_client_3d_scene' },
                    },
                  ],
                });
              }
            },
            onerror: (err: unknown) => {
              if (clientWs.readyState === WebSocket.OPEN) {
                const msg = err instanceof Error ? err.message : 'Local fallback active';
                clientWs.send(JSON.stringify({ type: 'local_mode', reason: msg }));
              }
            },
            onclose: () => {
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ type: 'closed' }));
              }
            },
          },
        });

        activeSession = session;
        if (sessionClosed) {
          session.close();
          return null;
        }
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(JSON.stringify({ type: 'ready', voiceName, persona }));
        }
        return session;
      } catch (err) {
        if (clientWs.readyState === WebSocket.OPEN) {
          const msg = err instanceof Error ? err.message : 'zero_billing_local';
          clientWs.send(JSON.stringify({ type: 'local_mode', reason: msg }));
        }
        return null;
      }
    })();

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
        };
        sessionPromise.then((session) => {
          if (!session || sessionClosed) return;
          if (msg.audio) {
            session.sendRealtimeInput({
              audio: {
                data: msg.audio,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } else if (msg.text) {
            session.sendRealtimeInput({
              text: msg.text,
            });
          }
        });
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      sessionClosed = true;
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // Ignore close error
        }
      }
    });
  });

  wssRef = wss;
  wss.on('connection', (ws) => {
    schedulePresence();
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          roomId?: string;
          layout?: string;
          rules?: { bombs?: boolean; lightning?: boolean };
          customArena?: unknown;
          playerId?: string;
          name?: string;
          clanTag?: string;
          clanId?: string;
          text?: string;
          mode?: 'duel_1v1' | 'brawl_4bot';
          seat?: 1 | 2;
          arenaId?: ArenaId;
          durationSeconds?: number;
          config?: BotConfig;
          skills?: SkillTree;
          input?: PlayerInputState;
        };

        if (msg.type === 'hello' && msg.playerId && msg.name) {
          clientIdentity.set(ws, {
            id: msg.playerId.slice(0, 64),
            name: msg.name.slice(0, 24),
            clanTag: (msg.clanTag || 'SOLO').slice(0, 5).toUpperCase(),
          });
          schedulePresence();
          return;
        }

        if (msg.type === 'admin:join_seat' && (msg.seat === 1 || msg.seat === 2) && msg.config) {
          removePlayerFromRoom(ws);
          const seatId = msg.seat === 1 ? 'admin_p1' : 'admin_p2';
          const otherSeatId = msg.seat === 1 ? 'admin_p2' : 'admin_p1';
          const arenaId: ArenaId = msg.arenaId && msg.arenaId in ARENA_CATALOG ? msg.arenaId : 'foundry';
          const rawDur = Number(msg.durationSeconds ?? 180);
          const durationSeconds = [90, 150, 180, 300].includes(rawDur) ? rawDur : 180;
          const roomId = 'admin_duel_room';

          let room = rooms.get(roomId);
          if (room && room.snapshot && room.snapshot.phase === 'finished') {
            if (room.interval) clearInterval(room.interval);
            rooms.delete(roomId);
            room = undefined;
          }

          if (!room) {
            room = {
              id: roomId,
              mode: 'duel_1v1',
              arenaId,
              durationSeconds,
              maxHumans: 2,
              players: new Map(),
              snapshot: null,
              interval: null,
              createdAt: Date.now(),
            };
            rooms.set(roomId, room);
          } else if (msg.arenaId && msg.arenaId in ARENA_CATALOG && room.players.size === 0) {
            room.arenaId = arenaId;
          }

          const pWeapons = getBotWeapons(msg.config);
          const pStyles = getBotChassisStyles(msg.config);
          const safeConfig: BotConfig = {
            ...msg.config,
            weapon: pWeapons[0] ?? msg.config.weapon,
            weapons: pWeapons,
            chassis: pStyles[0],
            chassisStyles: pStyles,
            wheelLayout: msg.config.wheelLayout || '4wd_wide',
          };

          room.players.set(seatId, {
            id: seatId,
            name: (msg.name || `Player ${msg.seat}`).slice(0, 24),
            clanTag: (msg.clanTag || `P${msg.seat}`).slice(0, 5),
            config: safeConfig,
            skills: msg.skills || DEFAULT_SKILLS,
            ws,
            input: { throttle: 0, steer: 0, fireWeapon: false, boost: false, overdrive: false, drift: false },
          });
          clientRoomMap.set(ws, { roomId: room.id, playerId: seatId });

          // Always build/rebuild a fresh 2-player snapshot when a seat joins or resets so both P1 and P2 start cleanly
          if (room.interval) {
            clearInterval(room.interval);
            room.interval = null;
          }
          const p1 = room.players.get('admin_p1');
          const p2 = room.players.get('admin_p2');
          const fallbackPreset = AI_RIVAL_PRESETS[2];
          const roster: BotRosterTemplate[] = [
            p1
              ? {
                  id: 'admin_p1',
                  name: p1.name,
                  clanTag: p1.clanTag,
                  config: p1.config,
                  skills: p1.skills,
                  isBot: false,
                  team: 0,
                }
              : {
                  id: 'admin_p1',
                  name: 'Waiting Player 1 (AI)',
                  clanTag: 'P1',
                  config: fallbackPreset.config,
                  skills: DEFAULT_SKILLS,
                  isBot: true,
                  team: 0,
                },
            p2
              ? {
                  id: 'admin_p2',
                  name: p2.name,
                  clanTag: p2.clanTag,
                  config: p2.config,
                  skills: p2.skills,
                  isBot: false,
                  team: 1,
                }
              : {
                  id: 'admin_p2',
                  name: 'Waiting Player 2 (AI)',
                  clanTag: 'P2',
                  config: fallbackPreset.config,
                  skills: DEFAULT_SKILLS,
                  isBot: true,
                  team: 1,
                },
          ];

          room.arenaId = arenaId;
          room.snapshot = createInitialSnapshot('multiplayer', room.arenaId, roster, room.durationSeconds);
          room.participants = Array.from(room.players.values()).map((p) => ({
            id: p.id,
            name: p.name,
            clanTag: p.clanTag,
            botName: p.config.name,
          }));

          broadcastRoom(room, {
            type: 'match:started',
            roomId: room.id,
            assignedPlayerId: seatId,
            otherSeatConnected: room.players.has(otherSeatId),
            snapshot: room.snapshot,
          });

          const dt = 1 / 30;
          room.interval = setInterval(() => {
            if (!room || !room.snapshot) return;
            const inputs: Record<string, PlayerInputState> = {};
            room.players.forEach((p) => {
              inputs[p.id] = p.input;
            });
            stepArenaPhysics(room.snapshot, inputs, dt, 0.85);
            broadcastRoom(room, {
              type: 'match:snapshot',
              roomId: room.id,
              snapshot: room.snapshot,
            });

            if (room.snapshot.phase === 'finished') {
              if (room.interval) {
                clearInterval(room.interval);
                room.interval = null;
              }
              const results = recordRoomResult(room);
              broadcastRoom(room, { type: 'match:result', roomId: room.id, results });
              schedulePresence();
            }
          }, 33);

          schedulePresence();
          return;
        }

        if (msg.type === 'match:find' && msg.playerId && msg.config) {
          removePlayerFromRoom(ws);
          if (msg.name) {
            clientIdentity.set(ws, {
              id: msg.playerId.slice(0, 64),
              name: msg.name.slice(0, 24),
              clanTag: (msg.clanTag || 'SOLO').slice(0, 5).toUpperCase(),
            });
          }
          const mode = msg.mode === 'brawl_4bot' ? 'brawl_4bot' : 'duel_1v1';
          const maxHumans = mode === 'duel_1v1' ? 2 : 4;
          const arenaId: ArenaId = msg.arenaId && msg.arenaId in ARENA_CATALOG ? msg.arenaId : 'foundry';
          const rawDur = Number(msg.durationSeconds ?? 180);
          const durationSeconds = [90, 150, 180, 300].includes(rawDur) ? rawDur : 180;

          // Join the requested open room, else any waiting room with matching mode
          const wanted = msg.roomId ? rooms.get(msg.roomId) : undefined;
          let room =
            wanted && !wanted.snapshot && wanted.players.size < wanted.maxHumans
              ? wanted
              : Array.from(rooms.values()).find(
                  (r) => !r.snapshot && r.mode === mode && r.players.size < r.maxHumans,
                );
          if (!room) {
            const roomId = `arena_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
            const customArena = sanitizeCustomArena(msg.customArena, Object.keys(ARENA_CATALOG));
            room = {
              id: roomId,
              mode,
              arenaId: customArena ? customArena.theme : arenaId,
              layout: msg.layout && msg.layout in ARENA_LAYOUTS ? (msg.layout as ArenaLayoutId) : 'classic',
              rules: {
                bombs: msg.rules?.bombs !== false,
                lightning: msg.rules?.lightning !== false,
              },
              customArena,
              durationSeconds,
              maxHumans,
              players: new Map(),
              snapshot: null,
              interval: null,
              createdAt: Date.now(),
            };
            rooms.set(roomId, room);
          }

          const pWeapons = getBotWeapons(msg.config);
          const pStyles = getBotChassisStyles(msg.config);
          room.players.set(msg.playerId, {
            id: msg.playerId,
            name: (msg.name || 'Pilot').slice(0, 24),
            clanTag: (msg.clanTag || 'SOLO').slice(0, 5),
            config: {
              ...msg.config,
              weapon: pWeapons[0],
              weapons: pWeapons,
              chassis: pStyles[0],
              chassisStyles: pStyles,
              wheelLayout: msg.config.wheelLayout || '4wd_wide',
            },
            skills: msg.skills || DEFAULT_SKILLS,
            ws,
            input: { throttle: 0, steer: 0, fireWeapon: false, boost: false, overdrive: false },
          });
          clientRoomMap.set(ws, { roomId: room.id, playerId: msg.playerId });

          broadcastRoom(room, {
            type: 'room:lobby',
            room: serializeRoomSummary(room),
          });

          if (room.players.size >= room.maxHumans) {
            startRoomMatch(room);
          }
          schedulePresence();
        } else if (msg.type === 'match:start_now' && msg.roomId) {
          const room = rooms.get(msg.roomId);
          if (room && !room.snapshot) {
            startRoomMatch(room);
          }
        } else if (msg.type === 'match:input' && msg.roomId && msg.playerId && msg.input) {
          const room = rooms.get(msg.roomId);
          const player = room?.players.get(msg.playerId);
          if (player) {
            player.input = msg.input;
          }
        } else if (msg.type === 'match:leave') {
          removePlayerFromRoom(ws);
          schedulePresence();
        } else if (msg.type === 'clan:chat' && msg.clanId && msg.name && msg.text) {
          const clan = store.clans.find((c) => c.id === msg.clanId);
          if (clan) {
            const chatMsg = {
              id: `msg_${Date.now()}`,
              sender: msg.name.slice(0, 24),
              text: msg.text.trim().slice(0, 180),
              timestamp: new Date().toISOString(),
            };
            clan.chat = [...clan.chat.slice(-29), chatMsg];
            saveStore(store);

            const payload = JSON.stringify({
              type: 'clan:chat_message',
              clanId: clan.id,
              message: chatMsg,
            });
            wss.clients.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(payload);
              }
            });
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      clientIdentity.delete(ws);
      schedulePresence();
      removePlayerFromRoom(ws);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ForgeClash server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
