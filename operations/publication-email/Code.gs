// Public web app, executed as the Workspace deployer. Memberships live in Google Groups.
// Script Properties hold short-lived mailbox proofs, never a second subscriber list.
const FDN_GROUP_ = 'updates@agileai.foundation';
const FDN_EMAIL_PAGE_ = 'https://agileai.foundation/updates/email/';
const FDN_DAY_ = 24 * 60 * 60 * 1000;
const FDN_COOLDOWN_ = 10 * 60 * 1000;
const FDN_PROOF_LIMIT_ = 240; // Rolling 24-hour budget; reserve capacity for receipts.
const FDN_RECORD_ = 'foundation.proof.';
const FDN_KEY_ = 'foundation.mailbox-key';
const FDN_USAGE_ = 'foundation.request-budget';

// Editor commands must never delegate privileged operations to a web-app visitor.
function foundationRequireOperator_(args) {
  const actor = Session.getActiveUser().getEmail();
  const deployer = Session.getEffectiveUser().getEmail();
  if (args.length !== 0 || !actor || !deployer || actor !== deployer) {
    throw new Error('Run this command from the deploying Workspace account without arguments.');
  }
}

function foundationPublicationSetup() {
  foundationRequireOperator_(arguments);
  return foundationPublicationSetup_();
}

function testFoundationPublication() {
  foundationRequireOperator_(arguments);
  return testFoundationPublication_();
}

function publishSelectedFoundationEntry() {
  foundationRequireOperator_(arguments);
  return publishSelectedFoundationEntry_();
}

function foundationPublicationSetup_() {
  foundationMailPreflight_();
  AdminDirectory.Members.list(FDN_GROUP_, {maxResults: 1, fields: 'kind'});
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    foundationKey_(PropertiesService.getScriptProperties());
    const installed = ScriptApp.getProjectTriggers().some(function (trigger) {
      return trigger.getHandlerFunction() === 'foundationCleanupDaily_';
    });
    if (!installed) ScriptApp.newTrigger('foundationCleanupDaily_').timeBased().everyDays(1).create();
  } finally {
    lock.releaseLock();
  }
  return 'Foundation group and sender verified. Daily expiry cleanup is configured.';
}

function foundationCleanupDaily_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { foundationPrune_(PropertiesService.getScriptProperties(), Date.now()); }
  finally { lock.releaseLock(); }
}

function doGet() {
  // Email scanners, previews and reloads can fetch this URL without changing a membership.
  return foundationPage_('Publication email preferences', 'Open the Foundation email page to subscribe or unsubscribe.');
}

