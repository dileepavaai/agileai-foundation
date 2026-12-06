const FOUNDATION_MAIL_FROM = 'updates@agileai.foundation';
const FOUNDATION_MAIL_SITE = 'https://agileai.foundation';
const FOUNDATION_MAIL_LOGO = FOUNDATION_MAIL_SITE + '/shared/foundation-email-logo.png';
const FOUNDATION_MAIL_UNSUBSCRIBE = FOUNDATION_MAIL_SITE + '/updates/email/?action=unsubscribe';

function foundationGmail_(path, payload) {
  const options = {
    method: payload ? 'post' : 'get',
    headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()},
    followRedirects: false,
    muteHttpExceptions: true
  };
  if (payload) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(payload);
  }
  const response = UrlFetchApp.fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, options);
  const status = response.getResponseCode();
  if (status !== 200) throw new Error('Foundation Gmail ' + path + ' returned HTTP ' + status + '.');
  return JSON.parse(response.getContentText());
}

function foundationMailPreflight_() {
  const aliases = foundationGmail_('settings/sendAs').sendAs || [];
  const verified = aliases.some(alias => (alias.sendAsEmail || '').toLowerCase() === FOUNDATION_MAIL_FROM &&
    (alias.isPrimary === true || alias.verificationStatus === 'accepted'));
  if (!verified) throw new Error('Verify ' + FOUNDATION_MAIL_FROM + ' as a Gmail send-as address for the deploying account.');
  return true;
}

