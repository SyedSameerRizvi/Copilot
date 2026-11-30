// UI check for the pop-up layout. Server must be running. Run from the playwright skill dir:
//   OUT=<dir> node run.js -e "$(cat F:/POC/tests/ui/popup_ui_check.js)"
const URL = process.env.URL || 'http://localhost:8000/';
const CUSTOMER = { customer_status: 'found', customer: { name: 'Bilal Ahmed', cnic_masked: '•••••-•••••••-3', city: 'Islamabad',
  card: { last4: '5502', status: 'active', type: 'Classic' } }, security: { question: null }, request: null, policy: null, eligibility: null };
const browser = await chromium.launch({ headless: false, args: ['--autoplay-policy=no-user-gesture-required'] });
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('ok -', m); };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/api/copilot', r => r.fulfill({ json: CUSTOMER }));
  await page.goto(URL);
  ok(await page.locator('.popup').count() === 5, 'five pop-ups exist in the page');
  ok(await page.locator('.popup:visible').count() === 0, 'no pop-ups before a call');
  ok((await page.textContent('#status')).includes('CoPilot is idle'), 'idle status');
  await page.locator('#scenario option[value="card_limit"]').waitFor({ state: 'attached' });
  await page.selectOption('#scenario', 'card_limit'); await page.click('#start');
  ok((await page.textContent('#status')).includes('CoPilot is Listening'), 'listening status');
  await page.locator('#card-customer').waitFor({ state: 'visible', timeout: 30000 });
  ok((await page.textContent('#card-customer')).includes('Bilal Ahmed'), 'customer pop-up shows the match');
  ok(await page.locator('#card-policy').isHidden(), 'policy pop-up still hidden');
  ok(/^Agent:/.test(await page.locator('#transcript .msg').first().innerText()), 'Agent: prefix');
  ok((await page.locator('#transcript').innerText()).includes('Caller:'), 'Caller: prefix');
  // TASK2-HERE
  // TASK3-HERE
  await page.screenshot({ path: process.env.OUT + '/ui-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: process.env.OUT + '/ui-mobile.png', fullPage: true });
  await page.click('#reset');
  ok(await page.locator('.popup:visible').count() === 0, 'reset hides pop-ups');
  // TASK2-AFTER-RESET
  // TASK3-AFTER-RESET
  ok(errors.length === 0, 'no page errors: ' + errors);
} finally { await browser.close(); }
