'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = fs.readFileSync(path.join(__dirname, 'Mail.gs'), 'utf8');
const service = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const mailbox = 'updates@agileai.foundation';

function runtime(verificationStatus = 'accepted') {
  const requests = [];
  const props = new Map();
  const entryId = 'https://agileai.foundation/updates/entries/sample';
  const entry = {
    getChildText(key) { return {id: entryId, title: 'An example', summary: 'Published guidance'}[key]; },
    getChildren() { return [{getAttribute(key) { return {getValue: () => ({href: 'https://agileai.foundation/guide/', rel: 'alternate'}[key])}; }}]; }
  };
  const sendResponses = {send: true};
  const ctx = vm.createContext({
    Utilities: {Charset: {UTF_8: 'utf8'}, getUuid: () => 'test-boundary',
      base64Encode: value => Buffer.from(value).toString('base64'), base64EncodeWebSafe: value => Buffer.from(value).toString('base64url')},
    ScriptApp: {getOAuthToken: () => 'test-token'},
    PropertiesService: {getScriptProperties: () => ({getProperty: key => props.get(key), setProperty: (key, value) => props.set(key, value)})},
    LockService: {getScriptLock: () => ({waitLock() {}, releaseLock() {}})},
    XmlService: {getNamespace: () => null, parse: () => ({getRootElement: () => ({getChild: () => entry})})},
    UrlFetchApp: {fetch(url, options) {
      requests.push({url, options});
      if (url.endsWith('/messages/send') && !sendResponses.send) throw Error('Response lost');
      const data = url.endsWith('/settings/sendAs') ? {sendAs: [{sendAsEmail: mailbox, verificationStatus}]} : {id: 'sent-id'};
      return {getResponseCode: () => 200, getContentText: () => url.endsWith('/guide/') ? '<html></html>' : JSON.stringify(data)};
    }}
  });
  vm.runInContext(service, ctx);
  vm.runInContext(script, ctx);
  return {ctx, requests, props, entryId, sendResponses};
}

test('all notices have an email-safe Foundation logo and meaningful plain text', () => {
  const {ctx} = runtime();
  const token = 'a'.repeat(64) + '.' + 'b'.repeat(64);
  const confirm = 'https://agileai.foundation/updates/email/confirm/#';
  for (const [kind, details] of Object.entries({
    'confirm-subscribe': {url: confirm + 's.' + token}, 'confirm-unsubscribe': {url: confirm + 'u.' + token},
    subscribed: {}, unsubscribed: {}, publication: {url: 'https://agileai.foundation/guide/', title: '<Title>', summary: '<script>sample</script>'}
  })) {
    const parts = ctx.foundationMailParts_(kind, details);
    const body = ctx.foundationMailBody_(parts);
    assert.match(body.html, /src="https:\/\/agileai\.foundation\/shared\/foundation-email-logo.png"/);
    assert.match(body.html, /alt="Agile AI Foundation"/);
    assert.ok(body.text.includes(parts.url));
    assert.doesNotMatch(body.html, /<script>|LAAU/);
    if (kind === 'publication' || kind === 'subscribed') assert.match(body.html, /action=unsubscribe/);
    const mime = Buffer.from(ctx.foundationMailMime_('recipient@example.com', kind, details), 'base64url').toString();
    assert.match(mime, /multipart\/alternative/);
    for (const type of ['text/plain', 'text/html']) {
      const encoded = mime.split('Content-Type: ' + type + ';')[1].split('\r\n\r\n')[1].split('\r\n--foundation')[0];
      assert.equal(Buffer.from(encoded, 'base64').toString(), type === 'text/plain' ? body.text : body.html);
    }
  }
});

test('rejects unsafe recipients, wrong-action links, and non-Foundation URLs', () => {
  const {ctx} = runtime();
  for (const to of ['ok@example.com\r\nBcc: third@example.com', 'a@example.com,b@example.com', 'me <me@example.com>']) {
    assert.throws(() => ctx.foundationMailMime_(to, 'subscribed'), /Invalid Foundation recipient/);
  }
  assert.throws(() => ctx.foundationMailParts_('confirm-subscribe', {url: 'https://phishing.invalid/'}));
  assert.throws(() => ctx.foundationMailParts_('confirm-unsubscribe', {url: 'https://agileai.foundation/updates/email/confirm/#s.' + 'a'.repeat(64) + '.' + 'b'.repeat(64)}));
  assert.throws(() => ctx.foundationMailParts_('publication', {title: 'x', summary: 'y', url: 'https://agileai.foundation.example/'}));
});

test('sending needs an accepted Foundation sender and posts single-recipient MIME only', () => {
  const pending = runtime('pending');
  assert.throws(() => pending.ctx.foundationSendMail_('a@example.com', 'subscribed'), /Verify/);
  assert.equal(pending.requests.length, 1);
  const ready = runtime();
  assert.equal(ready.ctx.foundationSendMail_('a@example.com', 'subscribed'), 'sent-id');
  const mime = Buffer.from(JSON.parse(ready.requests.at(-1).options.payload).raw, 'base64url').toString();
  assert.match(mime, /From: Agile AI Foundation Publication Updates <updates@agileai.foundation>/);
  assert.ok(mime.includes('\r\nTo: a@example.com\r\n'));
});

test('the private publisher requires the selected feed ID and cannot resend on retry or unknown delivery', () => {
  for (const delivered of [true, false]) {
    const {ctx, props, requests, entryId, sendResponses} = runtime();
    assert.throws(() => ctx.publishSelectedFoundationEntry_(), /FOUNDATION_PUBLICATION_ID/);
    props.set('FOUNDATION_PUBLICATION_ID', entryId + '-other');
    assert.throws(() => ctx.publishSelectedFoundationEntry_(), /newest entry/);
    props.set('FOUNDATION_PUBLICATION_ID', entryId);
    sendResponses.send = delivered;
    if (delivered) assert.equal(ctx.publishSelectedFoundationEntry_(), 'sent-id');
    else assert.throws(() => ctx.publishSelectedFoundationEntry_(), /Response lost/);
    assert.throws(() => ctx.publishSelectedFoundationEntry_(), /existing sending record/);
    assert.equal(requests.filter(r => r.url.endsWith('/messages/send')).length, 1);
  }
});
