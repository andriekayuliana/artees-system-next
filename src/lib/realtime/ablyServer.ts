import { createHttpClient, type PubSubHttpClient } from '@ably/pubsub-server';
import crypto from 'crypto';

export type ArteesRealtimeChannel =
  | 'artees:ws:online'
  | 'artees:ws:offline'
  | 'artees:domain:stage'
  | 'artees:domain:ops'
  | 'artees:domain:finance';

export interface ArteesRealtimeEvent {
  eventId: string;
  seq: number;
  channel: ArteesRealtimeChannel;
  type: string;
  orderId?: string;
  actorUserId?: string;
  actorName?: string;
  payload: Record<string, any>;
  ts: number;
}

const MAX_RING_EVENTS = 150;

const globalRealtimeState = globalThis as unknown as {
  __arteesAblyRest?: PubSubHttpClient;
  __arteesAblyKey?: string;
  __arteesEventSeq?: number;
  __arteesEventRing?: ArteesRealtimeEvent[];
  __arteesFailedEvents?: ArteesRealtimeEvent[];
};

function getAblyRestClient(): PubSubHttpClient | null {
  const apiKey = process.env.ABLY_API_KEY?.trim();
  if (!apiKey) return null;
  if (!globalRealtimeState.__arteesAblyRest || globalRealtimeState.__arteesAblyKey !== apiKey) {
    globalRealtimeState.__arteesAblyRest = createHttpClient({ key: apiKey });
    globalRealtimeState.__arteesAblyKey = apiKey;
  }
  return globalRealtimeState.__arteesAblyRest;
}

export function isAblyConfigured(): boolean {
  return Boolean(process.env.ABLY_API_KEY?.trim());
}

export function nextRealtimeSeq(): number {
  const base = Date.now() * 1000;
  const prev = globalRealtimeState.__arteesEventSeq || 0;
  const next = base > prev ? base : prev + 1;
  globalRealtimeState.__arteesEventSeq = next;
  return next;
}

export function getAllowedChannelsForRole(role?: string | null): ArteesRealtimeChannel[] {
  const r = String(role || '').toUpperCase().trim();
  if (
    r === 'OWNER' ||
    r === 'SUPERADMIN' ||
    r === 'ADMIN' ||
    r === 'ADMIN_OPERASIONAL' ||
    r === 'ADMIN_ORDER' ||
    r === 'OPERASIONAL' ||
    r === 'KEPALA_PRODUKSI' ||
    r === 'KEPALA PRODUKSI'
  ) {
    return [
      'artees:ws:online',
      'artees:ws:offline',
      'artees:domain:stage',
      'artees:domain:ops',
      'artees:domain:finance',
    ];
  }
  if (r === 'FINANCE') {
    return [
      'artees:ws:online',
      'artees:ws:offline',
      'artees:domain:stage',
      'artees:domain:ops',
      'artees:domain:finance',
    ];
  }
  if (r === 'SUBLIM' || r === 'QC' || r === 'PACKING') {
    return ['artees:ws:online', 'artees:ws:offline', 'artees:domain:stage'];
  }
  if (r === 'CUTTING') {
    return ['artees:ws:online', 'artees:domain:stage', 'artees:domain:ops'];
  }
  if (r === 'HRD') {
    return ['artees:domain:ops'];
  }
  return ['artees:ws:online'];
}

export function getCapabilitiesForRole(role?: string | null): Record<string, ('subscribe' | 'history')[]> {
  const channels = getAllowedChannelsForRole(role);
  const cap: Record<string, ('subscribe' | 'history')[]> = {};
  for (const ch of channels) {
    // Clients are strictly read-only subscribers; publishing happens exclusively on backend
    cap[ch] = ['subscribe', 'history'];
  }
  return cap;
}