function doPost(event) {
  const fields = event && event.parameters;
  if (!fields || Object.keys(fields).some(function (k) {
    return !Array.isArray(fields[k]) || fields[k].length !== 1;
  })) return foundationPage_('Invalid request', 'Start again from the Foundation email page.');
  const body = event.parameter;
  if (body.kind !== 'request' && body.kind !== 'confirm') {
    return foundationPage_('Invalid request', 'Start again from the Foundation email page.');
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return foundationBusy_();
  try {
    const props = PropertiesService.getScriptProperties();
    const now = Date.now();
    return body.kind === 'confirm'
      ? foundationConfirm_(props, body.token || '', now)
      : foundationRequest_(props, body, now);
  } catch (error) {
    // Directory and mail errors can contain an address. Never expose or log the exception.
    return foundationBusy_();
  } finally {
    lock.releaseLock();
  }
}

function foundationRequest_(props, body, now) {
  if (body.website) return foundationCheckInbox_();
  if (!['subscribe', 'unsubscribe'].includes(body.action)) {
    return foundationPage_('Choose an option', 'Choose Subscribe or Unsubscribe on the Foundation email page.');
  }
  const email = String(body.email || '').trim().toLowerCase();
  if (!foundationValidAddress_(email)) {
    return foundationPage_('Check the email address', 'Enter one individual email address on the Foundation email page.');
  }
  // Never send proofs into the announcement group, to its command handlers, or to a Google Group.
  if (/^updates(?:[+][^@]*)?@agileai[.]foundation$/.test(email) || email.endsWith('@googlegroups.com')) {
    return foundationCheckInbox_();
  }
  const key = foundationKey_(props);
  const id = foundationId_(key, email, body.action);
  let record = foundationLoad_(props, id);
  if (record && now < record.until && (now < record.nextSend || record.sends >= 3 || record.phase === 'receipt')) {
    return record.sendFailed ? foundationBusy_() : foundationCheckInbox_();
  }
  let budget = JSON.parse(props.getProperty(FDN_USAGE_) || 'null');
  if (!budget || now >= budget.until) {
    foundationPrune_(props, now);
    budget = { until: now + FDN_DAY_, count: 0 };
  }
  if (budget.count >= FDN_PROOF_LIMIT_) return foundationBusy_();
  // Reuse a pending nonce: requesting another email cannot invalidate a link already delivered.
  if (!record || now >= record.until || record.phase === 'done') {
    const sends = record && now < record.until ? record.sends : 0;
    record = { email: email, action: body.action, nonce: Utilities.getUuid() + Utilities.getUuid(),
      phase: 'proof', until: now + FDN_DAY_, sends: sends };
  }
  record.nextSend = now + FDN_COOLDOWN_;
  record.sends++;
  budget.count++;
  props.setProperties({ [FDN_USAGE_]: JSON.stringify(budget), [FDN_RECORD_ + id]: JSON.stringify(record) });
  const url = FDN_EMAIL_PAGE_ + 'confirm/#' + foundationToken_(key, id, record);
  try {
    foundationSendMail_(email, 'confirm-' + body.action, {url: url});
  } catch (error) {
    record.sendFailed = true;
    record.nextSend = now + 60000;
    record.sends--; // Keep the per-address proof usable after a transport outage.
    props.setProperty(FDN_RECORD_ + id, JSON.stringify(record));
    throw error;
  }
  if (record.sendFailed) {
    delete record.sendFailed;
    props.setProperty(FDN_RECORD_ + id, JSON.stringify(record));
  }
  return foundationCheckInbox_();
}

function foundationConfirm_(props, token, now) {
  const match = /^([su])\.([0-9a-f]{64})\.([0-9a-f]{64})$/.exec(token);
  if (!match) return foundationInvalidLink_();
  const id = match[2];
  const record = foundationLoad_(props, id);
  const key = props.getProperty(FDN_KEY_);
  if (!key || !record || now >= record.until || !foundationEqual_(foundationToken_(key, id, record), token)) {
    return foundationInvalidLink_();
  }
  const subscribing = record.action === 'subscribe';
  if (record.phase === 'done') {
    return foundationPage_('Request already completed', subscribing
      ? 'This link already confirmed your subscription request. To change your preferences, use the Foundation email page.'
      : 'This link already confirmed your unsubscribe request. To change your preferences, use the Foundation email page.');
  }
  if (record.phase === 'proof') {
    if (!foundationSetMembership_(record.email, subscribing)) {
      return foundationPage_('Membership needs review',
        'This address has a special role or belongs to a group. Contact the Foundation group owner for help.');
    }
    // Invalidate any older proof of the opposite intent before releasing the lock.
    const opposite = foundationId_(key, record.email, subscribing ? 'unsubscribe' : 'subscribe');
    props.deleteProperty(FDN_RECORD_ + opposite);
    // A retry after an email outage delivers the receipt without undoing a later membership change.
    record.phase = 'receipt';
    props.setProperty(FDN_RECORD_ + id, JSON.stringify(record));
  }
  foundationSendMail_(record.email, subscribing ? 'subscribed' : 'unsubscribed', {});
  record.phase = 'done';
  // The replay record only needs enough information to authenticate the link and show success.
  delete record.email;
  props.setProperty(FDN_RECORD_ + id, JSON.stringify(record));
  return foundationSuccess_(subscribing);
}

function foundationSetMembership_(email, subscribing) {
  let member = foundationMember_(email);
  if (member && (member.type !== 'USER' || member.role !== 'MEMBER')) return false;
  if (subscribing && member && ['NONE', 'DISABLED'].includes(member.delivery_settings)) {
    // A member who deliberately re-subscribed may previously have turned delivery off.
    // Updating the delivery preference alone preserves the existing role.
    AdminDirectory.Members.update({delivery_settings: 'ALL_MAIL'}, FDN_GROUP_, member.id);
    return true;
  }
  if (subscribing && !member) {
    try {
      member = AdminDirectory.Members.insert({email: email, role: 'MEMBER', delivery_settings: 'ALL_MAIL'}, FDN_GROUP_);
    } catch (error) {
      // A successful concurrent insert or a response lost after insert is safe to resume.
      member = foundationMember_(email);
      if (!member) throw error;
      return member.type === 'USER' && member.role === 'MEMBER';
    }
    if (member.type !== 'USER' || member.role !== 'MEMBER') {
      // Directory may resolve an external address to a group. Revert only our brand-new nested insertion.
      if (member.type === 'GROUP' && member.role === 'MEMBER') {
        const current = foundationMember_(email);
        if (current && current.id === member.id && current.role === 'MEMBER' && current.type === 'GROUP') {
          AdminDirectory.Members.remove(FDN_GROUP_, current.id);
        }
      }
      return false;
    }
  } else if (!subscribing && member) {
    try { AdminDirectory.Members.remove(FDN_GROUP_, member.id); }
    catch (error) { if (foundationMember_(email)) throw error; }
  }
  return true;
}

function foundationMember_(email) {
  // Using the REST status for lookup avoids treating permissions, group errors or timeouts as an absent member.
  const url = 'https://admin.googleapis.com/admin/directory/v1/groups/' + encodeURIComponent(FDN_GROUP_)
    + '/members/' + encodeURIComponent(email);
  const response = UrlFetchApp.fetch(url, {headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()},
    muteHttpExceptions: true, followRedirects: false});
  const status = response.getResponseCode();
  if (status === 404) {
    // The API also returns 404 for an absent group. Verify the configured group exists and can be read.
    AdminDirectory.Members.list(FDN_GROUP_, {maxResults: 1, fields: 'kind'});
    return null;
  }
  if (status !== 200) throw new Error('Directory unavailable');
  const member = JSON.parse(response.getContentText());
  if (!member.id || !member.type || !member.role) throw new Error('Unrecognized member');
  return member;
}

