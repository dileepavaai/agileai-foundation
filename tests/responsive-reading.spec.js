const { test, expect } = require('playwright/test');
const path = require('node:path');

const origin = 'https://agileai.foundation';
const docs = path.join(__dirname, '..', 'docs');

test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.fulfill({ status: 204 });
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    return route.fulfill({ path: path.join(docs, decodeURIComponent(file)) });
  });
});

test('reading pages fit a narrow phone with enlarged text', async ({ page }) => {
  for (const route of ['/', '/adoption/examples.html', '/release-artifact-v1.1.0.html', '/governance/print-constitution-v1.0.html']) {
    await page.goto(origin + route);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
      message: 'Reading width at ' + route
    }).toBeLessThanOrEqual(320);
  }
});

test('the last menu link is reachable in landscape and Tab dismisses the menu', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  await page.goto(origin);
  const toggle = page.getByRole('button', { name: 'Open navigation' });
  await toggle.tap();
  const lastLink = page.getByRole('navigation', { name: 'Primary' }).getByRole('link').last();
  await lastLink.focus();
  await expect(lastLink).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: /switch to .* theme/i })).toBeFocused();
});

test('enlarging desktop text keeps the wordmark and theme button on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(origin);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(page.getByRole('img', { name: 'Agile AI Foundation home' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: /switch to .* theme/i })).toBeInViewport({ ratio: 1 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
});