export async function createAblyTokenRequestForUser(user: { userId: string; role: string }) {
  const client = getAblyRestClient();
  if (!client) {
    throw new Error('ABLY_API_KEY belum dikonfigurasi di server.');
  }
  const capability = getCapabilitiesForRole(user.role);
  const tokenRequest = await client.auth.createTokenRequest({
    clientId: String(user.userId),
    capability: capability as any,
    ttl: 60 * 60 * 1000,
  });
  return {
    tokenRequest,
    channels: Object.keys(capability) as ArteesRealtimeChannel[],
  };
}

function recordEventInRing(evt: ArteesRealtimeEvent) {
  if (!globalRealtimeState.__arteesEventRing) globalRealtimeState.__arteesEventRing = [];
  const ring = globalRealtimeState.__arteesEventRing;
  ring.push(evt);
  if (ring.length > MAX_RING_EVENTS) {
    ring.splice(0, ring.length - MAX_RING_EVENTS);
  }
}

export async function publishRealtimeEvent(params: {
  channel: ArteesRealtimeChannel;
  type: string;
  orderId?: string;
  actorUserId?: string;
  actorName?: string;
  payload: Record<string, any>;
}): Promise<ArteesRealtimeEvent> {
  const evt: ArteesRealtimeEvent = {
    eventId: `evt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    seq: nextRealtimeSeq(),
    channel: params.channel,
    type: params.type,
    orderId: params.orderId,
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    payload: params.payload || {},
    ts: Date.now(),
  };

  recordEventInRing(evt);

  const client = getAblyRestClient();
  if (!client) return evt;

  try {
    const ch = client.channels.get(params.channel);
    await ch.publish(params.type, evt);
  } catch (err) {
    // Never fail/rollback a committed business transaction if Ably publish fails
    console.error('[RealtimePublishError]', params.channel, params.type, err);
    if (!globalRealtimeState.__arteesFailedEvents) globalRealtimeState.__arteesFailedEvents = [];
    globalRealtimeState.__arteesFailedEvents.push(evt);
    if (globalRealtimeState.__arteesFailedEvents.length > 50) {
      globalRealtimeState.__arteesFailedEvents.shift();
    }
  }

  return evt;
}

export async function getMissedRealtimeEvents(opts: {
  role: string;
  sinceSeq: number;
  requestedChannels?: string[];
}): Promise<{ events: ArteesRealtimeEvent[]; latestSeq: number; needsFullSync: boolean }> {
  const allowed = getAllowedChannelsForRole(opts.role);
  const targetChannels =
    opts.requestedChannels && opts.requestedChannels.length > 0
      ? allowed.filter((c) => opts.requestedChannels!.includes(c))
      : allowed;

  const byEventId = new Map<string, ArteesRealtimeEvent>();
  let needsFullSync = false;

  const ring = globalRealtimeState.__arteesEventRing || [];
  for (const evt of ring) {
    if (targetChannels.includes(evt.channel) && evt.seq > opts.sinceSeq) {
      byEventId.set(evt.eventId, evt);
    }
  }

  const client = getAblyRestClient();
  if (client && targetChannels.length > 0) {
    await Promise.all(
      targetChannels.map(async (channelName) => {
        try {
          const ch = client.channels.get(channelName);
          const page = await ch.history({ limit: 50 });
          const items = page?.items || [];
          let minSeqInHistory = Infinity;
          for (const msg of items) {
            const d = msg?.data as ArteesRealtimeEvent | undefined;
            if (d && d.eventId && typeof d.seq === 'number') {
              if (d.seq < minSeqInHistory) minSeqInHistory = d.seq;
              if (d.seq > opts.sinceSeq) {
                byEventId.set(d.eventId, d);
              }
            }
          }
          if (items.length >= 50 && minSeqInHistory > opts.sinceSeq) {
            needsFullSync = true;
          }
        } catch (err) {
          console.error('[RealtimeCatchupError]', channelName, err);
          needsFullSync = true;
        }
      })
    );
  }

  const events = Array.from(byEventId.values()).sort((a, b) => a.seq - b.seq);
  const latestSeq = events.length > 0 ? events[events.length - 1].seq : Math.max(opts.sinceSeq, globalRealtimeState.__arteesEventSeq || 0);
  return { events, latestSeq, needsFullSync };
}
