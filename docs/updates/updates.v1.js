// Record only the selected channel. The provider destinations are on separate unmeasured pages.
(() => {
  'use strict';
  const measurementId = 'G-B7RTGWC99E';
  const root = document.getElementById('foundation-updates');
  const destinations = {
    email: '/updates/email/', whatsapp: '/updates/whatsapp/', feed: '/updates/feed.xml'
  };
  if (!root || window.__foundationUpdatesStarted || location.protocol !== 'https:' || location.port ||
      !['agileai.foundation', 'www.agileai.foundation'].includes(location.hostname)) return;
  window.__foundationUpdatesStarted = true;
  function record(event) {
    if (!event.isTrusted || event.defaultPrevented || (event.type === 'click' ? event.button !== 0 : event.button !== 1)) return;
    if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1' ||
        window['ga-disable-' + measurementId] || typeof window.gtag !== 'function') return;
    const a = event.target?.closest?.('a[data-foundation-updates-channel]');
    if (!a || !root.contains(a)) return;
    const method = a.dataset.foundationUpdatesChannel;
    if (!Object.hasOwn(destinations, method) || a.getAttribute('href') !== destinations[method]) return;
    window.gtag('event', 'foundation_updates_channel_open', { send_to: measurementId, method, transport_type: 'beacon' });
  }
  window.addEventListener('click', record);
  window.addEventListener('auxclick', record);
})();
