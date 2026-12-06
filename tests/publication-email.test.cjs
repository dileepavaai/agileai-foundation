'use strict';

const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHmac, randomUUID} = require('node:crypto');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const dir = join(__dirname, '../operations/publication-email');
const group = 'updates@agileai.foundation';
const reader = 'reader@example.org';

function sandbox() {
  let time = Date.UTC(2026, 11, 6);
  let locked = false;
  const state = {props: {}, members: new Map(), mail: [], writes: [], accepted: true};
  const groupName = key => assert.equal(key, group);
  const byId = id => [...state.members.values()].find(m => m.id === id);
  const response = (status, data) => ({getResponseCode: () => status, getContentText: () => JSON.stringify(data)});
  const directory = {
    list(key) { groupName(key); return {kind: 'admin#directory#members'}; },
    insert(data, key) {
      groupName(key); assert.equal(data.role, 'MEMBER');
      if (state.members.has(data.email)) throw Error('Already exists');
      const record = {...data, id: randomUUID(), type: 'USER'};
      state.members.set(data.email, record); state.writes.push('insert'); return {...record};
    },
    update(data, key, id) {
      groupName(key); const member = byId(id); assert.ok(member);
      Object.assign(member, data); state.writes.push('update'); return {...member};
    },
    remove(key, id) {
      groupName(key); const member = byId(id); assert.ok(member);
      state.members.delete(member.email); state.writes.push('remove');
    }
  };
  function fetch(url, opts) {
    assert.equal(opts.headers.Authorization, 'Bearer simulated');
    const u = new URL(url);
    if (u.hostname === 'admin.googleapis.com') {
      const match = /^\/admin\/directory\/v1\/groups\/([^/]+)\/members\/([^/]+)$/.exec(u.pathname);
      assert.ok(match); groupName(decodeURIComponent(match[1]));
      const key = decodeURIComponent(match[2]);
      const rec = state.members.get(key) || byId(key);
      return response(state.directoryError || (rec ? 200 : 404), rec || {});
    }
    assert.equal(u.hostname, 'gmail.googleapis.com');
    if (u.pathname.endsWith('/settings/sendAs')) return response(200, {sendAs: [
      {sendAsEmail: group, verificationStatus: state.accepted ? 'accepted' : 'pending'},
      {sendAsEmail: 'office@example.org', isPrimary: true}
    ]});
    assert.equal(u.pathname, '/gmail/v1/users/me/messages/send'); assert.equal(opts.method, 'post');
    if (state.sendError) return response(503, {error: 'Unavailable'});
    const mime = Buffer.from(JSON.parse(opts.payload).raw, 'base64url').toString('utf8');
    const boundary = /boundary="([^"]+)"/.exec(mime)[1];
    const [headers, ...parts] = mime.split('--' + boundary);
    function extract(type) {
      const block = parts.find(p => p.includes('Content-Type: ' + type + ';'));
      return Buffer.from(block.split('\r\n\r\n')[1].trim(), 'base64').toString('utf8');
    }
    state.mail.push({headers, html: extract('text/html'), text: extract('text/plain')});
    return response(200, {id: String(state.mail.length)});
  }

  const context = vm.createContext({
    Date: class extends Date { static now() { return time; } },
    Utilities: {getUuid: randomUUID, Charset: {UTF_8: 'utf8'},
      base64Encode: v => Buffer.from(v).toString('base64'),
      base64EncodeWebSafe: v => Buffer.from(v).toString('base64url'),
      computeHmacSha256Signature: (v, k) => Array.from(createHmac('sha256', k).update(v).digest())},
    LockService: {getScriptLock: () => ({
      tryLock() { if (locked) return false; locked = true; return true; },
      releaseLock() { assert.ok(locked); locked = false; }
    })},
    PropertiesService: {getScriptProperties: () => ({
      getProperties: () => ({...state.props}), getProperty: k => state.props[k] ?? null,
      setProperty: (k, v) => { state.props[k] = v; },
      setProperties: vals => Object.assign(state.props, vals),
      deleteProperty: k => { delete state.props[k]; }
    })},
    UrlFetchApp: {fetch}, ScriptApp: {getOAuthToken: () => 'simulated'},
    AdminDirectory: {Members: directory},
    HtmlService: {createHtmlOutput: html => ({
      html, setTitle() { return this; }, addMetaTag() { return this; }
    })}
  });
  for (const file of ['Mail.gs', 'Code.gs']) vm.runInContext(readFileSync(join(dir, file), 'utf8'), context, {filename: file});
  const post = body => context.doPost({parameter: body,
    parameters: Object.fromEntries(Object.entries(body).map(([k,v]) => [k, [v]]))}).html;
  return Object.assign(state, {
    request: (action, email = reader, extra = {}) => post({kind: 'request', action, email, website: '', ...extra}),
    confirm: token => post({kind: 'confirm', token}),
    get: token => context.doGet({parameter: {kind: 'confirm', token}}).html,
    token() {
      const m = this.mail.at(-1)?.text.match(/https:\/\/agileai\.foundation\/updates\/email\/confirm\/#([su]\.[a-f\d]{64}\.[a-f\d]{64})/);
      assert.ok(m, 'expected a mailed first-party confirmation URL'); return m[1];
    },
    add(role = 'MEMBER', type = 'USER', delivery_settings = 'ALL_MAIL') {
      this.members.set(reader, {email: reader, role, type, delivery_settings, id: randomUUID()});
    },
    advance(minutes) { time += minutes * 60 * 1000; },
    hold(yes) { locked = yes; }
  });
}

