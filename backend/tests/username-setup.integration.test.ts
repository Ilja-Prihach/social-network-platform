import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoveryFixture } from './discovery.fixture';

test('username setup is actor-bound, atomic, unique and resumable', async (t) => {
  const f = await discoveryFixture();
  const origin = 'http://localhost:3000';
  const me = async (actor = f.owner) => (await f.get('/auth/me', actor.headers)).json();
  const put = (userName: string, actor = f.owner, expected = actor.id, from = origin, extra = {}) =>
    fetch(`${f.base}/users/profile/username`, {
      method: 'PUT', headers: { ...actor.headers, Origin: from, 'Content-Type': 'application/json',
        'X-CSRF-Protection': '1', 'X-Expected-Viewer': expected }, body: JSON.stringify({ userName, ...extra }),
    });
  const row = async (id = f.owner.id) => (await f.db.query('SELECT * FROM profiles WHERE account_id=$1', [id])).rows[0];
  try {
    await t.test('private me reports explicit pending state; public profile never exposes the flag', async () => {
      assert.equal((await me()).usernameSetupRequired, false);
      await f.db.query('UPDATE profiles SET username_setup_required=true WHERE account_id=$1', [f.owner.id]);
      assert.equal((await me()).usernameSetupRequired, true);
      const publicProfile = await f.get(`/profiles/${f.owner.profileId}`, f.other.headers);
      assert.equal(publicProfile.status, 200);
      assert.equal('usernameSetupRequired' in await publicProfile.json(), false);
    });
    await t.test('origin, actor, strict fields and username validation reject without mutation', async () => {
      const before = await row();
      assert.equal((await put('New_Name', f.owner, f.owner.id, 'https://evil.test')).status, 403);
      assert.equal((await put('New_Name', f.owner, f.other.id)).status, 409);
      assert.equal((await put('New_Name', f.owner, f.owner.id, origin, { usernameSetupRequired: false })).status, 400);
      const invalid = await put('bad name');
      assert.equal(invalid.status, 400);
      assert.ok((await invalid.json()).error.fields.userName);
      const guest = await fetch(`${f.base}/users/profile/username`, { method: 'PUT',
        headers: { Origin: origin, 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify({ userName: 'New_Name' }) });
      assert.equal(guest.status, 401);
      assert.deepEqual(await row(), before);
    });
    await t.test('occupied name preserves pending; save touches only name and flag and exact retry is idempotent', async () => {
      const before = await row();
      const taken = await put('feedfriend');
      assert.equal(taken.status, 409);
      assert.equal((await taken.json()).error.code, 'USERNAME_UNAVAILABLE');
      assert.deepEqual(await row(), before);
      assert.equal((await put(' Chosen_Name ')).status, 204);
      const saved = await row();
      assert.deepEqual(saved, { ...before, user_name: 'Chosen_Name', username_setup_required: false });
      assert.equal((await me()).usernameSetupRequired, false);
      assert.equal((await me()).userName, 'Chosen_Name');
      assert.equal((await put('Chosen_Name')).status, 204);
      assert.equal((await put('Must_Not_Replace')).status, 409);
      assert.deepEqual(await row(), saved);
    });
    await t.test('established profile is never renamed by the onboarding mutation', async () => {
      const before = await row(f.other.id);
      const response = await put('Unrequested_Name', f.other);
      assert.equal(response.status, 409);
      assert.equal((await response.json()).error.code, 'USERNAME_SETUP_COMPLETED');
      assert.deepEqual(await row(f.other.id), before);
    });
    await t.test('same-name concurrent claims allow one winner; same-actor completion cannot overwrite the first choice', async () => {
      await f.db.query('UPDATE profiles SET username_setup_required=true WHERE account_id=ANY($1::uuid[])', [[f.other.id, f.followed.id]]);
      const claims = await Promise.all([put('Unique_Choice', f.other), put('Unique_Choice', f.followed)]);
      assert.deepEqual(claims.map((response) => response.status).sort(), [204, 409]);
      const rows = (await f.db.query('SELECT user_name,username_setup_required FROM profiles WHERE account_id=ANY($1::uuid[])', [[f.other.id, f.followed.id]])).rows;
      assert.equal(rows.filter((profile) => profile.user_name === 'Unique_Choice' && !profile.username_setup_required).length, 1);
      assert.equal(rows.filter((profile) => profile.username_setup_required).length, 1);
      await f.db.query('UPDATE profiles SET username_setup_required=true WHERE account_id=$1', [f.owner.id]);
      const competing = await Promise.all([put('First_Choice'), put('Second_Choice')]);
      assert.deepEqual(competing.map((response) => response.status).sort(), [204, 409]);
      assert.equal((await row()).username_setup_required, false);
    });
  } finally { await f.close(); }
});
