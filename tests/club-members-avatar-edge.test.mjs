// P1-c du brief compte/profil : retrait d'une photo par un admin (Edge Function `club-members`,
// action `remove-avatar`). La base décide (RPC appelée avec le JWT de l'admin), la function supprime
// les fichiers par l'API Storage et prévient la personne. Aucun réseau : doubles locaux.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { sharedRequire } from './helpers/shared-modules.mjs';

const transpile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const template = {};
vm.runInNewContext(transpile(await readFile(new URL('../supabase/functions/_shared/email-template.ts', import.meta.url), 'utf8')),
  { exports: template, URL, require: sharedRequire });
const js = transpile((await readFile(new URL('../supabase/functions/club-members/index.ts', import.meta.url), 'utf8'))
  .replace(/import \{ createClient \} from 'https:[^']+';/, ''));

async function removeAvatar({ rpc = { data: 'alice/v1', error: null }, storageError = null, storageFailures = Infinity, brevoOk = true, env = {}, body = {}, contact = null } = {}) {
  let storageCalls = 0;
  const effects = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }),
      admin: { getUserById: async () => ({ data: { user: { email: 'alice@example.test' } }, error: null }) },
    },
    rpc: async (name, args) => { effects.push(['rpc', name, args]); return rpc; },
    storage: { from: bucket => ({ remove: async paths => { effects.push(['remove', bucket, paths]);
      return { error: storageError && ++storageCalls <= storageFailures ? storageError : null }; } }) },
    from(table) {
      const filters = {};
      const q = {
        select() { return q; }, eq(key, value) { filters[key] = value; return q; }, maybeSingle() { return q; },
        then(resolve, reject) {
          const data = {
            clubs: { status: 'active', name: 'CAC Tennis' },
            club_members: filters.user_id === 'admin' ? { role: 'admin' } : { role: 'member' },
            profiles: { is_super_admin: false },
            club_settings: { config: { brand: { color: '#c8102e' }, ...(contact ? { contact: { email: contact } } : {}) } },
          }[table];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return q;
    },
  };
  const values = { SUPABASE_URL: 'https://x.invalid', SUPABASE_SERVICE_ROLE_KEY: 'k', BREVO_API_KEY: 'b', SIGNUP_FROM_EMAIL: 'club@feelike.pro', ...env };
  let serve;
  vm.runInNewContext(js, {
    exports: {}, Response, AbortSignal, URL, console: { ...console, error() {}, warn() {} }, createClient: () => client,
    require: name => (name === '../_shared/email-template.ts' ? template : sharedRequire(name)),
    Deno: { env: { get: key => values[key] }, serve: fn => { serve = fn; } },
    fetch: async (url, init) => { effects.push(['mail', url, JSON.parse(init.body)]); return new Response('{}', { status: brevoOk ? 201 : 500 }); },
  });
  const response = await serve(new Request('https://test.invalid', { method: 'POST', headers: { Authorization: 'Bearer jwt' },
    body: JSON.stringify({ club_id: 'club', action: 'remove-avatar', user_id: 'alice', reason: '  Contenu inapproprié ', ...body }) }));
  return { status: response.status, body: await response.json(), effects };
}

test('retrait : la base d’abord, puis les deux fichiers par l’API Storage, puis l’e-mail avec le motif', async () => {
  const { status, body, effects } = await removeAvatar();
  assert.equal(status, 200);
  assert.deepEqual(body, { success: true, email_sent: true });
  assert.deepEqual(JSON.parse(JSON.stringify(effects[0])), ['rpc', 'club_member_remove_avatar', { p_club: 'club', p_user: 'alice', p_reason: 'Contenu inapproprié' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(effects[1])), ['remove', 'avatars', ['alice/v1-512', 'alice/v1-128']]);
  const [, url, mail] = effects[2];
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
  assert.deepEqual(mail.to, [{ email: 'alice@example.test' }]);
  assert.equal(mail.subject, 'Votre photo de profil a été retirée');
  assert.match(mail.textContent, /CAC Tennis a retiré votre photo \(motif : Contenu inapproprié\)\. Vous pouvez en ajouter une autre\./);
});

test('retrait refusé par la base : ni fichier supprimé ni e-mail', async () => {
  for (const [message, error] of [['FORBIDDEN', 'Vous ne pouvez pas retirer cette photo.'], ['VALIDATION_ERROR', 'Choisissez un motif.']]) {
    const { status, body, effects } = await removeAvatar({ rpc: { data: null, error: { message } } });
    assert.equal(status, 400);
    assert.equal(body.error, error);
    assert.deepEqual(effects.map(e => e[0]), ['rpc']);
  }
  const none = await removeAvatar({ rpc: { data: null, error: null } });
  assert.equal(none.status, 400);
  assert.deepEqual(none.effects.map(e => e[0]), ['rpc']);
});

test('retrait fait même si Storage ou l’e-mail échouent ; la réponse dit si l’e-mail est parti', async () => {
  assert.deepEqual((await removeAvatar({ storageError: { message: 'down' } })).body, { success: true, email_sent: true });
  assert.deepEqual((await removeAvatar({ brevoOk: false })).body, { success: true, email_sent: false });
  const unset = await removeAvatar({ env: { BREVO_API_KEY: undefined } });
  assert.deepEqual(unset.body, { success: true, email_sent: false });
  assert.equal(unset.effects.some(e => e[0] === 'mail'), false);
});

test('motifs : liste fermée avant tout appel ; « Retrait demandé » n’est pas cité ; contact du club en réponse', async () => {
  for (const reason of ['Photo floue', '', 'Ne la représente pas']) {
    const { status, body, effects } = await removeAvatar({ body: { reason } });
    assert.equal(status, 400);
    assert.equal(body.error, 'Choisissez un motif.');
    assert.equal(effects.length, 0, 'ni base, ni fichier, ni e-mail');
  }
  const asked = await removeAvatar({ body: { reason: 'Retrait demandé' }, contact: 'contact@cac.test' });
  const mail = asked.effects.find(e => e[0] === 'mail')[2];
  assert.match(mail.textContent, /CAC Tennis a retiré votre photo\. Vous pouvez en ajouter une autre\./);
  assert.doesNotMatch(mail.textContent, /motif/);
  assert.match(mail.textContent, /Une question \? Écrivez à contact@cac\.test\./);
  assert.deepEqual(JSON.parse(JSON.stringify(mail.replyTo)), { email: 'contact@cac.test', name: 'CAC Tennis' });
  const none = (await removeAvatar()).effects.find(e => e[0] === 'mail')[2];
  assert.doesNotMatch(none.textContent, /Une question/);
  assert.equal(none.replyTo, undefined);
});

test('fichiers : un second essai si Storage échoue, jamais plus', async () => {
  const once = await removeAvatar({ storageError: { message: 'down' }, storageFailures: 1 });
  assert.equal(once.effects.filter(e => e[0] === 'remove').length, 2);
  const twice = await removeAvatar({ storageError: { message: 'down' } });
  assert.equal(twice.effects.filter(e => e[0] === 'remove').length, 2);
  assert.deepEqual(twice.body, { success: true, email_sent: true });
  assert.equal((await removeAvatar()).effects.filter(e => e[0] === 'remove').length, 1);
});
