(function (root) {
  const USERNAME_EMAIL_DOMAIN = 'login.sga.invalid';
  const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9_-]{0,30}[a-z0-9])?$/;

  function loginEmailForIdentifier(identifier) {
    const value = typeof identifier === 'string' ? identifier.trim() : '';
    if (!value) {
      throw new Error('Inserisci un nome utente.');
    }

    if (value.includes('@')) return value;

    const username = value.toLowerCase();
    if (!USERNAME_PATTERN.test(username)) {
      throw new Error('Usa un nome utente da 1 a 32 caratteri: lettere inglesi e numeri, con _ o - solo all’interno.');
    }

    return `${username}@${USERNAME_EMAIL_DOMAIN}`;
  }

  root.SGA_AUTH_UTILS = Object.freeze({ loginEmailForIdentifier, USERNAME_EMAIL_DOMAIN });
})(typeof window !== 'undefined' ? window : globalThis);
