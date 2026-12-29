import { PermissionFlagsBits } from 'discord.js';

export async function dashboardAction(client, request, { getGuildConfig, startFor }) {
  const { guildId, adminId, after, query, playerId, matchLabel } = request;
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return { error: 'Bot unavailable on this server.' };
  const admin = await guild.members.fetch({ user: adminId, force: true });
  if (!admin.permissions.has(PermissionFlagsBits.ManageGuild)) {
    const cfg = await getGuildConfig(guildId);
    if (!cfg.adminRoleId || !admin.roles.cache.has(cfg.adminRoleId)) return { error: 'Admin access required.' };
  }
  if (playerId) {
    const member = await guild.members.fetch({ user: playerId, force: true });
    if (member.user.bot) return { error: 'Select a player.' };
    return startFor(guild, member.user, matchLabel || null);
  }
  let members;
  try {
    if (/^\d{17,20}$/.test(query)) {
      members = [await guild.members.fetch({ user: query, force: true })];
    } else {
      const page = query
        ? await guild.members.search({ query, limit: 50, cache: false })
        : await guild.members.list({ after, limit: 50, cache: false });
      members = [...page.values()];
    }
  } catch (err) {
    if (err.code === 10007) return { players: [] };
    if (err.status === 403) return { error: 'Enable Server Members Intent in the Discord Developer Portal or search by Discord ID.' };
    throw err;
  }
  return {
    after: !query && members.length === 50 ? members.at(-1).id : undefined,
    players: members.filter(m => !m.user.bot).map(m => ({
      id: m.id, name: m.displayName, username: m.user.username,
    })),
  };
}
