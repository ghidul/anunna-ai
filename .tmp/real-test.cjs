const { captureSite, closeBrowser } = require('./build/capture.js');
const url = process.argv[2];
(async () => {
  const t = Date.now();
  const c = await captureSite(url, '.tmp-run-' + new URL(url).hostname.replace(/\W/g, ''));
  console.log(JSON.stringify({
    url, ms: Date.now() - t,
    title: c.title,
    ai: c.ai.detected,
    signals: c.ai.signals.slice(0, 6),
    pages: c.pages.map(p => new URL(p.url).pathname + (p.ok ? '' : ' !') ),
    probe: c.interaction,
  }, null, 1));
  await closeBrowser();
})().catch(async (e) => { console.error('FAIL', e.message); await closeBrowser(); process.exit(1); });
