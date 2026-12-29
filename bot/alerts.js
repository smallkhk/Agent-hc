// Posts worker alerts to the guild's alert channel and handles the admin buttons.
import path from 'node:path';
import { access, stat } from 'node:fs/promises';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { config } from '../api/config.js';
import {
  alertMessageRef,
  CLIPS_CHANNEL,
  EVENTS_CHANNEL,
  LLM_CHANNEL,
  rememberAlertMessage,
  subscribe,
} from '../api/lib/bus.js';
import { AI_ADMIN_ID, getEvent } from '../api/lib/events.js';
import { RESOLVED_CHANNEL, resolveAlert } from '../api/lib/resolve.js';
import { getGuildConfig } from '../api/lib/guildConfig.js';
import { COLORS } from './embeds.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // Discord's limit for bots in unboosted servers

export const RULE_TEXT = {
  SCREEN_CUT_OFF: 'Screen partly out of frame',
  SCREEN_TOO_SMALL: 'Screen too small (camera too far)',
  SCREEN_NOT_FOUND: 'Screen not visible',
  SCREEN_DARK: 'Screen off or too dark',
  GLARE: 'Glare hides the screen',
  FEED_FROZEN: 'Camera feed frozen',
  STREAM_DROPPED: 'Hand cam disconnected',
  FEED_LOOPED: 'Feed looped / replayed',
  SCENE_CHANGED: 'Camera scene changed',
  mod_menu: 'Mod menu on screen',
  esp_overlay: 'ESP overlay on screen',
  unknown_overlay: 'Unknown overlay on screen',
  cheat_text: 'Cheat text on screen',
  sideload_app: 'Sideloading / modding app on screen',
  shortcuts_app: 'iOS Shortcuts in use (possible config cheat)',
  duplicate_codm: 'Two CODM apps on screen',
};

const RESOLVED_TEXT = {
  confirmed: '✅ Confirmed',
  false_positive: '👍 False positive',
  ignored: '🔕 Ignored for 10 min',
};

function resolvedEmbed(message, action, adminId, via = '') {
  const by = adminId === AI_ADMIN_ID ? '🤖 AI check (an admin can still overrule it)' : `<@${adminId}>${via}`;
  return EmbedBuilder.from(message.embeds[0])
    .setColor(action === 'confirmed' ? COLORS.bad : COLORS.idle)
    .addFields({ name: 'Resolved', value: `${RESOLVED_TEXT[action]} by ${by}` });
}

async function storedFile(rel) {
  if (!rel) return null;
  const root = path.resolve(config.STORAGE_DIR);
  const full = path.resolve(root, rel);
  if (!full.startsWith(root + path.sep)) return null;
  return access(full).then(() => full, () => null);
}

export async function alertMessage(e) {
  const violation = e.severity === 'violation';
  const title = e.type === 'cheat_text' ? '🔎 Review needed' : (violation ? '❌ Violation' : '⚠️ Warning');
  const ts = Math.floor(new Date(e.ts).getTime() / 1000);
  const embed = new EmbedBuilder()
    .setColor(violation ? COLORS.bad : COLORS.warn)
    .setTitle(`${title}: ${RULE_TEXT[e.type] ?? e.type}`)
    .addFields(
      { name: 'Player', value: `<@${e.discordUserId}>`, inline: true },
      { name: 'Match', value: e.matchLabel || '—', inline: true },
      { name: 'When', value: `<t:${ts}:T> (<t:${ts}:R>)`, inline: true },
    )
    .setFooter({ text: `${e.type} · event ${e.id} · session ${e.sessionId}` });
  if (e.detail) embed.addFields({ name: '📝 Seen on screen', value: e.detail });
  if (e.llmVerdict) embed.addFields({ name: '🤖 AI second opinion', value: e.llmVerdict });

  const files = [];
  const frame = await storedFile(e.framePath);
  if (frame) {
    files.push(new AttachmentBuilder(frame, { name: 'frame.jpg' }));
    embed.setImage('attachment://frame.jpg');
  }
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`hc:confirm:${e.id}`).setLabel('Confirm').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`hc:fp:${e.id}`).setLabel('False positive').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`hc:ignore:${e.id}`).setLabel('Ignore 10m').setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [row], files, allowedMentions: { parse: [] } };
}

