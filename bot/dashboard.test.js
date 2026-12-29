import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardAction } from './dashboard.js';

const human = { id: '12', displayName: 'Nova', user: { username: 'nova' } };
const bot = { id: '13', user: { bot: true } };
function fixture(allowed = true) {
  const admin = { permissions: { has: () => allowed }, roles: { cache: new Map() } };
  const guild = { members: {
    fetch: async ({ user }) => ({ admin, 12: human, 13: bot })[user],
    list: async () => [human, bot],
    search: async ({ query }) => query === 'nov' ? [human] : [],
  } };
  const client = { guilds: { cache: new Map([['server', guild]]) } };
  return params => dashboardAction(client, { adminId: 'admin', guildId: 'server', ...params }, {
    getGuildConfig: async () => ({}),
    startFor: async (server, user, label) => {
      assert.equal(server, guild);
      assert.equal(user, human.user);
      assert.equal(label, 'Round 1');
      return { state: 'started', dmOk: true };
    },
  });
}
test('server roster and name search exclude bots without a voice connection', async () => {
  for (const query of ['', 'nov']) {
    const result = await fixture()({ query });
    assert.deepEqual(result.players, [{ id: '12', name: 'Nova', username: 'nova' }]);
  }
});
test('only authorized admins can start sessions for server members', async () => {
  const invite = { playerId: '12', matchLabel: 'Round 1' };
  assert.ok((await fixture(false)(invite)).error);
  assert.ok((await fixture()({ ...invite, guildId: 'other' })).error);
  assert.ok((await fixture()({ playerId: '13' })).error);
  assert.deepEqual(await fixture()(invite), { state: 'started', dmOk: true });
});
