import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { BrowserContext, Page } from 'playwright-core';

export type PageSummary = {
  url: string;
  title: string;
  headings: string[];
  buttons: string[];
  hasComposer: boolean;
  textLength: number;
  ok: boolean;
  note: string;
  file?: string;
};

export type InteractionProbe = {
  attempted: boolean;
  composer: string;
  submitted: boolean;
  replyAppeared: boolean;
  streaming: boolean;
  confidence: 'high' | 'low';
  latencyMs: number;
  replyChars: number;
  replyExcerpt: string;
  note: string;
};

const SKIP = /\/(log-?in|sign-?in|sign-?up|register|logout|cart|checkout|account|settings|delete)\b/i;
const ASSET = /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|css|js|json|xml|ico|woff2?)$/i;

export function pickLinks(links: { href: string }[], origin: string, max: number): string[] {
  const seen = new Set<string>([origin.replace(/\/$/, '')]);
  const out: string[] = [];
  for (const link of links) {
    let url: URL;
    try {
      url = new URL(link.href);
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    if (ASSET.test(url.pathname) || SKIP.test(url.pathname)) continue;
    const key = url.origin + url.pathname.replace(/\/$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url.href);
    if (out.length >= max) break;
  }
  return out;
}

export async function readSitemap(origin: string, max: number): Promise<string[]> {
  try {
    const res = await fetch(`${origin}/sitemap.xml`, {
      headers: { 'user-agent': 'AnunnaBot/0.2' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return Array.from(xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi))
      .map((m) => m[1])
      .filter((href) => href.startsWith(origin) && !SKIP.test(new URL(href).pathname))
      .slice(0, max);
  } catch {
    return [];
  }
}

async function summarizePage(page: Page): Promise<Omit<PageSummary, 'ok' | 'note'>> {
  return page.evaluate(() => {
    const text = (v: string | null | undefined) => (v || '').replace(/\s+/g, ' ').trim();
    return {
      url: location.href,
      title: document.title,
      headings: Array.from(document.querySelectorAll('h1, h2'))
        .map((h) => text(h.textContent).slice(0, 120))
        .filter(Boolean)
        .slice(0, 6),
      buttons: Array.from(document.querySelectorAll('button, a[role=button], a[class*="btn"]'))
        .map((b) => text(b.textContent).slice(0, 60))
        .filter(Boolean)
        .slice(0, 10),
      hasComposer: Boolean(
        document.querySelector(
          'textarea, [contenteditable="true"], input[placeholder*="message" i], input[placeholder*="ask" i]',
        ),
      ),
      textLength: text(document.body.innerText).length,
    };
  });
}

/** Visits a bounded set of same-origin pages and summarises what each one offers. */
export async function crawlPages(
  context: BrowserContext,
  origin: string,
  seeds: string[],
  outDir: string,
  max = 3,
): Promise<PageSummary[]> {
  const sitemap = await readSitemap(origin, max);
  const targets = Array.from(new Set([...seeds, ...sitemap])).slice(0, max);
  const summaries: PageSummary[] = [];

  const lowMem = process.env.ANUNNA_LOW_MEM === '1';
  for (const [index, target] of targets.entries()) {
    const fileName = `page-${index + 1}.html`;
    const page = await context.newPage();
    if (lowMem) {
      await page.route('**/*', (route) =>
        route.request().resourceType() === 'image' ? route.abort() : route.continue(),
      );
    }
    try {
      const res = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await page.waitForTimeout(700);
      const base = await summarizePage(page);
      summaries.push({
        ...base,
        ok: !res || res.status() < 400,
        note: res ? `HTTP ${res.status()}` : 'no response object',
        file: fileName,
      });
      await fs.writeFile(path.join(outDir, fileName), await page.content(), 'utf8').catch(
        () => undefined,
      );
    } catch (err) {
      summaries.push({
        url: target,
        title: '',
        headings: [],
        buttons: [],
        hasComposer: false,
        textLength: 0,
        ok: false,
        note: (err as Error).message.slice(0, 120),
      });
    } finally {
      await page.close().catch(() => undefined);
    }
  }
  return summaries;
}

const PROBE_TEXT = 'Hello! What can you help me with?';

export function emptyProbe(note: string): InteractionProbe {
  return {
    attempted: false,
    composer: '',
    submitted: false,
    replyAppeared: false,
    streaming: false,
    confidence: 'low' as const,
    latencyMs: 0,
    replyChars: 0,
    replyExcerpt: '',
    note,
  };
}

type Sample = [number, number, number];

/**
 * Runs inside the page: records [elapsedMs, bodyLength, tailLength]. tailLength is the text after
 * the echoed probe message — cookie banners and sidebars change bodyLength, the answer does not.
 */
const SAMPLER = (probe: string) => {
  const w = window as unknown as { __anunna?: { hits: Sample[] } };
  w.__anunna = { hits: [] };
  const start = performance.now();
  const timer = setInterval(() => {
    const state = w.__anunna;
    if (!state) return clearInterval(timer);
    const text = (document.body.innerText || '').replace(/\s+/g, ' ');
    const echo = text.lastIndexOf(probe.slice(0, 24));
    state.hits.push([
      Math.round(performance.now() - start),
      text.length,
      echo >= 0 ? text.length - echo - probe.slice(0, 24).length : -1,
    ]);
    if (state.hits.length > 600) clearInterval(timer);
  }, 100);
};

async function readSamples(page: Page): Promise<Sample[]> {
  return page
    .evaluate(() => (window as unknown as { __anunna?: { hits: Sample[] } }).__anunna?.hits ?? [])
    .catch(() => []);
}

const DISMISS = /^(continue|accept( all)?|agree|got it|i agree|allow all|ok(ay)?|close|dismiss)$/i;

async function dismissOverlays(page: Page) {
  const buttons = page.locator('button, [role=button]');
  const count = Math.min(await buttons.count().catch(() => 0), 40);
  for (let i = 0; i < count; i += 1) {
    const label = (await buttons.nth(i).innerText().catch(() => '')).trim();
    if (label && DISMISS.test(label)) {
      await buttons.nth(i).click({ timeout: 1_000 }).catch(() => undefined);
      await page.waitForTimeout(300);
      return;
    }
  }
}

/**
 * Sends one harmless message through the page's own composer and records what comes back:
 * that is the only way to see how a chat product actually renders an answer. The page samples
 * its own text length every 100ms, so slow round-trips between the driver and the browser
 * cannot hide a stream that finished early.
 */
export async function probeInteraction(page: Page, outDir: string): Promise<InteractionProbe> {
  const guarded = await page
    .evaluate(() => Boolean(document.querySelector('input[type="password"]')))
    .catch(() => false);
  if (guarded) return emptyProbe('password field on the page — probe skipped');

  const composer = page
    .locator(
      'textarea, [contenteditable="true"], input[placeholder*="message" i], input[placeholder*="ask" i]',
    )
    .first();

  if (!(await composer.count().catch(() => 0))) return emptyProbe('no composer found');

  await dismissOverlays(page);
  const baseline = await page.evaluate(() => document.body.innerText.length).catch(() => 0);
  const composerKind = await composer
    .evaluate((el) => {
      const node = el as HTMLElement;
      return node.tagName.toLowerCase() + (node.isContentEditable ? '[contenteditable]' : '');
    })
    .catch(() => 'unknown');

  try {
    await composer.click({ timeout: 4_000 });
    await page.keyboard.type(PROBE_TEXT, { delay: 12 });
  } catch (err) {
    return emptyProbe(`could not type: ${(err as Error).message.slice(0, 90)}`);
  }

  await page.evaluate(SAMPLER, PROBE_TEXT).catch(() => undefined);

  let submitted = false;
  await page.keyboard.press('Enter').catch(() => undefined);
  await page.waitForTimeout(1_200);

  // The typed text itself gets echoed into the transcript; an answer has to be longer than that.
  const needed = baseline + PROBE_TEXT.length + 25;
  /** Page chrome sits after the transcript too, so only growth past the first reading counts. */
  const tailBase = (hits: Sample[]) => {
    const tails = hits.map(([, , tail]) => tail).filter((t) => t >= 0);
    return tails.length ? tails[0] : null;
  };
  const answered = (hits: Sample[]) => {
    const base = tailBase(hits);
    if (base !== null) return hits.some(([, , tail]) => tail - base > 40);
    return hits.some(([, len]) => len > needed);
  };
  const grew = async () => answered(await readSamples(page));

  if (await grew()) {
    submitted = true;
  } else {
    const send = page
      .locator(
        'button[type="submit"], button[aria-label*="send" i], [data-testid*="send" i], button:has-text("Send")',
      )
      .first();
    if (await send.count().catch(() => 0)) {
      await send.click({ timeout: 3_000 }).catch(() => undefined);
      submitted = true;
    }
  }

  let hits = await readSamples(page);
  for (let i = 0; i < 4 && !answered(hits); i += 1) {
    await page.waitForTimeout(3_000);
    hits = await readSamples(page);
  }

  // Wait until the text stops growing so the excerpt shows the whole answer.
  let settled = hits[hits.length - 1]?.[1] ?? baseline;
  for (let i = 0; i < 10; i += 1) {
    if (!answered(hits)) break;
    await page.waitForTimeout(1_200);
    hits = await readSamples(page);
    const now = hits[hits.length - 1]?.[1] ?? baseline;
    if (now <= settled) break;
    settled = now;
  }

  const base = tailBase(hits);
  const tailMode = base !== null;
  const replied = hits.filter(([, len, tail]) => (tailMode ? tail - base > 40 : len > needed));
  const replyAppeared = replied.length > 0;
  const latencyMs = replyAppeared ? replied[0][0] : 0;
  const growthSteps = hits.filter(([, len, tail], i) => {
    if (i === 0) return false;
    return tailMode ? tail > hits[i - 1][2] : len > hits[i - 1][1];
  }).length;
  const last = hits[hits.length - 1];
  const replyChars = tailMode
    ? Math.max(0, (last?.[2] ?? base) - base)
    : Math.max(0, (last?.[1] ?? baseline) - baseline - PROBE_TEXT.length);
  const excerpt = await page
    .evaluate((probe: string) => {
      const role = document.querySelector(
        '[data-message-author-role="assistant"], [class*="assistant"], [class*="bot"]',
      ) as HTMLElement | null;
      const text = (document.body.innerText || '').replace(/\s+/g, ' ');
      const echo = text.lastIndexOf(probe);
      const candidate = echo >= 0 ? text.slice(echo + probe.length) : '';
      const picked = (candidate.trim().length > 15 ? candidate : role?.innerText || '') || text.slice(-600);
      return picked.replace(/\s+/g, ' ').trim().slice(0, 240);
    }, PROBE_TEXT)
    .catch(() => '');

  const streamed = replyAppeared && growthSteps >= 3;
  const chrome = /(privacy policy|terms of service|cookies?|accept all|sign in|log in to continue|subscribe)/i.test(
    excerpt,
  );
  const confidence: 'high' | 'low' =
    !chrome && (streamed || (replyAppeared && latencyMs >= 500)) ? 'high' : 'low';

  await page
    .screenshot({ path: path.join(outDir, 'shot-reply.png'), fullPage: false })
    .catch(() => undefined);
  await fs
    .writeFile(path.join(outDir, 'page-after-probe.html'), await page.content(), 'utf8')
    .catch(() => undefined);

  return {
    attempted: true,
    composer: composerKind,
    submitted,
    replyAppeared,
    streaming: streamed,
    confidence,
    latencyMs,
    replyChars,
    replyExcerpt: excerpt,
    note: replyAppeared
      ? confidence === 'high'
        ? `answer in ${(latencyMs / 1000).toFixed(1)}s, ${streamed ? 'text kept growing (streaming)' : 'rendered in one go'}`
        : 'the new text reads like a banner or consent notice, not an answer — weak signal'
      : 'sent, but no answer appeared while watching',
  };
}
