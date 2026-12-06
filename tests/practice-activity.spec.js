const { test, expect } = require('playwright/test');
const { join } = require('node:path');

const origin = 'https://agileai.foundation';
const docs = join(__dirname, '..', 'docs');
const featureRead = 'aaf_work_read_feature_requests';
const featureReturn = 'aaf_work_return_feature_requests';

test('reads require focused dwell and a return requires a later measured visit', async ({ context, page }) => {
  const events = [];
  await context.exposeFunction('captureEvent', name => events.push(name));
  await context.addInitScript(() => {
    window.gtag = (kind, name) => {
      if (kind === 'event' && name.startsWith('aaf_work_')) window.captureEvent(name);
    };
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.fulfill({ status: 204 });
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    return route.fulfill({ path: join(docs, file) });
  });

  const opened = new Date('2026-12-06T09:00:00Z');
  async function openPractice(tab, time) {
    await tab.clock.install({ time });
    await tab.goto(origin + '/at-work/');
    await tab.locator('#feature-requests').evaluate(section => {
      const y = window.scrollY + section.getBoundingClientRect().top - window.innerHeight / 2 + 60;
      window.scrollTo({ top: y, behavior: 'instant' });
    });
    await tab.clock.runFor(80);
  }

  await openPractice(page, opened);
  await page.clock.runFor(6000);
  // A reader switches away before 8 seconds. Time in the hidden tab must not complete the read.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(10000);
  expect(events).toEqual([]);
  await page.evaluate(() => {
    delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(8200);
  await expect.poll(() => events.slice()).toEqual([featureRead]);

  const next = await context.newPage();
  await openPractice(next, new Date(opened.getTime() + 60000));
  await next.clock.runFor(8200);
  await next.reload();
  await next.clock.runFor(8200);
  expect(events).toEqual([featureRead]);

  await next.clock.fastForward(30 * 60000 + 1);
  await next.reload();
  await next.clock.runFor(8200);
  await expect.poll(() => events.slice()).toEqual([featureRead, featureRead, featureReturn]);
});
