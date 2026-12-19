import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getBrowser } from './capture';
import type { SiteSpec } from './spec';

export type Check = { name: string; ok: boolean; detail: string };

export type TestReport = {
  passed: number;
  failed: number;
  durationMs: number;
  checks: Check[];
  screenshot: string;
};

export async function testReplica(
  htmlPath: string,
  spec: SiteSpec,
  outDir: string,
): Promise<TestReport> {
  const started = Date.now();
  const checks: Check[] = [];
  const record = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

  const browser = await getBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load', timeout: 20_000 });

  const info = await page.evaluate(() => {
    const style = (sel: string) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el as HTMLElement) : null;
    };
    const bodyStyle = getComputedStyle(document.body);
    const h1 = document.querySelector('h1');
    return {
      title: document.title,
      h1: h1?.textContent?.trim() ?? '',
      h1Count: document.querySelectorAll('h1').length,
      navLinks: document.querySelectorAll('.site-nav a').length,
      bg: bodyStyle.backgroundColor,
      h1Font: h1 ? getComputedStyle(h1).fontFamily : '',
      h1Size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
      textColor: bodyStyle.color,
      buttons: Array.from(document.querySelectorAll('.btn')).map((b) => b.textContent?.trim() ?? ''),
      imgsWithoutAlt: Array.from(document.querySelectorAll('img')).filter((i) => !i.alt).length,
      hasChat: Boolean(document.querySelector('#chat-panel')),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

  const toRgb = (hexColor: string) => {
    const h = hexColor.replace('#', '');
    if (h.length !== 6) return '';
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return `rgb(${r}, ${g}, ${b})`;
  };

  record('page loads without JS errors', pageErrors.length === 0, pageErrors.join('; ') || 'no errors');
  record('title present', info.title.length > 0, info.title || '(empty)');
  record('single h1 with text', info.h1Count === 1 && info.h1.length > 0, `${info.h1Count} h1, "${info.h1.slice(0, 60)}"`);
  record(
    'navigation rendered',
    spec.nav.length === 0 || info.navLinks > 0,
    `${info.navLinks} nav links (spec: ${spec.nav.length})`,
  );
  record(
    'background matches extracted token',
    toRgb(spec.theme.bg) === info.bg,
    `expected ${toRgb(spec.theme.bg)} got ${info.bg}`,
  );
  record(
    'heading font from source applied',
    info.h1Font.toLowerCase().includes(spec.theme.fonts.heading.split(',')[0].replace(/["']/g, '').trim().toLowerCase()),
    info.h1Font,
  );
  record('hero headline is visually prominent', info.h1Size >= 28, `${info.h1Size}px`);
  record(
    'primary actions have labels',
    spec.sections.every((s) => s.actions.length === 0) ||
      (info.buttons.length > 0 && info.buttons.every((t) => t.length > 0)),
    `${info.buttons.length} buttons`,
  );
  record('images have alt text', info.imgsWithoutAlt === 0, `${info.imgsWithoutAlt} missing`);
  record('no horizontal overflow at 1440px', info.overflow <= 1, `overflow ${info.overflow}px`);
  record(
    'chat surface reproduced',
    spec.ai.detected ? info.hasChat : true,
    spec.ai.detected ? (info.hasChat ? 'widget present' : 'missing widget') : 'source had no chat surface',
  );

  if (spec.ai.detected && info.hasChat) {
    const flow = await page
      .evaluate(async () => {
        (document.getElementById('chat-toggle') as HTMLButtonElement)?.click();
        const input = document.getElementById('chat-input') as HTMLTextAreaElement | null;
        const form = document.getElementById('chat-form') as HTMLFormElement | null;
        if (!input || !form) return { ok: false, detail: 'no composer' };
        input.value = 'What does this page do?';
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 900));
        const messages = document.querySelectorAll('#chat-log .msg').length;
        return { ok: messages >= 3, detail: `${messages} messages in log` };
      })
      .catch((err) => ({ ok: false, detail: String(err) }));
    record('chat composer accepts a message', flow.ok, flow.detail);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  record('no horizontal overflow at 390px', mobileOverflow <= 2, `overflow ${mobileOverflow}px`);

  await page.setViewportSize({ width: 1440, height: 900 });
  const screenshot = path.join(outDir, 'replica-shot.png');
  await page.screenshot({ path: screenshot, fullPage: false }).catch(() => undefined);

  await context.close();

  return {
    passed: checks.filter((c) => c.ok).length,
    failed: checks.filter((c) => !c.ok).length,
    durationMs: Date.now() - started,
    checks,
    screenshot: 'replica-shot.png',
  };
}
