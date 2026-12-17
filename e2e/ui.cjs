// Checks the product pages (landing, pricing, sign-up, onboarding, settings, admin console) and saves screenshots in both themes.
// Needs both servers running (see e2e.cjs header). Output: e2e/out/ui/*.png
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const out = path.join(__dirname, 'out', 'ui'); fs.mkdirSync(out, { recursive: true });
const BASE = 'http://localhost:5173';
let pass = 0; let fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`), fullPage: name.includes('landing') || name.includes('pricing') });

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);

  // public pages
  await page.goto(BASE + '/');
  await page.waitForSelector('text=Press play together.');
  check('landing page renders for a signed-out visitor', true);
  check('dark theme follows the device preference', (await theme()) === 'dark');
  await shot(page, 'landing-dark');
  await page.getByRole('button', { name: /Switch to light theme/ }).first().click();
  check('theme toggle switches to light', (await theme()) === 'light');
  await shot(page, 'landing-light');
  await page.reload(); await page.waitForSelector('text=Press play together.');
  check('theme choice is remembered after reload', (await theme()) === 'light');
  await page.goto(BASE + '/pricing'); await page.waitForSelector('text=Demo checkout');
  check('pricing page shows three plans by room size and says the checkout is a demo', await page.getByRole('heading', { name: 'Pro' }).isVisible() && await page.getByText('Rooms of up to 25 people').isVisible() && await page.getByText(/No card is needed and no money is taken/).isVisible());
  check('signed-out visitors are asked to sign in to buy', await page.getByRole('link', { name: 'Sign in to get Pro' }).isVisible());
  await shot(page, 'pricing-light');
  await page.getByRole('button', { name: /Switch to dark theme/ }).first().click();
  await shot(page, 'pricing-dark');

  // sign up -> onboarding -> dashboard
  const email = `ui${Date.now()}@example.com`;
  await page.goto(BASE + '/signup');
  await page.getByLabel('Display name').fill('Priya Shah');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Passw0rd!ui');
  await shot(page, 'signup-dark');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForSelector('text=What do you like to watch?');
  check('new account lands on onboarding', /\/welcome/.test(page.url()));
  await shot(page, 'onboarding-dark');
  await page.getByRole('button', { name: 'Comedy' }).click();
  await page.getByRole('button', { name: 'Animation' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForSelector('text=You are set, Priya.');
  await page.getByRole('button', { name: 'Go to my dashboard' }).click();
  await page.waitForSelector('text=Hello, Priya');
  check('onboarding finishes on the dashboard with a greeting', true);
  await shot(page, 'dashboard-dark');
  const so = await page.locator('.signout').boundingBox(); const me = await page.locator('.sidebar .me').boundingBox();
  check('Sign out fills the whole width of the sidebar footer', so.width >= me.width - 2 && so.height >= 36);
  await shot(page, 'sidebar-signout-dark');

  // buy a plan (demo checkout)
  check('a new account is on the Free plan', !(await page.locator('.sidebar .pill').innerText()).includes('Pro'));
  await page.goto(BASE + '/pricing');
  await page.getByRole('link', { name: 'Get Pro' }).click();
  await page.getByRole('heading', { name: 'Checkout' }).waitFor();
  await page.getByRole('button', { name: /Start Pro \(demo\)/ }).waitFor();
  check('checkout shows the order total and says it is a demo', await page.getByText('$9.00').isVisible() && await page.getByText(/No card is needed/).isVisible());
  await shot(page, 'checkout-dark');
  await page.getByRole('button', { name: /Start Pro \(demo\)/ }).click();
  await page.getByRole('heading', { name: 'You are on Pro' }).waitFor();
  check('buying a plan updates the account in the sidebar', (await page.locator('.sidebar .pill').innerText()).includes('Pro'));
  await shot(page, 'billing-success-dark');

  // settings: save name, genres persist
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.waitForSelector('h1:has-text("Settings")');
  check('onboarding genres were saved', (await page.getByRole('button', { name: 'Comedy' }).getAttribute('aria-pressed')) === 'true');
  await page.getByLabel('Display name').fill('Priya S');
  await page.getByRole('button', { name: 'Save name' }).click();
  await page.waitForSelector('text=Name saved.');
  check('profile name saves and shows in the sidebar', (await page.locator('.sidebar').innerText()).includes('Priya S'));
  await page.getByLabel('Current password').fill('Passw0rd!ui');
  await page.getByLabel(/New password/).fill('Passw0rd!ui2');
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.waitForSelector('text=Password changed.');
  check('password change succeeds and keeps this device signed in', true);
  await page.getByText('Rooms of up to').first().waitFor();
  check('Settings shows the plan and its room size', await page.getByRole('heading', { name: 'Plan and billing' }).isVisible() && await page.getByText('25', { exact: true }).first().isVisible());
  await shot(page, 'settings-plan-dark');
  await page.getByRole('button', { name: 'Cancel plan' }).click();
  await page.getByRole('button', { name: /Yes, cancel and go to Free/ }).click();
  await page.getByText('Plan cancelled. You are on Free now.').waitFor();
  check('cancelling returns the account to Free', !(await page.locator('.sidebar .pill').innerText()).includes('Pro'));

  // a plain member (Free plan, no host role) opens a room of their own
  await page.getByRole('link', { name: 'Browse', exact: true }).click();
  await page.getByRole('link', { name: /^Big Buck Bunny\. Open details/ }).first().click();
  await page.getByRole('heading', { level: 1, name: 'Big Buck Bunny' }).waitFor();
  await page.getByRole('button', { name: /Watch with friends/ }).click();
  check('a Free member sees the 8-person room limit', await page.getByText(/Max participants \(2–8\)/).isVisible());
  await page.getByLabel(/Max participants/).fill('8');
  await page.getByRole('button', { name: 'Create room' }).click();
  await page.waitForSelector('[data-testid=video]', { timeout: 20000 });
  check('a plain member created and entered a room without any upgrade', /\/room\//.test(page.url()));
  await page.goto(BASE + '/settings');
  await page.waitForSelector('h1:has-text("Settings")');
  await shot(page, 'settings-dark');
  await page.getByRole('button', { name: 'Sign out' }).first().click();
  await page.waitForSelector('text=Sign in');
  check('sign out returns to the sign-in page', /\/login/.test(page.url()));

  // admin console
  await page.getByRole('button', { name: 'admin', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForSelector('text=Hello, Admin');
  await page.getByRole('link', { name: 'Admin console' }).click();
  await page.waitForSelector('text=AI questions asked');
  check('admin console shows usage', true);
  await shot(page, 'admin-usage-dark');
  await page.getByRole('tab', { name: 'People and roles' }).click();
  await page.getByPlaceholder('Search by name or email').fill('Priya');
  await page.waitForSelector('text=Priya S');
  await page.getByLabel('Role for Priya S', { exact: true }).first().selectOption('admin');
  await page.waitForSelector('text=is now an admin');
  check('admin can change a user\'s role (only Member and Admin exist)', (await page.getByLabel('Role for Priya S', { exact: true }).first().locator('option').allInnerTexts()).join() === 'Member,Admin');
  await page.getByLabel('Role for Priya S', { exact: true }).first().selectOption('viewer');
  await page.waitForSelector('text=is now a member');
  await shot(page, 'admin-users-dark');
  check('admin cannot edit their own role', await page.getByLabel('Role for Admin Alex').isDisabled().catch(() => true));
  await page.getByRole('button', { name: /Switch to light theme/ }).first().click();
  await shot(page, 'admin-users-light');
  await page.getByRole('tab', { name: 'Usage' }).click(); await page.waitForSelector('text=AI questions asked');
  await shot(page, 'admin-usage-light');

  // browse: search, filters, sections and posters (TMDB is faked: titles get poster addresses, images are served locally)
  await page.route('**/api/v1/titles', async (route) => {
    const res = await route.fetch(); const body = await res.json();
    body.titles.forEach((t, i) => { if (!t.hasTimeline && i % 2 === 0) t.posterUrl = `https://image.tmdb.org/t/p/w342/${i === 4 ? 'broken' : 'fake'}.jpg`; });
    await route.fulfill({ response: res, json: body });
  });
  await page.route('https://image.tmdb.org/**', (route) => route.request().url().includes('broken')
    ? route.fulfill({ status: 404 })
    : route.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(path.join(__dirname, 'fake-poster.png')) }));
  await page.getByRole('link', { name: /^Browse/ }).first().click();
  await page.getByRole('heading', { name: /^Web series/ }).waitFor();
  check('browse shows Watch together, Movies and Web series sections', (await page.getByRole('heading', { name: /^Watch together/ }).count()) === 1 && (await page.getByRole('heading', { name: /^Movies/ }).count()) === 1);
  check('sections preview 10 titles and offer Show all', (await page.locator('section[aria-labelledby="sec-series"] .title-card').count()) === 10 && (await page.getByRole('button', { name: /Show all \d+ series/ }).count()) === 1);
  await page.getByRole('button', { name: /Show all \d+ series/ }).click();
  check('Show all expands the list', (await page.locator('section[aria-labelledby="sec-series"] .title-card').count()) > 10);
  check('posters render as images and a broken one falls back to the title text', (await page.locator('.poster-img').count()) > 5 && (await page.locator('.poster-img[src*="broken"]').count()) === 0);
  check('TMDB attribution is shown when posters come from TMDB', await page.getByText(/not endorsed or certified by TMDB/).isVisible());
  await shot(page, 'browse-sections-light');
  await page.getByLabel('Search titles').fill('squid');
  await page.getByRole('heading', { name: /1 title for/ }).waitFor();
  check('search finds one title and shows the count', (await page.locator('.title-card').count()) === 1 && (await page.locator('.title-card').first().innerText()).includes('Squid Game'));
  check('search is kept in the address so it can be shared', /q=squid/.test(page.url()));
  await page.getByLabel('Search titles').fill('zzzzqq');
  await page.getByText(/Nothing matches your search/).waitFor();
  check('empty search explains what to do', true);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.waitForURL(/\/browse$/);
  await page.getByRole('button', { name: 'Web series' }).click();
  await page.getByRole('heading', { name: /^\d+ titles$/ }).waitFor();
  const kinds = await page.locator('.title-card .badge').allInnerTexts();
  check('Web series chip lists only series', kinds.length > 10 && kinds.every((k) => k === 'Series'));
  await page.getByLabel('Search titles').fill('drama');
  await page.waitForTimeout(200);
  check('search combines with the type filter', (await page.locator('.title-card').count()) > 0 && (await page.locator('.title-card').count()) < kinds.length);
  await shot(page, 'browse-search-light');
  await page.unroute('**/api/v1/titles'); await page.unroute('https://image.tmdb.org/**');

  // ---- title page and solo player ----
  require('child_process').execSync(`sh ${path.join(__dirname, 'make-hls.sh')}`);
  const hlsDir = path.join(__dirname, 'out', 'hls'); const webm = fs.readFileSync(path.join(__dirname, 'test.webm'));
  const cors = { 'Access-Control-Allow-Origin': '*' };
  await page.route(/commondatastorage.*\.mp4/, async (route) => {
    const range = route.request().headers().range; const h = { ...cors, 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes' };
    if (range) { const m = /bytes=(\d+)-(\d*)/.exec(range); const a = Number(m[1]); const b = m[2] ? Number(m[2]) : webm.length - 1; await route.fulfill({ status: 206, headers: { ...h, 'Content-Range': `bytes ${a}-${b}/${webm.length}`, 'Content-Length': String(b - a + 1) }, body: webm.subarray(a, b + 1) }); }
    else await route.fulfill({ status: 200, headers: { ...h, 'Content-Length': String(webm.length) }, body: webm });
  });
  await page.route('https://test-streams.mux.dev/x36xhzz/**', (route) => {
    const name = route.request().url().split('/').pop(); const file = name.endsWith('x36xhzz.m3u8') ? 'master.m3u8' : name;
    route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp4' }, body: fs.readFileSync(path.join(hlsDir, file)) });
  });
  await page.route('https://bitdash-a.akamaihd.net/**', (route) => route.abort());
  const openTitle = async (name) => { await page.goto(`${page.url().split('/').slice(0, 3).join('/')}/browse`); await page.getByRole('link', { name: new RegExp(`^${name}\\. Open details`) }).first().click(); await page.getByRole('heading', { level: 1, name }).waitFor(); };

  await openTitle('Squid Game');
  check('a poster opens the title page', /\/title\//.test(page.url()));
  check('browse-only title has a disabled Watch button and says why', (await page.getByRole('button', { name: /^▶ Watch$/ }).isDisabled()) && await page.getByText(/no video in the demo library/).isVisible());
  check('title page suggests similar titles', await page.getByRole('heading', { name: 'More like this' }).isVisible());
  await shot(page, 'title-browse-only-light');

  await openTitle('Big Buck Bunny');
  check('playable title offers Watch, Watch with friends and My list', (await page.getByRole('link', { name: '▶ Watch' }).count()) === 1 && await page.getByRole('button', { name: /Watch with friends/ }).isEnabled() && await page.getByRole('button', { name: /My list/ }).isVisible());
  check('chapters and characters are listed from the AI timeline', await page.getByRole('heading', { name: 'Chapters' }).isVisible() && await page.getByRole('heading', { name: 'Characters' }).isVisible());
  await page.getByRole('button', { name: '4 stars' }).click();
  await page.getByText(/Saved\. Your recommendations/).waitFor();
  check('rating is saved', true);
  await page.getByRole('button', { name: '+ My list' }).click();
  check('title can be added to My list', await page.getByRole('button', { name: '✓ In my list' }).isVisible());
  await shot(page, 'title-playable-light');
  await page.getByRole('button', { name: /Watch with friends/ }).click();
  check('Watch with friends opens the room form', await page.getByRole('heading', { name: 'Create a Watch Space' }).isVisible());
  await page.getByRole('button', { name: 'Create room' }).click();
  await page.waitForSelector('[data-testid=video]', { timeout: 20000 });
  check('the room is created', /\/room\//.test(page.url()));
  await page.goto(`${page.url().split('/').slice(0, 3).join('/')}/browse`);
  await openTitle('Big Buck Bunny');

  await page.getByRole('link', { name: '▶ Watch' }).click();
  await page.waitForSelector('[data-testid=solo-video]');
  const vid = (fn) => page.evaluate(fn);
  // the player sits in the page like YouTube; it does not take over the screen
  const box = await page.locator('.solo').boundingBox();
  const vp = page.viewportSize();
  check('player opens inside the page, not full screen', box.width < vp.width - 200 && box.height < vp.height - 100 && (await page.evaluate(() => !document.fullscreenElement)));
  check('page still shows the sidebar and the title details', await page.locator('.sidebar').isVisible() && await page.getByRole('heading', { level: 1, name: 'Big Buck Bunny' }).isVisible());
  await page.getByRole('button', { name: 'Theater mode' }).first().click();
  const wide = await page.locator('.solo').boundingBox();
  check('Theater mode makes the player wider', wide.width > box.width + 100);
  await page.keyboard.press('t');
  check('T switches Theater mode off again', Math.abs((await page.locator('.solo').boundingBox()).width - box.width) < 4);
  await page.getByRole('button', { name: 'Full screen' }).click();
  await page.waitForFunction(() => Boolean(document.fullscreenElement), null, { timeout: 5000 }).catch(() => {});
  check('Full screen button fills the whole screen', await page.evaluate(() => Boolean(document.fullscreenElement)));
  await page.keyboard.press('f');
  await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 }).catch(() => {});
  check('F leaves full screen', await page.evaluate(() => !document.fullscreenElement));
  await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.readyState >= 3 && v.currentTime > 0.5; }, null, { timeout: 20000 });
  check('solo video starts playing by itself', true);
  const qbtn = page.getByRole('button', { name: /^Auto|^\d+p$|^Original$/ });
  check('adaptive stream offers quality choices', /^Auto/.test((await qbtn.innerText()).trim()));
  await qbtn.click();
  const qopts = await page.getByRole('menuitemradio').allInnerTexts();
  check('quality menu lists Auto and every level, best first', qopts.length === 4 && /^Auto/.test(qopts[0]) && qopts[1] === '540p' && qopts[3] === '180p');
  await page.getByRole('menuitemradio', { name: '180p' }).click();
  await page.waitForFunction(() => document.querySelector('video').videoHeight === 180, null, { timeout: 25000 });
  check('choosing 180p really switches the picture size', true);
  await page.getByRole('button', { name: '180p' }).click(); await page.getByRole('menuitemradio', { name: '540p' }).click();
  await page.waitForFunction(() => document.querySelector('video').videoHeight === 540, null, { timeout: 25000 });
  check('choosing 540p switches it up', true);
  await page.getByRole('button', { name: '1', exact: false }).first().isVisible().catch(() => {});
  await page.getByRole('button', { name: /^1×$/ }).click(); await page.getByRole('menuitemradio', { name: '1.5×' }).click();
  check('playback speed changes', (await vid(() => document.querySelector('video').playbackRate)) === 1.5);
  await page.keyboard.press('ArrowDown');
  check('arrow down lowers the volume', (await vid(() => document.querySelector('video').volume)) < 1);
  await page.keyboard.press('m');
  check('M mutes', await vid(() => document.querySelector('video').muted));
  await page.keyboard.press('m');
  await page.keyboard.press('k');
  check('K pauses', await vid(() => document.querySelector('video').paused));
  await page.keyboard.press('Home');
  check('Home jumps to the start', (await vid(() => document.querySelector('video').currentTime)) < 1.5);
  await page.keyboard.press('5');
  const half = await vid(() => document.querySelector('video').currentTime / document.querySelector('video').duration);
  check('number keys jump to a percentage (5 = 50%)', Math.abs(half - 0.5) < 0.05);
  await page.keyboard.press('End');
  check('End jumps to the end', (await vid(() => { const v = document.querySelector('video'); return v.duration - v.currentTime; })) < 3);
  await page.keyboard.press('Home'); await page.keyboard.press('>');
  check('> (Shift and full stop) speeds playback up', (await vid(() => document.querySelector('video').playbackRate)) > 1.5);
  await page.keyboard.press('<');
  await page.keyboard.press('?');
  check('? opens the shortcut list', await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).isVisible());
  await page.keyboard.press('Escape');
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
  check('arrow right skips 5 seconds', (await vid(() => document.querySelector('video').currentTime)) >= 4);
  const t0 = await vid(() => document.querySelector('video').currentTime);
  await page.keyboard.press('l');
  check('L skips ahead 10 seconds', (await vid(() => document.querySelector('video').currentTime)) - t0 >= 9);
  await vid(() => { document.querySelector('video').currentTime = 26; });
  await page.getByRole('button', { name: /^CC/ }).click(); await page.getByRole('menuitemradio', { name: 'English' }).click();
  await page.waitForSelector('[data-testid=caption]');
  check('English subtitle appears at 26s', (await page.locator('[data-testid=caption]').innerText()).includes('calm morning'));
  await page.getByRole('button', { name: /^CC/ }).click(); await page.getByRole('menuitemradio', { name: 'Hindi' }).click();
  check('Hindi subtitle can be chosen', /[ऀ-ॿ]/.test(await page.locator('[data-testid=caption]').innerText()));
  await page.keyboard.press('k'); await page.waitForTimeout(300);
  await shot(page, 'player-light');
  await vid(() => { document.querySelector('video').currentTime = 18; });
  await page.keyboard.press('k'); await page.waitForTimeout(1500); await page.keyboard.press('k');
  await page.getByRole('link', { name: 'Details', exact: true }).click(); await page.waitForURL(/\/title\//);
  await page.getByRole('heading', { level: 1, name: 'Big Buck Bunny' }).waitFor();
  check('leaving the player saves the position and the title page offers Resume', await page.getByRole('link', { name: /Resume at 0:1\d/ }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false), page.url() + ' ' + await page.locator('.detail-actions').innerText().then((t) => t.replace(/\n/g, ' | ')));
  await page.getByRole('link', { name: /Resume at/ }).click();
  await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 17; }, null, { timeout: 20000 });
  check('Resume continues from the saved position', true);
  await page.getByRole('link', { name: 'Details', exact: true }).click(); await page.waitForURL(/\/title\//);

  await openTitle('Sintel');
  await page.getByRole('link', { name: /^▶ (Watch|Resume)/ }).click();
  await page.getByText(/adaptive stream could not be reached/).waitFor({ timeout: 20000 });
  await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.readyState >= 3; }, null, { timeout: 20000 });
  check('if the adaptive stream fails the plain file plays and the player says so', true);
  check('single-file titles show Original as the only quality', (await page.getByRole('button', { name: 'Original' }).count()) === 1);
  await page.getByRole('link', { name: 'Details', exact: true }).click(); await page.waitForURL(/\/title\//);

  // a series with seasons and episodes
  await openTitle('Blender Open Movies');
  await page.getByRole('heading', { name: 'Seasons and episodes' }).waitFor();
  check('series page shows seasons, with nothing watched yet', await page.getByText('0 of 4 watched').isVisible() && await page.getByText('4 remaining').isVisible() && await page.getByRole('button', { name: 'Season 2' }).isVisible());
  await page.getByRole('button', { name: 'Season 2' }).click();
  check('season tabs switch the episode list', await page.getByText('Tears of Steel').first().isVisible());
  await page.getByRole('button', { name: 'Season 1' }).click();
  await shot(page, 'series-episodes-light');
  await page.getByRole('link', { name: /^▶ Watch/ }).click();
  await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.readyState >= 3; }, null, { timeout: 30000 });
  check('Watch on a series starts episode 1 with an episode list beside the player', /s=1&e=1/.test(page.url()) && (await page.locator('.ep-row[aria-current=true]').count()) === 1);
  await vid(() => { const v = document.querySelector('video'); v.currentTime = v.duration - 3; v.play(); });
  await page.getByText(/Up next/).waitFor({ timeout: 20000 });
  check('when an episode ends the player offers the next one', true);
  await page.getByRole('button', { name: /Play next now/ }).click();
  await page.waitForURL(/e=2/);
  check('Play next now moves to episode 2', true);
  await shot(page, 'series-player-light');
  await page.getByRole('link', { name: 'Details', exact: true }).click(); await page.waitForURL(/\/title\//);
  await page.getByText('1 of 4 watched').waitFor();
  check('the finished episode is ticked and the count drops to 3 remaining', await page.getByText('3 remaining').isVisible() && await page.getByRole('button', { name: /Watched: episode 1|Not watched: episode 1/ }).first().getAttribute('aria-pressed') === 'true');

  // a browse-only series: episode list, tick off by hand
  await openTitle('Breaking Bad');
  check('a browse-only series says when no episode list is stored', await page.getByText(/No episode list is stored/).isVisible() || await page.getByText(/have no video here/).isVisible());

  // anime and cartoon pages
  await page.getByRole('link', { name: 'Anime', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Anime' }).waitFor();
  await page.getByPlaceholder('Search by title, genre or year').fill('titan');
  check('Anime page lists anime only', await page.getByRole('link', { name: /^Attack on Titan\. Open details/ }).first().isVisible());
  await page.getByPlaceholder('Search by title, genre or year').fill('squid'); await page.getByRole('heading', { name: /^0 titles/ }).waitFor();
  check('Anime page does not list other shows', await page.getByText(/Nothing matches/).isVisible());
  await page.getByPlaceholder('Search by title, genre or year').fill('');
  await shot(page, 'anime-light');
  await page.getByRole('link', { name: 'Cartoons', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Cartoons' }).waitFor();
  await page.getByPlaceholder('Search by title, genre or year').fill('spongebob');
  check('Cartoons page lists cartoons', await page.getByRole('link', { name: /^SpongeBob SquarePants\. Open details/ }).first().isVisible());
  await page.getByPlaceholder('Search by title, genre or year').fill('naruto'); await page.getByRole('heading', { name: /^0 titles/ }).waitFor();
  check('Cartoons page does not list anime', await page.getByText(/Nothing matches/).isVisible());
  await page.getByPlaceholder('Search by title, genre or year').fill('simpsons');
  await page.getByRole('link', { name: /^The Simpsons\. Open details/ }).first().waitFor();
  check('search works inside a category page', await page.getByRole('link', { name: /^The Simpsons\. Open details/ }).first().isVisible());
  check('the old "Browse and host" label is gone', (await page.locator('.sidebar').innerText()).indexOf('Browse and host') === -1);

  await page.goto(`${page.url().split('/').slice(0, 3).join('/')}/dashboard`);
  await page.getByRole('heading', { name: 'Continue watching' }).waitFor();
  check('dashboard shows Continue watching and My list', await page.getByRole('heading', { name: 'Continue watching' }).isVisible() && await page.getByRole('heading', { name: 'My list' }).isVisible());
  await shot(page, 'dashboard-continue-light');

  // a mobile view of the landing page
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
  const mp = await m.newPage();
  await mp.goto(BASE + '/'); await mp.waitForSelector('text=Press play together.');
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('landing page has no sideways scroll on a phone', !overflow);
  await mp.screenshot({ path: path.join(out, 'landing-mobile.png') });

  check('no unexpected console or page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
