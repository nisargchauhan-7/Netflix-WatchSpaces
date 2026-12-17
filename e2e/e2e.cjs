// End-to-end test with two real browsers (host + viewer).
// Needs: npm i -D playwright (then npx playwright install chromium), a test video (see README below), and
// both servers running:  server: STORE=memory SEED_ON_BOOT=true npm start   client: npm run dev
// Make a test video:  ffmpeg -f lavfi -i testsrc=size=320x180:rate=10 -t 600 -c:v libvpx -b:v 60k -an e2e/test.webm
const { chromium } = require('playwright');
require('fs').mkdirSync(require('path').join(__dirname, 'out'), { recursive: true });
const fs = require('fs');
const video = fs.readFileSync(process.env.TEST_VIDEO || require('path').join(__dirname, 'test.webm'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

async function newUser(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, recordVideo: { dir: require('path').join(__dirname, 'out', 'videos', name), size: { width: 1280, height: 820 } } });
  await ctx.route(/commondatastorage.*\.mp4/, async (route) => {
    const range = route.request().headers().range;
    const headers = { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' };
    if (range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range); const s = Number(m[1]); const e = m[2] ? Number(m[2]) : video.length - 1;
      await route.fulfill({ status: 206, headers: { ...headers, 'Content-Range': `bytes ${s}-${e}/${video.length}`, 'Content-Length': String(e - s + 1) }, body: video.subarray(s, e + 1) });
    } else await route.fulfill({ status: 200, headers: { ...headers, 'Content-Length': String(video.length) }, body: video });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log(`[${name}] PAGE ERROR`, e.message));
  page.on('console', (m) => { if (m.type() === 'error') log(`[${name}] console.error`, m.text()); });
  return { ctx, page, name };
}
const pos = (p) => p.evaluate(() => document.querySelector('video').currentTime);

(async () => {
  const browser = await chromium.launch();
  const host = await newUser(browser, 'host'); const viewer = await newUser(browser, 'viewer');
  const results = [];
  const check = (name, ok, extra = '') => { results.push([name, ok]); log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };

  // login
  for (const [u, email] of [[host, 'host@watchspaces.dev'], [viewer, 'viewer@watchspaces.dev']]) {
    await u.page.goto('http://localhost:5173/login');
    await u.page.getByRole('button', { name: email.split('@')[0], exact: true }).click();
    await u.page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
    await u.page.waitForSelector('text=Recommended for you');
  }
  check('both users signed in and see dashboards', true);

  // host creates a room
  await host.page.getByRole('link', { name: 'Browse' }).click();
  await host.page.getByRole('link', { name: /^Big Buck Bunny\. Open details/ }).first().click();
  await host.page.getByRole('button', { name: /Watch with friends/ }).click();
  await host.page.getByRole('button', { name: 'Create room' }).click();
  await host.page.waitForSelector('[data-testid=video]');
  const codeBtn = await host.page.locator('button', { hasText: /^Code NX-/ }).innerText();
  const code = codeBtn.replace('Code ', '').trim();
  check('host created a room and got an invite code', /^NX-[A-Z0-9]{4}$/.test(code), code);

  // viewer joins by code
  await viewer.page.getByRole('link', { name: 'Join a room' }).click();
  await viewer.page.getByLabel('Invite code').fill(code);
  await viewer.page.getByRole('button', { name: 'Join room' }).click();
  await viewer.page.waitForSelector('[data-testid=video]');
  await host.page.waitForSelector('text=People (2)');
  check('viewer joined; host sees 2 people', true);
  await sleep(1500);

  // host plays -> viewer follows
  await host.page.evaluate(() => document.querySelector('video').play());
  await sleep(4500);
  const [hp, vp] = [await pos(host.page), await pos(viewer.page)];
  check('viewer is playing in sync with host', hp > 2 && Math.abs(hp - vp) < 0.6, `host=${hp.toFixed(2)} viewer=${vp.toFixed(2)} diff=${Math.abs(hp - vp).toFixed(3)}s`);
  const paused = await viewer.page.evaluate(() => document.querySelector('video').paused);
  check('viewer video is actually playing', !paused);

  // seek
  await host.page.evaluate(() => { document.querySelector('video').currentTime = 150; });
  await sleep(2500);
  const [hs, vs] = [await pos(host.page), await pos(viewer.page)];
  check('host seek propagates to viewer', vs > 149 && Math.abs(hs - vs) < 0.8, `host=${hs.toFixed(2)} viewer=${vs.toFixed(2)}`);

  // pause
  await host.page.evaluate(() => document.querySelector('video').pause());
  await sleep(1200);
  const vpaused = await viewer.page.evaluate(() => document.querySelector('video').paused);
  check('host pause propagates', vpaused);

  // chat
  await viewer.page.getByLabel('Chat message').fill('hello from the viewer <script>alert(1)</script>');
  await viewer.page.getByRole('button', { name: 'Send' }).click();
  await host.page.waitForSelector('[data-testid=chat-messages] >> text=hello from the viewer', { timeout: 4000 });
  const chatText = await host.page.locator('[data-testid=chat-messages]').innerText();
  check('chat delivered and markup stripped', chatText.includes('hello from the viewer') && !chatText.includes('<script>'));

  // AI Q&A (position ~150 => Frank (ts 160) not yet visible; go to 200 first)
  await host.page.evaluate(() => { document.querySelector('video').currentTime = 188; document.querySelector('video').play(); });
  await sleep(1500);
  await viewer.page.getByRole('button', { name: /AI co-pilot/ }).click();
  await viewer.page.getByLabel('Ask the AI co-pilot').fill('Who is Frank?');
  await viewer.page.getByRole('button', { name: 'Ask', exact: true }).click();
  await viewer.page.waitForSelector('[data-testid=ai-feed] .ai-answer', { timeout: 5000 });
  const ans = await viewer.page.locator('[data-testid=ai-feed] .ai-answer').last().innerText();
  const src = await viewer.page.locator('[data-testid=ai-feed] .sources .chip').allInnerTexts();
  check('AI answer is grounded with cited sources', /Frank/.test(ans) && src.length > 0, `"${ans.slice(0, 60)}…" sources=${JSON.stringify(src)}`);

  // trivia card at ts=190 and variation offer for host
  await sleep(2500);
  const feed = await viewer.page.locator('[data-testid=ai-feed]').innerText();
  check('trivia card appeared at its timestamp', /directed by Sacha Goedegebure/.test(feed));
  await host.page.waitForSelector('[data-testid=offer]', { timeout: 5000 });
  check('host is offered the upcoming variation point', true);

  // vote
  await host.page.getByRole('button', { name: 'Start 15s group vote' }).click();
  await viewer.page.waitForSelector('[data-testid=vote]');
  await viewer.page.getByRole('button', { name: /Playful caption/ }).click();
  await host.page.getByRole('button', { name: /Playful caption/ }).click();
  await sleep(500);
  await host.page.screenshot({ path: require('path').join(__dirname, 'out', 'host-vote.png') });
  await sleep(15000);
  const capV = await viewer.page.locator('[data-testid=caption]').innerText().catch(() => '');
  const capH = await host.page.locator('[data-testid=caption]').innerText().catch(() => '');
  check('winning variation is shown to every client', capV === capH && /Trouble on four little legs/.test(capV), `viewer="${capV}" host="${capH}"`);

  // captions in another locale
  await viewer.page.screenshot({ path: require('path').join(__dirname, 'out', 'viewer-room.png') });
  await host.page.screenshot({ path: require('path').join(__dirname, 'out', 'host-room.png') });

  // host ends session -> viewer sees summary
  host.page.on('dialog', (d) => d.accept());
  await host.page.getByRole('button', { name: 'End session' }).click();
  await viewer.page.waitForSelector('text=Session ended', { timeout: 5000 });
  check('ending the session shows a summary to everyone', true);
  await host.page.waitForSelector('text=Session ended');
  await host.page.getByRole('link', { name: 'Back to dashboard' }).click();
  await host.page.waitForSelector('text=Past watch spaces');
  await sleep(500);
  const past = await host.page.locator('table').innerText();
  check('past session analytics appear on the dashboard', /Big Buck Bunny/.test(past), past.replace(/\s+/g, ' ').slice(0, 120));
  await host.page.screenshot({ path: require('path').join(__dirname, 'out', 'host-dashboard.png'), fullPage: true });


  // admin: malformed timeline is rejected with clear errors; a valid one passes validation
  const admin = await newUser(browser, 'admin');
  await admin.page.goto('http://localhost:5173/login');
  await admin.page.getByRole('button', { name: 'admin', exact: true }).click();
  await admin.page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await admin.page.getByRole('link', { name: 'Admin console' }).click();
  await admin.page.getByRole('tab', { name: 'Titles and timelines' }).click();
  await admin.page.getByLabel('Timeline').fill('{"events":[{"ts":1,"type":"character"}]}');
  await admin.page.getByRole('button', { name: 'Validate and upload' }).click();
  await admin.page.waitForSelector('.alert.error');
  const adminErr = await admin.page.locator('.alert.error').innerText();
  check('admin upload of a malformed timeline is rejected with a clear error', /characterId/.test(adminErr), adminErr.replace(/\s+/g, ' ').slice(0, 90));
  await admin.page.screenshot({ path: require('path').join(__dirname, 'out', 'admin-rejected-upload.png') });
  await admin.page.getByRole('button', { name: 'Insert example' }).click();
  await admin.page.getByRole('button', { name: 'Validate only' }).click();
  await admin.page.waitForSelector('.alert.ok');
  check('admin validation accepts a well-formed timeline', /Valid/.test(await admin.page.locator('.alert.ok').innerText()));
  // viewer cannot reach the admin page
  await viewer.page.goto('http://localhost:5173/admin');
  await viewer.page.waitForTimeout(500);
  check('a viewer is redirected away from the admin page', !/\/admin/.test(viewer.page.url()));

  for (const u of [host, viewer, admin]) await u.ctx.close(); // flushes the screen recordings
  await browser.close();
  const failed = results.filter(([, ok]) => !ok);
  log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('E2E crashed:', e); process.exit(2); });
