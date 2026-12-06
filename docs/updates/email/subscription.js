(() => {
  'use strict';

  const requestForm = document.getElementById('email-request');
  const confirmForm = document.getElementById('email-confirm');
  const status = document.getElementById('confirm-status');
  let token;

  if (confirmForm) {
    token = location.hash.slice(1);
    if (location.hash) history.replaceState(null, '', location.pathname);
    if (!/^[su]\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) {
      status.textContent = 'This page needs the full link from your confirmation email. Reopen that link or request a new email.';
      return;
    }
    status.textContent = 'Checking whether confirmations are available…';
  }

  async function enableForms() {
    const response = await fetch('/updates/email/config.json', { cache: 'no-store', credentials: 'omit' });
    if (!response.ok) throw new Error();
    const { endpoint, acceptRequests } = await response.json();
    if (typeof endpoint !== 'string' || !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)) throw new Error();

    if (requestForm) {
      const params = new URLSearchParams(location.search);
      if (acceptRequests !== true && params.get('preview') !== 'managed') return;
      const selection = params.get('action');
      if (selection === 'unsubscribe') requestForm.elements.namedItem('action').value = selection;
      // The radio group is named "action", so use the attribute on the form itself.
      requestForm.setAttribute('action', endpoint);
      document.getElementById('email-fallback').hidden = true;
      requestForm.hidden = false;
    } else if (confirmForm) {
      const unsubscribe = token.startsWith('u.');
      document.getElementById('confirm-heading').textContent = unsubscribe ? 'Unsubscribe from publication emails' : 'Subscribe to publication emails';
      status.textContent = unsubscribe
        ? 'Confirm to stop receiving Agile AI Foundation publication emails at this address.'
        : 'Confirm to receive Agile AI Foundation publication emails at this address.';
      confirmForm.setAttribute('action', endpoint);
      confirmForm.elements.namedItem('token').value = token;
      confirmForm.querySelector('button').textContent = unsubscribe ? 'Confirm unsubscribe' : 'Confirm subscription';
      confirmForm.hidden = false;
    }
  }

  enableForms().catch(() => {
    if (confirmForm) status.textContent = 'Confirmation is temporarily unavailable. Please reopen the link from your email later.';
  });
})();
