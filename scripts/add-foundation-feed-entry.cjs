'use strict';

// Publish an editorial notice for an already published Foundation page.
// From the repository root, run:
// node scripts/add-foundation-feed-entry.cjs --id genai-practice-v2 --date 2027-01-15 --link /adoption/examples.html --title "Revised GenAI practice" --summary "What changed in this edition."
// Review and commit docs/updates/feed.xml with the related publication.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const ORIGIN = 'https://agileai.foundation';
const SELF = ORIGIN + '/updates/feed.xml';
const FILE = 'docs/updates/feed.xml';
const idPrefix = ORIGIN + '/updates/entries/';
const xml = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&apos;');

function cleanText(value, name) {
  if (typeof value !== 'string' || !value.trim() || /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value)) {
    throw Error('Invalid ' + name + ' for XML.');
  }
  return value.trim().replace(/\s+/g,' ');
}

function dateTime(value) {
  if (typeof value !== 'string') throw Error('Use an ISO publication date or UTC timestamp.');
  const text = /^\d{4}-\d\d-\d\d$/.test(value) ? value + 'T00:00:00Z' : value;
  const date = new Date(text);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(text) || !Number.isFinite(date.valueOf()) ||
      date.toISOString().replace('.000Z','Z') !== text) throw Error('Use an ISO publication date or UTC timestamp.');
  return text;
}

function entry(record) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.id || '')) throw Error('Use a stable lower-case publication ID.');
  if (typeof record.link !== 'string' || !/^(?:\/[^/]|https:\/\/agileai\.foundation\/)/.test(record.link) || /[\\\u0000-\u001f]/.test(record.link)) {
    throw Error('Use a public Foundation page link.');
  }
  const url = new URL(record.link, ORIGIN);
  if (url.origin !== ORIGIN || url.search || url.username || url.password) throw Error('Use a public Foundation page link.');
  const date = dateTime(record.date);
  return {id:idPrefix + record.id, date, text:[
    '  <entry>',
    '    <id>' + idPrefix + record.id + '</id>',
    '    <title>' + xml(cleanText(record.title, 'title')) + '</title>',
    '    <updated>' + date + '</updated>',
    '    <link rel="alternate" href="' + xml(url.href) + '"/>',
    '    <summary>' + xml(cleanText(record.summary, 'summary')) + '</summary>',
    '  </entry>'
  ].join('\n')};
}

const initial = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <id>${SELF}</id>
  <title>Agile AI Foundation publication updates</title>
  <link rel="self" type="application/atom+xml" href="${SELF}"/>
  <link rel="alternate" type="text/html" href="${ORIGIN}/updates/"/>
  <author><name>Agile AI Foundation</name></author>
`;

function parseFeed(source) {
  const normal = source.replace(/\r\n/g,'\n');
  if (!normal.startsWith(initial) || !normal.endsWith('</feed>\n')) throw Error('Review the existing Foundation feed format.');
  const inside = normal.slice(initial.length,-'</feed>\n'.length);
  const header = /^  <updated>([^<>]+)<\/updated>\n/.exec(inside);
  if (!header) throw Error('Missing feed update date.');
  dateTime(header[1]);
  const blocks = inside.slice(header[0].length);
  const rows = [...blocks.matchAll(/^  <entry>\n    <id>([^<>]+)<\/id>\n[\s\S]*?^    <updated>([^<>]+)<\/updated>\n[\s\S]*?^  <\/entry>\n/gm)];
  if (rows.map(item => item[0]).join('') !== blocks) throw Error('Review the existing Foundation feed entries.');
  return rows.map(match => ({id:match[1], date:dateTime(match[2]), text:match[0].trimEnd()}));
}

function render(rows) {
  if (!rows.length) throw Error('Select at least one published Foundation notice.');
  const ordered = [...rows].sort((a,b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return initial + '  <updated>' + ordered[0].date + '</updated>\n' +
    ordered.map(item => item.text + '\n').join('') + '</feed>\n';
}

function add(source, record) {
  const list = parseFeed(source);
  const item = entry(record);
  const previous = list.find(row => row.id === item.id);
  if (previous) {
    if (previous.text === item.text) return source;
    throw Error('The publication ID already belongs to a different entry.');
  }
  const updated = render([...list,item]);
  return source.includes('\r\n') ? updated.replaceAll('\n','\r\n') : updated;
}

function run(repository, args) {
  if (args.length !== 10) throw Error('Supply --id, --date, --link, --title and --summary, followed by their values.');
  const record = {};
  for (let i=0;i<args.length;i+=2) {
    const key = args[i].slice(2);
    if (!['--id','--date','--link','--title','--summary'].includes(args[i]) || Object.hasOwn(record,key)) throw Error('Unknown or repeated argument ' + args[i]);
    record[key] = args[i+1];
  }
  const file = path.join(repository, FILE);
  const lock = file + '.lock';
  const temp = file + '.' + randomUUID() + '.tmp';
  const fd = fs.openSync(lock,'wx');
  try {
    const before = fs.readFileSync(file,'utf8');
    const after = add(before,record);
    if (before === after) return false;
    fs.writeFileSync(temp,after,{flag:'wx'});
    if (fs.readFileSync(file,'utf8') !== before) throw Error('The feed changed during editing. Run the command again.');
    fs.renameSync(temp,file);
    return true;
  } finally {
    fs.closeSync(fd);
    fs.rmSync(temp,{force:true});
    fs.unlinkSync(lock);
  }
}

if (require.main === module) {
  try { console.log(run(path.resolve(__dirname,'..'), process.argv.slice(2)) ? 'Updated ' + FILE + '.' : 'That edition is already in the feed.'); }
  catch(error) { console.error(error.message); process.exitCode=1; }
}
module.exports={run,add,entry,parseFeed,render,SELF};
