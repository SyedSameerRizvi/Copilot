// Dependency-free behavioural checks. Run: node --test tests/ui/app.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

class Element {
  constructor(tag = 'div') {
    this.tagName = tag; this.children = []; this.dataset = {}; this.style = {};
    this.listeners = {}; this.hidden = true; this.text = '';
    const classes = new Set();
    this.classList = { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle() {} };
  }
  set textContent(value) { this.text = String(value); this.children = []; }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(' '); }
  append(...nodes) { nodes.forEach(n => n.parent = this); this.children.push(...nodes); }
  replaceChildren(...nodes) { this.text = ''; this.children = []; this.append(...nodes); }
  querySelector(selector) { return this.parts?.[selector]; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  remove() { this.parent.children = this.parent.children.filter(n => n !== this); }
  removeAttribute() {}
  setAttribute() {}
}

function setup() {
  const ids = new Map();
  const get = id => {
    if (!ids.has(id)) {
      const node = new Element(); node.id = id;
      node.parts = { '.badge': new Element(), '.body': new Element() };
      ids.set(id, node);
    }
    return ids.get(id);
  };
  const requests = [];
  const context = vm.createContext({
    document: { getElementById: get, createElement: tag => new Element(tag), querySelectorAll: () => [] },
    Audio: class {}, Option: class extends Element {},
    fetch: url => url === '/api/scenarios' ? Promise.resolve({ ok: true, json: async () => [] }) :
      new Promise((resolve, reject) => requests.push({ resolve, reject })),
    setTimeout, clearTimeout, setInterval, clearInterval, console,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../static/app.js'), 'utf8'), context);
  return { context, get, requests, run: code => vm.runInContext(code, context) };
}
const flush = () => new Promise(resolve => setImmediate(resolve));
const empty = { security: { status: 'pending' } };

test('late rejected requests cannot override a newer successful response', async () => {
  const h = setup();
  h.run('askCopilot(); askCopilot();');
  h.requests[1].resolve({ ok: true, json: async () => empty });
  await flush();
  h.requests[0].reject(new Error('Late failure'));
  await flush();
  assert.equal(h.get('banner').hidden, true);
});

test('HTTP failures preserve the previous state and show the unavailable banner', async () => {
  const h = setup(); h.run('lastState = { marker: "preserved" }; askCopilot();');
  h.requests[0].resolve({ ok: false, status: 503, json: async () => ({}) });
  await flush();
  assert.equal(h.run('lastState.marker'), 'preserved');
  assert.match(h.get('banner').textContent, /Copilot unavailable/);
});

test('a request failure after the call changes is ignored', async () => {
  const h = setup(); h.run('askCopilot(); callId++;');
  h.requests[0].reject(new Error('Old call'));
  await flush();
  assert.equal(h.get('banner').hidden, true);
});

test('profile renders account currency, masks, question and initials on image failure', () => {
  const h = setup();
  h.context.customer = { name: 'Demo Customer', cnic_masked: '*****-***1234-*', city: 'Karachi',
    photo: '/static/photos/C001.jpg', accounts: [{ type: 'Current', iban_masked: 'PK** DEMO **** 1234',
      currency: 'PKR', balance: 1234.5, status: 'active', opened: '2020-01-01', branch: 'Demo branch' }] };
  const nodes = h.run('customerProfile(customer, { question: "Your question?", answer: "NEVER DISPLAY" })');
  const text = nodes.map(n => n.textContent).join(' ');
  assert.match(text, /PKR 1,234.50/);
  assert.match(text, /PK\*\* DEMO/);
  assert.match(text, /Your question/);
  assert.doesNotMatch(text, /NEVER DISPLAY/);
  const avatar = nodes[0].children[0];
  avatar.children[0].listeners.error();
  assert.equal(avatar.textContent, 'DC');
  assert.equal(avatar.children.length, 0);
});

test('old customer shape remains usable and missing-key message uses unavailable wording', () => {
  const h = setup();
  const nodes = h.run('customerProfile({ name: "Demo Customer" }, {})');
  assert.match(nodes.map(n => n.textContent).join(' '), /Account details are not available yet/);
  h.run('render({ copilot_error: "LLM not configured" })');
  assert.match(h.get('banner').textContent, /^Copilot unavailable/);
});
