// Redis pub-sub between the API, the vision worker and the bot.
// Channel handcam:sessions carries {type: live|ended|stale, sessionId, discordGuildId, discordUserId, matchLabel}.
import { createClient } from 'redis';
import { config } from '../config.js';

export const SESSIONS_CHANNEL = 'handcam:sessions';
// {eventId} for each warning/violation that should alert admins.
export const EVENTS_CHANNEL = 'handcam:events';
// {eventId} for every stored event, info included (dashboard timeline).
export const DASHBOARD_CHANNEL = 'handcam:dashboard';
// {eventId} once the LLM second opinion is stored on the event.
export const LLM_CHANNEL = 'handcam:llm';
// {eventId} once the 20 s clip for an alert is cut.
export const CLIPS_CHANNEL = 'handcam:clips';

let client = null;

function connect() {
  client ??= createClient({ url: config.REDIS_URL })
    .on('error', (err) => console.error('redis:', err.message))
    .connect();
  return client;
}

// Best effort: a Redis outage must not fail the request that triggered the message.
export async function publish(message, channel = SESSIONS_CHANNEL) {
  if (!config.REDIS_URL) return;
  try {
    await (await connect()).publish(channel, JSON.stringify(message));
  } catch (err) {
    console.error(`publish to ${channel} failed:`, err.message);
  }
}

export async function subscribe(channel, onMessage) {
  if (!config.REDIS_URL) return null;
  const sub = createClient({ url: config.REDIS_URL }).on('error', (err) => console.error('redis:', err.message));
  await sub.connect();
  await sub.subscribe(channel, (raw) => {
    try {
      onMessage(JSON.parse(raw));
    } catch (err) {
      console.error(`bad message on ${channel}:`, err.message);
    }
  });
  return sub;
}

// "Ignore 10m": alerts of one type for one session are stored but not posted.
const muteKey = (sessionId, type) => `handcam:mute:${sessionId}:${type}`;

export async function mute(sessionId, type, seconds) {
  if (!config.REDIS_URL) return;
  await (await connect()).set(muteKey(sessionId, type), '1', { EX: seconds });
}

export async function isMuted(sessionId, type) {
  if (!config.REDIS_URL) return false;
  try {
    return Boolean(await (await connect()).exists(muteKey(sessionId, type)));
  } catch {
    return false; // fail open: better a duplicate alert than a missed one
  }
}

// Discord message that carries an event's alert, so the clip can be posted as a reply.
const alertKey = (eventId) => `handcam:alertmsg:${eventId}`;

export async function rememberAlertMessage(eventId, channelId, messageId) {
  if (!config.REDIS_URL) return;
  await (await connect()).set(alertKey(eventId), `${channelId}:${messageId}`, { EX: 7 * 24 * 3600 });
}

export async function alertMessageRef(eventId) {
  if (!config.REDIS_URL) return null;
  const v = await (await connect()).get(alertKey(eventId));
  if (!v) return null;
  const [channelId, messageId] = v.split(':');
  return { channelId, messageId };
}

// Only player metadata and delivery status cross the bus. Links stay in the bot.
const requests = 'handcam:picker:requests';
const replies = 'handcam:picker:replies';
const pending = new Map();
let listener;

export async function askBot(payload) {
  if (!config.REDIS_URL) throw new Error('Redis unavailable');
  listener ??= subscribe(replies, ({ id, result }) => pending.get(id)?.(result))
    .catch(err => { listener = null; throw err; });
  // Include initial subscription time in the request deadline.
  const id = crypto.randomUUID();
  const expires = Date.now() + 15000;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Bot timeout'));
    }, 15000);
    pending.set(id, result => {
      clearTimeout(timer);
      pending.delete(id);
      resolve(result);
    });
    listener.then(() => {
      if (pending.has(id)) return publish({ id, expires, payload }, requests);
    }).catch(err => {
      clearTimeout(timer);
      pending.delete(id);
      reject(err);
    });
  });
}

export function handleBotRequests(handle) {
  return subscribe(requests, async ({ id, expires, payload }) => {
    try {
      if (Date.now() >= expires) return;
      // Only one bot replica should deliver a given request.
      if (!await (await connect()).set('handcam:picker:' + id, '1', { NX: true, EX: 30 })) return;
      if (Date.now() >= expires) return;
      await publish({ id, result: await handle(payload) }, replies);
    } catch {
      await publish({ id, result: { error: 'Discord request failed. Check membership and bot permissions.' } }, replies);
    }
  });
}

export const checkQuota = config.REDIS_URL ? {
  async eval(...args) { return (await connect()).eval(...args); }
} : null;
