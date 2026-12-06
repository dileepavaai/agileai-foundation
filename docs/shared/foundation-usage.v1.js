// Foundation usage reporting. Publishes aggregate GA4 events from the public site.
(() => {
  'use strict';

  const measurementId = 'G-B7RTGWC99E';
  const domain = 'agileai.foundation';
  const origin = 'https://' + domain;
  const pagePaths = new Set(["/","/adoption/","/adoption/examples.html","/adoption/fitarms.html","/agile-ai/","/at-work/","/artifacts/constitutional/archive/functional-elements-v1.0-print.html","/artifacts/constitutional/functional-elements-v1.1-print.html","/artifacts/interpretive/archive/guide-print-v1.0.html","/artifacts/interpretive/guide-print-v1.1.html","/citation.html","/concepts/","/definition/","/docs/guide/v1.0/Agile%20AI%20Guide%20v1.0%20%E2%80%94%20Print%20Edition%20%E2%80%94%20Official%20Release.pdf","/docs/publications/Agile%20AI%20Guide%20v1.1.pdf","/governance-freeze-v1.1.html","/governance-timeline.html","/governance/","/governance/charter.html","/governance/citation.html","/governance/contact-protocol.html","/governance/intellectual-property.html","/governance/positioning.html","/governance/print-constitution-v1.0.html","/governance/structural-evolution-roadmap.html","/governance/version-discipline.html","/guide/","/guide/archive/v1.0/","/guide/release-v1.0.html","/guide/release-v1.1.html","/guide/v1.1/","/publications/","/publications/Agile%20AI%20Functional%20Elements%20v1.1.pdf","/publications/Agile%20AI%20Guide%20v1.1.pdf","/publications/agile-ai-functional-elements-v1.1.pdf","/publications/agile-ai-guide-v1.1.pdf","/release-artifact-v1.1.0.html","/release-index.html","/release-note-v1.html","/site-notice.html","/standards/","/standards/archive/v1.0/","/standards/current/","/standards/v1.1/"]);
  const externalDestinations = new Set(["https://laau.university/","https://academy.laau.university/aipa"]);

  if (!['agileai.foundation', 'www.agileai.foundation'].includes(location.hostname) ||
      location.protocol !== 'https:' || location.port || window.__aafUsageStarted) return;
  window.__aafUsageStarted = true;

  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' ||
      window.doNotTrack === '1' || window['ga-disable-' + measurementId]) {
    window['ga-disable-' + measurementId] = true;
    return;
  }
  if (document.querySelector('meta[http-equiv="refresh" i]')) return;

  // Foundation published document routes come from the rendered Jekyll page, independently of its referrer.
  const documents = document.currentScript?.getAttribute('data-foundation-documents');
  if (documents) {
    for (const route of documents.split('|')) {
      if (!route.startsWith('/') || route.startsWith('//') || route.length > 350) continue;
      let decoded;
      try { decoded = decodeURIComponent(route); } catch { continue; }
      if (!/^[\p{L}\p{M}\p{N}_./~ +-]+$/u.test(decoded) || /(?:^|\/)(?:\.{1,2}|internal|private|templates|shared)(?:\/|$)/i.test(decoded)) continue;
      const leaf = decoded.split('/').pop();
      if (leaf.includes('.') && !/\.html?$/i.test(leaf)) continue;
      pagePaths.add(new URL(route, origin).pathname.replace(/\/index\.html$/, '/'));
    }
  }

  function pagePath(pathname) {
    const path = pathname.replace(/\/index\.html$/, '/');
    if (pagePaths.has(path)) return path;
    if (pagePaths.has(path + '/')) return path + '/';
    if (pagePaths.has(path + '.html')) return path + '.html';
    return '';
  }
  function isFoundation(url) {
    return url.origin === origin || url.origin === 'https://www.' + domain;
  }
  const current = new URL(location.href);
  const publishedPath = pagePath(current.pathname);
  if (!publishedPath) return;

  const page = new URL(publishedPath, origin);
  // Keep standard campaign attribution without sending arbitrary query values.
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const value = current.searchParams.get(key);
    if (value && /^[a-z][a-z0-9_-]{0,63}$/i.test(value) && !/\d{7}/.test(value)) {
      page.searchParams.set(key, value);
    }
  }
  function referrer() {
    if (!document.referrer) return '';
    try {
      const from = new URL(document.referrer);
      if (from.protocol !== 'https:') return '';
      return isFoundation(from) ? origin + (pagePath(from.pathname) || '/') : from.origin;
    } catch { return ''; }
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    page_location: page.href,
    page_referrer: referrer(),
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  // Fixed destination events let the realtime report distinguish the two portal links.
  if (publishedPath === '/' && page.searchParams.get('utm_source') === 'laau_portal' &&
      page.searchParams.get('utm_medium') === 'referral') {
    const campaign = page.searchParams.get('utm_campaign');
    if (campaign === 'foundation_dashboard') {
      window.gtag('event', 'foundation_dashboard_view', {send_to: measurementId});
    } else if (campaign === 'foundation_learning_resources') {
      window.gtag('event', 'foundation_resources_view', {send_to: measurementId});
    }
  }
  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'origin';
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
  document.head.appendChild(script);

  function recordActivation(event) {
    if (!event.isTrusted || event.defaultPrevented ||
        (event.type === 'click' ? event.button !== 0 : event.button !== 1)) return;
    const link = event.target?.closest?.('a[href],area[href]');
    if (!link || !link.getAttribute('href')?.trim()) return;
    let destination;
    try { destination = new URL(link.href, document.baseURI); } catch { return; }
    if (destination.protocol !== 'https:' || destination.username || destination.password) return;
    let target;
    if (isFoundation(destination)) {
      const path = pagePath(destination.pathname);
      if (!path || (path === publishedPath && destination.hash && !link.hasAttribute('download'))) return;
      target = origin + path;
    } else {
      target = destination.origin + destination.pathname;
      if (!externalDestinations.has(target)) return;
    }
    window.gtag('event', 'foundation_link_open', {
      send_to: measurementId,
      link_url: target,
      transport_type: 'beacon'
    });
  }
  // Running at window bubble observes cancelled links and leaves native navigation intact.
  window.addEventListener('click', recordActivation);
  window.addEventListener('auxclick', recordActivation);
})();