function foundationMailEscape_(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function foundationMailParts_(kind, details) {
  const emailPage = FOUNDATION_MAIL_SITE + '/updates/email/';
  if (kind === 'confirm-subscribe' || kind === 'confirm-unsubscribe') {
    const joining = kind === 'confirm-subscribe';
    const url = details && details.url;
    const prefix = FOUNDATION_MAIL_SITE + '/updates/email/confirm/#' + (joining ? 's.' : 'u.');
    if (typeof url !== 'string' || !url.startsWith(prefix) ||
        !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(url.slice(prefix.length))) {
      throw new Error('Invalid Foundation confirmation URL.');
    }
    return {
      subject: joining ? 'Confirm your Agile AI Foundation subscription' : 'Confirm your Agile AI Foundation unsubscribe request',
      title: joining ? 'Confirm your subscription' : 'Confirm your unsubscribe request',
      text: joining
        ? 'Please confirm that you would like to receive emails when the Foundation publishes or revises its guidance and standards.'
        : 'Please confirm that you would like to stop receiving Foundation publication updates.',
      action: joining ? 'Review subscription request' : 'Review unsubscribe request',
      url: url,
      note: 'If you did not request this, you can ignore this email. Your subscription will stay as it is.'
    };
  }
  if (kind === 'subscribed') {
    return {subject: 'You are subscribed to Agile AI Foundation updates', title: 'Your subscription is confirmed',
      text: 'You will receive email when the Foundation publishes or revises its guidance and standards.',
      action: 'Browse Foundation publications', url: FOUNDATION_MAIL_SITE + '/publications/', unsubscribe: true};
  }
  if (kind === 'unsubscribed') {
    return {subject: 'You have unsubscribed from Agile AI Foundation updates', title: 'You have unsubscribed',
      text: 'You have stopped Foundation publication updates for this email address.',
      action: 'Browse Foundation publications', url: FOUNDATION_MAIL_SITE + '/publications/',
      secondary: {text: 'Subscribe again', url: emailPage}};
  }
  if (kind === 'publication' && details && typeof details.title === 'string' && details.title.trim() &&
      typeof details.summary === 'string' && details.summary.trim() && typeof details.url === 'string' &&
      /^https:\/\/agileai\.foundation\/[a-zA-Z0-9_./%~-]*$/.test(details.url)) {
    return {subject: 'Agile AI Foundation publication update', title: details.title.trim(),
      text: details.summary.trim(), action: 'Read the publication', url: details.url, unsubscribe: true};
  }
  throw new Error('Invalid Foundation mail type or publication details.');
}

function foundationMailBody_(parts) {
  const secondary = parts.unsubscribe ? {text: 'Unsubscribe from publication updates', url: FOUNDATION_MAIL_UNSUBSCRIBE} : parts.secondary;
  const esc = foundationMailEscape_;
  const plain = ['Agile AI Foundation', parts.title, parts.text, parts.action + '\n' + parts.url];
  if (parts.note) plain.push(parts.note);
  if (secondary) plain.push(secondary.text + '\n' + secondary.url);
  const html = '<!doctype html><html lang="en"><body style="margin:0;background:#ffffff;color:#182c40">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;text-align:left;font-family:Arial,Helvetica,sans-serif">' +
    '<tr><td bgcolor="#ffffff" style="padding:24px 20px 16px;border-bottom:2px solid #b78727">' +
    '<a href="' + FOUNDATION_MAIL_SITE + '/"><img src="' + FOUNDATION_MAIL_LOGO + '" width="224" alt="Agile AI Foundation" ' +
    'style="display:block;max-width:100%;height:auto;border:0"></a></td></tr><tr><td style="padding:12px 20px 24px">' +
    '<h1 style="font-size:23px;line-height:1.3">' + esc(parts.title) + '</h1>' +
    '<p style="font-size:16px;line-height:1.55">' + esc(parts.text) + '</p>' +
    '<p><a style="color:#124576;font-weight:bold" href="' + esc(parts.url) + '">' + esc(parts.action) + '</a></p>' +
    (parts.note ? '<p style="font-size:14px;line-height:1.5">' + esc(parts.note) + '</p>' : '') +
    (secondary ? '<p style="margin-top:28px;font-size:14px"><a href="' + esc(secondary.url) + '">' + esc(secondary.text) + '</a></p>' : '') +
    '</td></tr></table></td></tr></table></body></html>';
  return {text: plain.join('\n\n'), html: html};
}

function foundationMailMime_(to, kind, details) {
  if (typeof to !== 'string' || !foundationValidAddress_(to.toLowerCase())) throw new Error('Invalid Foundation recipient.');
  const parts = foundationMailParts_(kind, details);
  const bodies = foundationMailBody_(parts);
  const boundary = 'foundation_' + Utilities.getUuid();
  const lines = ['From: Agile AI Foundation Publication Updates <' + FOUNDATION_MAIL_FROM + '>', 'To: ' + to,
    'Subject: ' + parts.subject, 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="' + boundary + '"', ''];
  for (const item of [['text/plain', bodies.text], ['text/html', bodies.html]]) {
    const encoded = Utilities.base64Encode(item[1], Utilities.Charset.UTF_8);
    lines.push('--' + boundary, 'Content-Type: ' + item[0] + '; charset=UTF-8', 'Content-Transfer-Encoding: base64',
      '', encoded.match(/.{1,76}/g).join('\r\n'));
  }
  lines.push('--' + boundary + '--', '');
  return Utilities.base64EncodeWebSafe(lines.join('\r\n'), Utilities.Charset.UTF_8);
}

function foundationSendMail_(to, kind, details) {
  const raw = foundationMailMime_(to, kind, details);
  // Check the live alias before every send so Gmail cannot silently substitute a University sender.
  foundationMailPreflight_();
  const message = foundationGmail_('messages/send', {raw: raw});
  if (!message.id) throw new Error('Gmail did not return a Foundation message ID.');
  return message.id;
}

// Run only from the editor with a consenting test mailbox as a direct subscriber.
function testFoundationPublication_() {
  const recipient = (PropertiesService.getScriptProperties().getProperty('FOUNDATION_TEST_RECIPIENT') || '').trim().toLowerCase();
  if (!foundationValidAddress_(recipient) || recipient === FOUNDATION_MAIL_FROM) {
    throw new Error('Set FOUNDATION_TEST_RECIPIENT to the individual test mailbox.');
  }
  const member = foundationMember_(recipient);
  if (!member || member.type !== 'USER' || member.role !== 'MEMBER' ||
      member.email.toLowerCase() !== recipient || member.delivery_settings === 'NONE' || member.delivery_settings === 'DISABLED') {
    throw new Error('The individual test mailbox must have an active direct subscription.');
  }
  return foundationSendMail_(recipient, 'publication', {
    title: 'Foundation publication email test',
    summary: 'This is the publication email you requested for your subscription test.',
    url: FOUNDATION_MAIL_SITE + '/publications/'
  });
}

// An editor explicitly selects the latest feed entry and runs this private
// function. It has no web route or trigger. The group handles distribution.
function publishSelectedFoundationEntry_() {
  const props = PropertiesService.getScriptProperties();
  const entryId = props.getProperty('FOUNDATION_PUBLICATION_ID');
  if (!entryId || !/^https:\/\/agileai\.foundation\/updates\/entries\/[a-z0-9-]+$/.test(entryId)) {
    throw new Error('Set FOUNDATION_PUBLICATION_ID to the full ID of the release you intend to announce.');
  }
  const ledgerKey = 'publication.sent.' + entryId;
  if (props.getProperty(ledgerKey)) throw new Error('This publication has an existing sending record. Check it before taking further action.');
  const feed = UrlFetchApp.fetch(FOUNDATION_MAIL_SITE + '/updates/feed.xml', {followRedirects: false});
  if (feed.getResponseCode() !== 200) throw new Error('The publication feed is unavailable.');
  const atom = XmlService.getNamespace('http://www.w3.org/2005/Atom');
  const entry = XmlService.parse(feed.getContentText()).getRootElement().getChild('entry', atom);
  if (!entry || entry.getChildText('id', atom) !== entryId) throw new Error('The selected ID must match the newest entry in the published Foundation feed.');
  const link = entry.getChildren('link', atom).find(item => item.getAttribute('rel')?.getValue() === 'alternate');
  const details = {title: entry.getChildText('title', atom), summary: entry.getChildText('summary', atom),
    url: link?.getAttribute('href')?.getValue()};
  // Validate the feed URL before fetching it. Confirm the linked document is already public.
  foundationMailParts_('publication', details);
  const page = UrlFetchApp.fetch(details.url, {followRedirects: false});
  if (page.getResponseCode() !== 200 || !/<html[\s>]/i.test(page.getContentText())) {
    throw new Error('The publication link must point directly to a public Foundation HTML page.');
  }
  foundationMailPreflight_();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (props.getProperty('FOUNDATION_PUBLICATION_ID') !== entryId || props.getProperty(ledgerKey)) {
      throw new Error('This publication selection has already been processed or changed.');
    }
    // If Gmail accepts the message but the response is lost, leave the claim in
    // place. Inspect the sender's Sent folder before any manual recovery.
    props.setProperty(ledgerKey, 'CHECK_SENT ' + new Date().toISOString());
  } finally { lock.releaseLock(); }
  const gmailId = foundationSendMail_(FOUNDATION_MAIL_FROM, 'publication', details);
  props.setProperty(ledgerKey, 'SENT ' + gmailId);
  return gmailId;
}