async function postAlert(client, eventId) {
  const e = await getEvent(eventId);
  if (!e) return;
  const { alertChannelId } = await getGuildConfig(e.discordGuildId);
  if (!alertChannelId) return;
  const channel = await client.channels.fetch(alertChannelId);
  const message = await channel?.send(await alertMessage(e));
  if (message) await rememberAlertMessage(e.id, channel.id, message.id);
}

// The 20 s clip is cut ~13 s after the alert; it goes in as a reply so the alert isn't held back.
async function postClip(client, eventId) {
  const e = await getEvent(eventId);
  const ref = e && (await alertMessageRef(e.id));
  const clip = ref && (await storedFile(e.clipPath));
  if (!clip) return;
  const channel = await client.channels.fetch(ref.channelId);
  const alert = await channel?.messages.fetch(ref.messageId).catch(() => null);
  if (!alert) return;
  const { size } = await stat(clip);
  if (size > MAX_UPLOAD_BYTES) {
    await alert.reply({ content: `🎬 Clip saved (${(size / 1e6).toFixed(1)} MB, too big for Discord): \`${e.clipPath}\`` });
    return;
  }
  await alert.reply({
    content: '🎬 20 s clip (10 s before, 10 s after)',
    files: [new AttachmentBuilder(clip, { name: `event-${e.id}.mp4` })],
    allowedMentions: { parse: [] },
  });
}

export async function startAlerts(client) {
  const handle = (what, fn) => async ({ eventId }) => {
    try {
      await fn(client, eventId);
    } catch (err) {
      console.error(`${what} for event ${eventId} failed:`, err.message);
    }
  };
  await subscribe(EVENTS_CHANNEL, handle('alert', postAlert));
  await subscribe(CLIPS_CHANNEL, handle('clip', postClip));
  await subscribe(LLM_CHANNEL, handle('second opinion', addSecondOpinion));
  await subscribe(RESOLVED_CHANNEL, async (m) => {
    try {
      await markResolved(client, m);
    } catch (err) {
      console.error(`resolve update for event ${m.eventId} failed:`, err.message);
    }
  });
}

// The verdict usually lands a few seconds after the alert: add it to the posted embed.
async function addSecondOpinion(client, eventId) {
  const e = await getEvent(eventId);
  const ref = e?.llmVerdict && (await alertMessageRef(eventId));
  if (!ref) return;
  const channel = await client.channels.fetch(ref.channelId);
  const message = await channel?.messages.fetch(ref.messageId).catch(() => null);
  if (!message || message.embeds[0]?.fields.some((f) => f.name.includes('second opinion'))) return;
  const embed = EmbedBuilder.from(message.embeds[0]).addFields({ name: '🤖 AI second opinion', value: e.llmVerdict });
  await message.edit({ embeds: [embed], allowedMentions: { parse: [] } });
}

// Resolved on the dashboard: take the buttons off the Discord alert too.
async function markResolved(client, { eventId, action, adminId }) {
  const ref = await alertMessageRef(eventId);
  if (!ref) return;
  const channel = await client.channels.fetch(ref.channelId);
  const message = await channel?.messages.fetch(ref.messageId).catch(() => null);
  if (!message) return;
  await message.edit({
    embeds: [resolvedEmbed(message, action, adminId, ' (dashboard)')],
    components: adminId === AI_ADMIN_ID ? message.components : [], // keep the buttons so admins can overrule
    allowedMentions: { parse: [] },
  });
}

// customId: hc:<confirm|fp|ignore>:<eventId>. isAdmin is the same check as admin commands.
export async function handleAlertButton(interaction, isAdmin) {
  const [, key, id] = interaction.customId.split(':');
  const eventId = Number(id);
  if (!['confirm', 'fp', 'ignore'].includes(key) || !Number.isInteger(eventId)) return;
  if (!(await isAdmin(interaction))) {
    return interaction.reply({ content: 'Only admins can resolve alerts.', flags: MessageFlags.Ephemeral });
  }
  const e = await getEvent(eventId);
  if (!e || e.discordGuildId !== interaction.guildId) return;

  const { ok, event } = await resolveAlert(eventId, key, interaction.user.id, { source: 'discord' });
  if (!ok) {
    return interaction.reply({
      content: `Already resolved (${event.adminAction}) by <@${event.adminId}>.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  }
  await interaction.update({
    embeds: [resolvedEmbed(interaction.message, event.adminAction, interaction.user.id)],
    components: [],
    allowedMentions: { parse: [] },
  });
}
