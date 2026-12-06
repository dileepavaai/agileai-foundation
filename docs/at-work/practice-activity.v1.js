// The three practice names are fixed reporting categories. Only the event name leaves the browser.
(() => {
  'use strict';

  const measurementId = 'G-B7RTGWC99E';
  const practices = new Map([
    ['feature-requests', 'feature_requests'],
    ['delivery-forecasts', 'delivery_forecasts'],
    ['support-triage', 'support_triage']
  ]);
  const academy = 'https://academy.laau.university/aipa';
  const link = document.querySelector('[data-work-aipa]');
  const visitGap = 30 * 60 * 1000;
  const historyLimit = 90 * 24 * 60 * 60 * 1000;

  function measurementEnabled() {
    return window.__aafUsageStarted && typeof window.gtag === 'function' &&
      navigator.globalPrivacyControl !== true && navigator.doNotTrack !== '1' &&
      window.doNotTrack !== '1' && !window['ga-disable-' + measurementId];
  }

  if (window.__aafWorkActivityStarted || !measurementEnabled() ||
      location.pathname.replace(/\/index\.html$/, '/') !== '/at-work/') return;
  window.__aafWorkActivityStarted = true;

  function event(name) {
    if (measurementEnabled()) {
      window.gtag('event', name, { send_to: measurementId, transport_type: 'beacon' });
    }
  }

  if (link?.href === academy) {
    // The Academy recognises this publication as the source. All readers use the same URL.
    const referral = academy + '?utm_source=agileai_foundation&utm_medium=referral&utm_campaign=agile_ai_at_work';
    link.href = referral;
    const recordClick = e => {
      if (e.target.closest?.('[data-work-aipa]') !== link) return;
      if (!measurementEnabled()) {
        link.href = academy;
        return;
      }
      if (link.href === referral && e.isTrusted && !e.defaultPrevented &&
          e.button === (e.type === 'auxclick' ? 1 : 0)) event('aaf_work_aipa_click');
    };
    window.addEventListener('click', recordClick);
    window.addEventListener('auxclick', recordClick);
  }

  let database;
  function openDatabase() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open('aaf-practice-activity', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('visits');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => { db.close(); database = undefined; };
          resolve(db);
        };
      });
    }
    return database;
  }

  async function recordRead(practice) {
    try {
      const db = await openDatabase();
      if (!measurementEnabled()) return;
      // One read/write transaction makes simultaneous reads in multiple tabs count once.
      const transaction = db.transaction('visits', 'readwrite');
      const visits = transaction.objectStore('visits');
      const request = visits.get('history');
      let newRead = false;
      let returning = false;
      request.onsuccess = () => {
        const now = Date.now();
        const previous = request.result;
        const seen = {};
        for (const key of practices.values()) {
          const stamp = previous?.seen?.[key];
          if (Number.isFinite(stamp) && stamp <= now && now - stamp < historyLimit) seen[key] = stamp;
        }
        const last = Math.max(0, ...Object.values(seen));
        const start = now - last < visitGap && previous?.start > 0 && previous.start <= last
          ? previous.start : now;
        newRead = !seen[practice] || seen[practice] < start;
        returning = newRead && Boolean(seen[practice]);
        seen[practice] = now;
        visits.put({ start, seen }, 'history');
      };
      // If storage fails we cannot distinguish a return or deduplicate a reload.
      transaction.oncomplete = () => {
        if (newRead) event('aaf_work_read_' + practice);
        if (returning) event('aaf_work_return_' + practice);
      };
    } catch { /* Storage can be unavailable in a private or restricted browser. */ }
  }

  function practiceInView() {
    if (!measurementEnabled() || document.visibilityState !== 'visible' || !document.hasFocus()) return;
    const middle = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    return practices.get(middle?.closest('main section[id]')?.id);
  }

  let current;
  let dwellTimer;
  function stopDwell() {
    clearTimeout(dwellTimer);
    current = undefined;
  }

  function checkViewport() {
    const practice = practiceInView();
    if (practice === current) return;
    stopDwell();
    if (!practice) return;
    current = practice;
    dwellTimer = setTimeout(() => {
      if (practiceInView() === practice) recordRead(practice);
      else checkViewport();
    }, 8000);
  }

  let scheduled = false;
  function scheduleCheck() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; checkViewport(); });
  }

  window.addEventListener('scroll', scheduleCheck, { passive: true });
  window.addEventListener('resize', scheduleCheck);
  window.addEventListener('focus', scheduleCheck);
  window.addEventListener('blur', stopDwell);
  window.addEventListener('pagehide', stopDwell);
  window.addEventListener('pageshow', scheduleCheck);
  document.addEventListener('visibilitychange', () => { stopDwell(); scheduleCheck(); });
  document.addEventListener('click', scheduleCheck);
  scheduleCheck();
})();
