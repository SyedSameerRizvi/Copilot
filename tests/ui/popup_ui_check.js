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
  ok(await page.locator('[role=status] #timer').count() === 0, 'timer is outside the live region');
  const n0 = await page.locator('#transcript .msg').count();
  await page.evaluate(() => { voice.pause(); voice.dispatchEvent(new Event('error')); });  // clip fails mid-play
  await page.locator('#transcript .msg').nth(n0).waitFor({ timeout: 8000 });
  ok(true, 'call continues after an audio error mid-play');
  const bb = await page.locator('#card-customer').boundingBox();
  await page.mouse.click(bb.x + 60, bb.y + 15);
  ok(await page.locator('#card-customer').evaluate(e => !e.classList.contains('dragged')), 'plain click on the title bar does not undock');
  await page.route('**/api/copilot', r => r.fulfill({ json: { ...CUSTOMER, security: { question: 'Aapki walida ka naam kya hai?', attempt: 1, status: 'pending' } } }));
  const b0 = await page.locator('#card-customer').boundingBox();
  await page.mouse.move(b0.x + 60, b0.y + 15); await page.mouse.down();
  await page.mouse.move(b0.x + 460, b0.y + 315, { steps: 5 }); await page.mouse.up();
  ok((await page.locator('#card-customer').boundingBox()).x > b0.x + 200, 'drag moves the pop-up');
  await page.mouse.move(b0.x + 460, b0.y + 315); await page.mouse.down();
  await page.mouse.move(5000, 5000, { steps: 5 }); await page.mouse.up();
  const bc = await page.locator('#card-customer').boundingBox();
  ok(bc.x < 1440 - 40 && bc.y < 900 - 30, 'drop is clamped inside the viewport');
  await page.getByRole('button', { name: 'Minimize Customer' }).click();
  ok(await page.locator('#card-customer').isHidden(), 'minimize hides the pop-up');
  await page.locator('#tabs button', { hasText: 'Customer' }).click();
  ok(await page.locator('#card-customer').isVisible(), 'tab restores it');
  ok(await page.locator('#tabs button').count() === 0, 'tab removed on restore');
  await page.evaluate(() => askCopilot());  // force an update now instead of waiting for the next caller line
  await page.locator('#card-security').waitFor({ state: 'visible', timeout: 30000 });
  await page.getByRole('button', { name: 'Minimize Security check' }).click();
  await page.route('**/api/copilot', r => r.fulfill({ json: { ...CUSTOMER, security: { question: 'Aapki walida ka naam kya hai?', attempt: 1, status: 'verified' } } }));
  await page.evaluate(() => askCopilot());
  await page.locator('#tabs button.flash').waitFor({ timeout: 10000 });
  ok(await page.locator('#card-security').isHidden(), 'update flashes the tab, pop-up stays minimized');
  await page.locator('#tabs button', { hasText: 'Security check' }).click();
  await page.getByRole('button', { name: 'Close Security check' }).click();
  await page.route('**/api/copilot', r => r.fulfill({ json: { ...CUSTOMER, security: { question: 'Aapki walida ka naam kya hai?', attempt: 2, status: 'pending' } } }));
  await page.evaluate(() => askCopilot());
  await page.waitForTimeout(1500);  // let the update render
  ok(await page.locator('#card-security').isHidden(), 'closed pop-up stays closed on updates');
  await page.getByRole('button', { name: 'Minimize Customer' }).click();
  ok(await page.locator('#save-text').isEnabled(), 'save text enabled once lines exist');
  const [t] = await Promise.all([page.waitForEvent('download'), page.click('#save-text')]);
  ok(/^call-\d{8}-\d{6}\.txt$/.test(t.suggestedFilename()), 'txt filename');
  const txt = require('fs').readFileSync(await t.path(), 'utf8');
  ok(txt.includes('Agent: Assalam o alaikum') && txt.includes('Caller: '), 'txt has prefixed lines');
  const [a] = await Promise.all([page.waitForEvent('download'), page.click('#save-audio')]);
  ok(a.suggestedFilename().endsWith('.mp3') && require('fs').statSync(await a.path()).size > 5000, 'mp3 download has audio');
  await page.screenshot({ path: process.env.OUT + '/ui-desktop.png' });
  await page.click('#reset');
  ok(await page.locator('.popup:visible').count() === 0, 'reset hides pop-ups');
  ok(await page.locator('#tabs button').count() === 0, 'reset empties tabs');
  await page.click('#start');
  await page.locator('#card-customer').waitFor({ state: 'visible', timeout: 30000 });
  ok(await page.locator('#card-customer').evaluate(e => !e.classList.contains('dragged') && !e.style.left), 'new call: pop-up back in the stack');
  await page.click('#reset');
  ok(await page.locator('#save-audio').isDisabled() && await page.locator('#save-text').isDisabled(), 'save buttons disabled after reset');
  ok(errors.length === 0, 'no page errors: ' + errors);
} finally { await browser.close(); }
