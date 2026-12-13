const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const authUtilsSource = fs.readFileSync(path.join(root, 'auth-utils.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function createLoginHarness({ identifier, password, signIn }) {
  const calls = [];
  const localStorageWrites = [];
  const userField = { value: identifier, focus() {} };
  const passwordField = { value: password, focus() {} };
  const errorBox = { textContent: '', style: { display: 'none' } };
  const submitButton = { disabled: false, textContent: 'Accedi al Sistema' };
  const elements = {
    loginUserInput: userField,
    loginPassInput: passwordField,
    authErrorBox: errorBox,
    authGate: { classList: { add() {}, remove() {} } },
    authLoginForm: { style: {} },
    initialDataStep: { style: {} }
  };
  const storage = {
    getItem() { return null; },
    removeItem() {},
    setItem(key, value) { localStorageWrites.push([key, String(value)]); }
  };
  const context = {
    window: {},
    document: {
      readyState: 'loading',
      addEventListener() {},
      getElementById(id) { return elements[id] || null; }
    },
    localStorage: storage,
    sessionStorage: storage,
    console: { error() {}, warn() {}, log() {} },
    setTimeout() { return 1; },
    setInterval() { return 1; },
    __signIn: async (credentials) => {
      calls.push(credentials);
      return signIn(credentials, storage);
    },
    __signOut: async () => ({ error: null }),
    __sync: async () => true,
    __showToast() {},
    __event: {
      preventDefault() {},
      target: { querySelector() { return submitButton; } }
    }
  };

  vm.createContext(context);
  vm.runInContext(authUtilsSource, context, { filename: 'auth-utils.js' });
  vm.runInContext(appSource, context, { filename: 'app.js' });
  vm.runInContext(
    'supabaseClient = { auth: { signInWithPassword: __signIn, signOut: __signOut } }; syncFromDatabase = __sync; showToast = __showToast;',
    context
  );

  return {
    calls,
    errorBox,
    localStorageWrites,
    passwordField,
    submitButton,
    submit: () => vm.runInContext('handleLoginSubmit(__event)', context)
  };
}

test('username normalization maps deterministically to the reserved email alias', async () => {
  const harness = createLoginHarness({
    identifier: '  MaRossi_7 ',
    password: 'not-stored-password',
    signIn: async () => ({ data: { user: { id: 'user-id' } }, error: null })
  });

  await harness.submit();

  assert.equal(harness.calls[0].email, 'marossi_7@login.sga.invalid');
  assert.equal(harness.passwordField.value, '');
});

test('existing email accounts keep using their unchanged email identifier', async () => {
  const harness = createLoginHarness({
    identifier: '  Existing.User@Example.com ',
    password: 'not-stored-password',
    signIn: async () => ({ data: { user: { id: 'user-id' } }, error: null })
  });

  await harness.submit();

  assert.equal(harness.calls[0].email, 'Existing.User@Example.com');
});

test('invalid usernames show a validation error without calling Supabase', async () => {
  const harness = createLoginHarness({
    identifier: 'name with spaces',
    password: 'not-stored-password',
    signIn: async () => ({ data: { user: { id: 'user-id' } }, error: null })
  });

  await harness.submit();

  assert.equal(harness.calls.length, 0);
  assert.match(harness.errorBox.textContent, /nome utente da 1 a 32 caratteri/i);
  assert.equal(harness.errorBox.style.display, 'block');
  assert.equal(harness.passwordField.value, '');
});

test('authentication errors are generic, clear the password, and do not persist it', async () => {
  const password = 'not-stored-password';
  const harness = createLoginHarness({
    identifier: 'marossi_7',
    password,
    signIn: async () => ({
      data: { user: null },
      error: { status: 400, message: 'Invalid login credentials' }
    })
  });

  await harness.submit();

  assert.match(harness.errorBox.textContent, /nome utente o password non validi/i);
  assert.doesNotMatch(harness.errorBox.textContent, /Invalid login credentials/);
  assert.equal(harness.passwordField.value, '');
  assert.equal(harness.submitButton.disabled, false);
  assert.equal(harness.localStorageWrites.some(([, value]) => value.includes(password)), false);
});

test('network failures show a connection error and clear the password', async () => {
  const harness = createLoginHarness({
    identifier: 'marossi_7',
    password: 'not-stored-password',
    signIn: async () => {
      throw new Error('network details are not user-facing');
    }
  });

  await harness.submit();

  assert.match(harness.errorBox.textContent, /impossibile raggiungere Supabase/i);
  assert.doesNotMatch(harness.errorBox.textContent, /network details/);
  assert.equal(harness.passwordField.value, '');
});