function foundationValidAddress_(email) {
  if (!email || email.length > 254 || /[^\x21-\x7e]/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || parts[0].length > 64
      || !/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+$/.test(parts[0])
      || parts[0].startsWith('.') || parts[0].endsWith('.') || parts[0].includes('..')) return false;
  const domain = parts[1].split('.');
  return domain.length > 1 && domain.every(function (label) {
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
  });
}

function foundationKey_(props) {
  let key = props.getProperty(FDN_KEY_);
  if (!key) {
    key = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty(FDN_KEY_, key);
  }
  return key;
}

function foundationMac_(key, value) {
  return Utilities.computeHmacSha256Signature(value, key)
    .map(function (v) { return ('0' + (v & 255).toString(16)).slice(-2); }).join('');
}

function foundationId_(key, email, action) {
  return foundationMac_(key, 'address|' + action + '|' + email);
}

function foundationToken_(key, id, record) {
  const action = record.action === 'subscribe' ? 's' : 'u';
  return action + '.' + id + '.' + foundationMac_(key, 'token|' + action + '|' + id + '|' + record.nonce + '|' + record.until);
}

function foundationEqual_(left, right) {
  if (left.length !== right.length) return false;
  let different = 0;
  for (let i = 0; i < left.length; i++) different |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return different === 0;
}

function foundationLoad_(props, id) {
  return JSON.parse(props.getProperty(FDN_RECORD_ + id) || 'null');
}

function foundationPrune_(props, now) {
  const all = props.getProperties();
  Object.keys(all).forEach(function (key) {
    if (key.startsWith(FDN_RECORD_) && now >= JSON.parse(all[key]).until) props.deleteProperty(key);
  });
}

function foundationCheckInbox_() {
  return foundationPage_('Check your inbox',
    'Use the link in the Foundation email and confirm your choice. If you recently requested a link, use the one already in your inbox.');
}

function foundationInvalidLink_() {
  return foundationPage_('This link has expired or is invalid', 'Request a fresh link on the Foundation email page.');
}

function foundationBusy_() {
  return foundationPage_('Please try again',
    'We could not finish this request. Please try again in a few minutes. If you already have a confirmation email, use its link again.');
}

function foundationSuccess_(subscribing) {
  return subscribing
    ? foundationPage_('You are subscribed', 'You will receive Agile AI Foundation publication updates at the address you confirmed.')
    : foundationPage_('You are unsubscribed', 'Publication emails from this subscription have stopped.');
}

function foundationPage_(title, text) {
  // Only fixed, operator-authored strings are passed here; no submitted parameters are rendered.
  return HtmlService.createHtmlOutput('<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="referrer" content="no-referrer"><title>' + title + '</title></head>'
    + '<body style="margin:0;background:#f5f7fa;color:#132641;font:17px/1.55 Arial,sans-serif">'
    + '<main style="max-width:34rem;margin:8vh auto;padding:2rem;background:white">'
    + '<a href="https://agileai.foundation/" target="_top"><img src="https://agileai.foundation/shared/foundation-wordmark.webp"'
    + ' width="216" height="40" alt="Agile AI Foundation"></a><h1 style="font-size:1.6rem">' + title + '</h1>'
    + '<p>' + text + '</p><a href="' + FDN_EMAIL_PAGE_ + '" target="_top">Foundation email preferences</a></main></body></html>')
    .setTitle(title).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