test('confirmed subscribe and unsubscribe send branded proofs and receipts with no mutation on GET', () => {
  const s = sandbox();
  for (const action of ['subscribe','unsubscribe']) {
    s.request(action); const token = s.token(); const before = s.writes.length;
    s.get(token); assert.equal(s.writes.length, before);
    s.confirm(token); assert.equal(s.members.has(reader), action === 'subscribe');
    const count = s.mail.length; s.confirm(token); assert.equal(s.mail.length,count);
  }
  assert.deepEqual(s.writes,['insert','remove']); assert.equal(s.mail.length,4);
  for (const m of s.mail) {
    assert.match(m.headers, /From: Agile AI Foundation Publication Updates <updates@agileai\.foundation>/);
    assert.match(m.headers, /To: reader@example\.org/);
    assert.match(m.html, /src="https:\/\/agileai\.foundation\/shared\/foundation-email-logo\.png"/);
    assert.ok(m.text.includes('Agile AI Foundation'));
  }
});

test('duplicate requests, expiry and competing opposite intents', () => {
  const s = sandbox();
  s.request('subscribe'); const join = s.token();
  s.request('subscribe'); assert.equal(s.mail.length, 1);
  s.request('unsubscribe'); const leave = s.token();
  s.confirm(leave); s.confirm(join);
  assert.deepEqual(s.writes, []); assert.equal(s.mail.length, 3);
  s.advance(24*60+1);
  s.request('subscribe'); const expired = s.token(); s.advance(24*60+1); s.confirm(expired);
  assert.deepEqual(s.writes, []);
});

test('direct existing subscribers keep their existing digest preference on subscribe', () => {
  const s = sandbox(); s.add('MEMBER','USER','DIGEST');
  s.request('subscribe'); s.confirm(s.token());
  assert.equal(s.members.get(reader).delivery_settings,'DIGEST'); assert.deepEqual(s.writes, []);
  s.request('unsubscribe'); s.confirm(s.token()); assert.deepEqual(s.writes, ['remove']);
});

test('a member with disabled delivery can explicitly subscribe again', () => {
  const s = sandbox(); s.add('MEMBER','USER','NONE');
  s.request('subscribe'); s.confirm(s.token());
  assert.equal(s.members.get(reader).delivery_settings,'ALL_MAIL');
  assert.deepEqual(s.writes,['update']);
});

test('group owners, managers and nested groups keep their role and membership', () => {
  for (const [role,type] of [['OWNER','USER'],['MANAGER','USER'],['MEMBER','GROUP']]) {
    const s = sandbox(); s.add(role,type);
    s.request('unsubscribe'); s.confirm(s.token());
    assert.equal(s.members.get(reader).role,role); assert.equal(s.mail.length,1);
    assert.deepEqual(s.writes,[]);
  }
});

test('operational errors preserve membership; confirmed delivery is retryable', () => {
  const s=sandbox(); s.add();
  s.request('unsubscribe'); const leave=s.token();
  s.directoryError=403; s.confirm(leave); assert.equal(s.members.has(reader), true);
  s.directoryError=null; s.sendError=true; s.confirm(leave); assert.equal(s.members.has(reader),false);
  s.sendError=false; s.confirm(leave); assert.deepEqual(s.writes,['remove']); assert.equal(s.mail.length,2);
});

test('verified sender and named recipient protections apply to web requests', () => {
  const s = sandbox();
  s.accepted=false; s.request('subscribe'); assert.equal(s.mail.length,0);
  s.accepted=true;
  for(const address of [group,'updates+subscribe@agileai.foundation','updates+unsubscribe@agileai.foundation','updates@googlegroups.com','bad']) s.request('subscribe',address);
  s.request('subscribe','bot@example.org',{website:'filled'});
  s.hold(true); s.request('unsubscribe','user@example.org'); s.hold(false);
  assert.equal(s.mail.length,0); assert.deepEqual(s.writes,[]);
});

test('Group-native opt-out followed by a new Foundation opt-in', () => {
  const s=sandbox(); s.request('subscribe'); s.confirm(s.token());
  s.members.delete(reader); // A previously delivered Google Group unsubscribe link was used.
  s.advance(11); s.request('subscribe'); s.confirm(s.token());
  assert.equal(s.members.has(reader),true); assert.deepEqual(s.writes,['insert','insert']);
});

test('a failed proof can be retried without waiting a full request cooldown', () => {
  const s=sandbox(); s.sendError=true; s.request('subscribe'); assert.equal(s.mail.length,0);
  s.advance(2); s.sendError=false; s.request('subscribe'); s.confirm(s.token());
  assert.equal(s.members.has(reader),true);
});

test('editor commands accept only the authenticated deployer without arguments', () => {
  let active = '';
  let effective = 'publisher@agileai.foundation';
  const ctx = vm.createContext({Session: {
    getActiveUser: () => ({getEmail: () => active}),
    getEffectiveUser: () => ({getEmail: () => effective})
  }});
  vm.runInContext(readFileSync(join(dir, 'Code.gs'), 'utf8'), ctx);
  const calls = [];
  const names = ['foundationPublicationSetup', 'testFoundationPublication', 'publishSelectedFoundationEntry'];
  for (const name of names) ctx[name + '_'] = () => calls.push(name);
  for (const name of names) {
    for (active of ['', 'reader@example.org']) assert.throws(() => ctx[name](), /deploying Workspace account/);
    active = effective;
    assert.throws(() => ctx[name](undefined), /without arguments/);
    assert.throws(() => ctx[name]({}), /without arguments/);
    ctx[name]();
  }
  effective = '';
  active = '';
  assert.throws(() => ctx.foundationPublicationSetup(), /deploying Workspace account/);
  assert.deepEqual(calls, names);
});
