import { promises as fs } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { USER_AGENT } from './policy';
import { crawlPages, emptyProbe, pickLinks, probeInteraction } from './deep';
import type { InteractionProbe, PageSummary } from './deep';

export type Tokens = {
  bg: string;
  text: string;
  accent: string;
  palette: string[];
  fonts: { heading: string; body: string; mono: string };
  sizes: { h1: string; h2: string; body: string };
  radius: string;
  containerWidth: string;
  shadow: string;
  darkMode: boolean;
};

export type SectionCapture = {
  tag: string;
  cls: string;
  heading: string;
  text: string;
  bg: string;
  color: string;
  width: number;
  height: number;
  images: number;
  buttons: number;
  inputs: number;
};

export type AiSignals = {
  detected: boolean;
  signals: string[];
  composer: string;
  modelPicker: boolean;
  fileUpload: boolean;
  memory: boolean;
  agents: boolean;
  streaming: boolean;
  codeBlocks: number;
};

export type Capture = {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  lang: string;
  capturedAt: string;
  viewport: { width: number; height: number };
  screenshot: string;
  fullScreenshot: string;
  htmlFile: string;
  htmlBytes: number;
  tokens: Tokens;
  headings: { level: number; text: string }[];
  sections: SectionCapture[];
  nav: { text: string; href: string }[];
  ctas: { text: string; href: string; bg: string; color: string }[];
  images: { src: string; alt: string }[];
  forms: { inputs: number; placeholder: string; submit: string }[];
  tech: string[];
  ai: AiSignals;
  links: { text: string; href: string }[];
  consoleErrors: string[];
  pages: PageSummary[];
  interaction: InteractionProbe;
};

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
].filter(Boolean) as string[];

async function resolveChrome(): Promise<string | undefined> {
  for (const candidate of CHROME_CANDIDATES) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      /* try next candidate */
    }
  }
  return undefined;
}

let browserPromise: Promise<Browser> | null = null;

export async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = (async () => {
      const executablePath = await resolveChrome();
      const args = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'];
      if (process.env.ANUNNA_LOW_MEM === '1') {
        args.push(
          '--disable-extensions',
          '--disable-background-networking',
          '--disable-features=Translate,BackForwardCache',
          '--renderer-process-limit=1',
          '--no-zygote',
          '--disable-software-rasterizer',
          '--js-flags=--max-old-space-size=192',
        );
      }
      return chromium.launch({ executablePath, args });
    })();
  }
  return browserPromise;
}

export async function closeBrowser() {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    await b?.close().catch(() => undefined);
    browserPromise = null;
  }
}

const COOKIE_TEXT =
  /^(accept|accept all|accept cookies|i agree|agree|got it|allow all|acceptă|sunt de acord|de acord)$/i;

type RawCapture = {
  title: string;
  description: string;
  lang: string;
  headings: { level: number; text: string }[];
  sections: SectionCapture[];
  nav: { text: string; href: string }[];
  ctas: { text: string; href: string; bg: string; color: string }[];
  images: { src: string; alt: string }[];
  forms: { inputs: number; placeholder: string; submit: string }[];
  links: { text: string; href: string }[];
  tech: string[];
  ai: AiSignals;
  tokens: Record<string, unknown>;
};

export async function captureSite(target: string, outDir: string): Promise<Capture> {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await getBrowser();
  const lowMem = process.env.ANUNNA_LOW_MEM === '1';
  const context = await browser.newContext({
    viewport: lowMem ? { width: 1280, height: 800 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    userAgent: USER_AGENT,
    locale: 'en-US',
  });
  if (lowMem) {
    // Fonts and media blobs eat the renderer's memory budget without adding much to the spec.
    await context.route('**/*', (route) => {
      const type = route.request().resourceType();
      return type === 'media' || type === 'font' ? route.abort() : route.continue();
    });
  }
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 240));
  });

  await page
    .goto(target, { waitUntil: 'networkidle', timeout: 45_000 })
    .catch(() => page.goto(target, { waitUntil: 'domcontentloaded', timeout: 30_000 }));
  await page.waitForTimeout(1000);

  const cookieButton = page
    .locator('button, [role=button], a')
    .filter({ hasText: COOKIE_TEXT })
    .first();
  if (await cookieButton.count().catch(() => 0)) {
    await cookieButton.click({ timeout: 1500 }).catch(() => undefined);
    await page.waitForTimeout(400);
  }

  await page.screenshot({ path: path.join(outDir, 'shot-viewport.png') }).catch(() => undefined);
  // A full-page shot of a very tall page can allocate hundreds of megabytes and kill a small instance.
  const pageHeight = await page
    .evaluate(() => document.documentElement.scrollHeight)
    .catch(() => 0);
  const heightCap = lowMem ? 4_000 : 12_000;
  if (pageHeight && pageHeight > heightCap) {
    await fs
      .copyFile(path.join(outDir, 'shot-viewport.png'), path.join(outDir, 'shot-full.png'))
      .catch(() => undefined);
  } else {
    await page
      .screenshot({ path: path.join(outDir, 'shot-full.png'), fullPage: true })
      .catch(async () => {
        await fs
          .copyFile(path.join(outDir, 'shot-viewport.png'), path.join(outDir, 'shot-full.png'))
          .catch(() => undefined);
      });
  }

  const html = await page.content();
  await fs.writeFile(path.join(outDir, 'page.html'), html, 'utf8');

  const raw = (await page.evaluate(() => {
    const txt = (v: string | null | undefined) => (v || '').replace(/\s+/g, ' ').trim();
    const cs = (el: Element) => getComputedStyle(el as HTMLElement);
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    };

    const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
      .map((h) => ({ level: Number(h.tagName.slice(1)), text: txt(h.textContent).slice(0, 140) }))
      .filter((h) => h.text)
      .slice(0, 40);

    const seen = new Set<Element>();
    const sections: SectionCapture[] = [];

    for (const el of Array.from(
      document.querySelectorAll(
        'header, footer, main > *, main > * > section, body > *, article, section, [class*="section"], [class*="hero"]',
      ),
    )) {
      if (seen.has(el) || sections.length >= 26) continue;
      seen.add(el);
      const rect = (el as HTMLElement).getBoundingClientRect();
      if (rect.height < 70 || rect.width < 280) continue;
      const style = cs(el);
      const heading = el.querySelector('h1, h2, h3');
      sections.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.getAttribute('class') || '').slice(0, 160),
        heading: txt(heading?.textContent).slice(0, 140),
        text: txt((el as HTMLElement).innerText).slice(0, 800),
        bg: style.backgroundColor,
        color: style.color,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        images: el.querySelectorAll('img, svg, picture').length,
        buttons: el.querySelectorAll(
          'button, a[class*="btn"], a[class*="button"], a[role=button]',
        ).length,
        inputs: el.querySelectorAll('input, textarea, select').length,
      });
    }

    const nav = Array.from(document.querySelectorAll('header a, nav a, [role=navigation] a'))
      .filter(visible)
      .map((a) => ({ text: txt(a.textContent).slice(0, 60), href: (a as HTMLAnchorElement).href }))
      .filter((l) => l.text)
      .slice(0, 20);

    const ctas = Array.from(
      document.querySelectorAll(
        'button, a[class*="btn"], a[class*="button"], a[role=button], input[type=submit]',
      ),
    )
      .filter(visible)
      .map((el) => {
        const style = cs(el);
        return {
          text: txt((el as HTMLElement).innerText || (el as HTMLInputElement).value).slice(0, 60),
          href: (el as HTMLAnchorElement).href || '',
          bg: style.backgroundColor,
          color: style.color,
        };
      })
      .filter((c) => c.text)
      .slice(0, 24);

    const images = Array.from(document.querySelectorAll('img'))
      .filter((img) => img.naturalWidth > 24)
      .map((img) => ({ src: img.currentSrc || img.src, alt: img.alt || '' }))
      .slice(0, 30);

    const forms = Array.from(document.querySelectorAll('form'))
      .slice(0, 6)
      .map((form) => ({
        inputs: form.querySelectorAll('input, textarea, select').length,
        placeholder: txt(form.querySelector('input, textarea')?.getAttribute('placeholder')).slice(
          0,
          60,
        ),
        submit: txt(
          form.querySelector('button, input[type=submit]')?.textContent ||
            (form.querySelector('input[type=submit]') as HTMLInputElement | null)?.value,
        ).slice(0, 40),
      }));

    const links = Array.from(document.querySelectorAll('a[href]'))
      .map((a) => ({ text: txt(a.textContent).slice(0, 60), href: (a as HTMLAnchorElement).href }))
      .filter((l) => l.text && l.href.startsWith(location.origin))
      .slice(0, 60);

    const bgCount = new Map<string, number>();
    const fgCount = new Map<string, number>();
    const fontCount = new Map<string, number>();
    const radiusCount = new Map<string, number>();
    const maxWidthCount = new Map<string, number>();
    const bump = (map: Map<string, number>, key: string) => {
      if (key) map.set(key, (map.get(key) || 0) + 1);
    };

    const all = Array.from(document.querySelectorAll('body *')).slice(0, 3000);
    for (const el of all) {
      const style = cs(el);
      const bg = style.backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') bump(bgCount, bg);
      bump(fgCount, style.color);
      bump(fontCount, style.fontFamily.split(',')[0].replace(/["']/g, '').trim());
      if (style.borderTopLeftRadius !== '0px') bump(radiusCount, style.borderTopLeftRadius);
      if (style.maxWidth.endsWith('px') && parseFloat(style.maxWidth) > 600) {
        bump(maxWidthCount, style.maxWidth);
      }
    }

    const top = (map: Map<string, number>, n: number) =>
      Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([k]) => k);

    const bodyStyle = cs(document.body);
    const h1 = document.querySelector('h1');
    const h2 = document.querySelector('h2');
    const para = document.querySelector('p');
    const mono = document.querySelector('pre, code');
    const shadowEl = all.find((el) => cs(el).boxShadow && cs(el).boxShadow !== 'none');
    const aiText = txt(document.body.innerText).toLowerCase();

    const composerEl =
      document.querySelector('textarea') ||
      document.querySelector('input[placeholder*="message" i]') ||
      document.querySelector('input[placeholder*="ask" i]') ||
      document.querySelector('[contenteditable="true"]');
    const composer = txt(
      composerEl?.getAttribute('placeholder') || composerEl?.getAttribute('aria-label'),
    ).slice(0, 80);

    const messageNodes = document.querySelectorAll(
      '[role=log] > *, [class*="message"], [class*="msg"], [class*="bubble"], [data-testid*="message"], [class*="chat-message"]',
    ).length;
    const modelPicker = Array.from(
      document.querySelectorAll('select, button, [role=combobox]'),
    ).some((el) => /gpt-|claude|gemini|llama|\bmodel\b/i.test(txt(el.textContent).slice(0, 120)));
    const fileUpload = Boolean(
      document.querySelector('input[type=file]') ||
        Array.from(document.querySelectorAll('button, [role=button]')).some((el) =>
          /attach|upload|fi[sș]ier/i.test(
            txt(el.textContent) + (el.getAttribute('aria-label') || ''),
          ),
        ),
    );
    const streaming = Boolean(
      document.querySelector('[class*="streaming"], [aria-busy="true"], [data-streaming="true"]'),
    );
    const codeBlocks = document.querySelectorAll('pre code').length;
    const aiEntryEl = Array.from(document.querySelectorAll('a, button')).find((el) =>
      /^(ask ai|ask a question|chat with|new chat|start chat|open chat|try (it|the chat))\b/i.test(
        txt(el.textContent),
      ),
    );
    const aiEntry = aiEntryEl ? txt(aiEntryEl.textContent).slice(0, 40) : '';
    const memory = /\bmemor(y|ie)\b/.test(aiText);
    const agents = /\bagents?\b|\bmcp\b/.test(aiText);

    const signals: string[] = [];
    if (composerEl) signals.push(`composer${composer ? ` ("${composer}")` : ''}`);
    if (messageNodes) signals.push(`${messageNodes} message-like nodes`);
    if (modelPicker) signals.push('model picker');
    if (fileUpload) signals.push('file upload control');
    if (memory) signals.push('memory wording');
    if (agents) signals.push('agent/MCP wording');
    if (streaming) signals.push('streaming indicator');
    if (codeBlocks) signals.push(`${codeBlocks} code blocks`);
    if (aiEntry) signals.push(`AI entry point ("${aiEntry}")`);

    const w = window as unknown as Record<string, unknown>;
    const scriptSrc = Array.from(document.scripts)
      .map((s) => s.src)
      .join(' ');
    const tech: string[] = [];
    const add = (cond: unknown, name: string) => {
      if (cond) tech.push(name);
    };
    add(scriptSrc.includes('/_next/') || w.__NEXT_DATA__, 'Next.js');
    add(w.__NUXT__, 'Nuxt');
    add(w.__VUE__ || document.querySelector('[data-v-app]'), 'Vue');
    add(w.React || document.querySelector('[data-reactroot]'), 'React');
    add(document.querySelector('[ng-version]'), 'Angular');
    add(w.jQuery, 'jQuery');
    add(document.querySelector('link[href*="fonts.googleapis.com"]'), 'Google Fonts');
    add(w.gtag || scriptSrc.includes('googletagmanager'), 'Google Analytics');
    add(w.dataLayer, 'Google Tag Manager');
    add(w.Stripe || scriptSrc.includes('js.stripe.com'), 'Stripe');
    add(
      scriptSrc.includes('tailwind') || document.querySelector('[class*="md:flex"]'),
      'Tailwind CSS',
    );
    add(document.querySelector('[class*="container"] [class*="row"]'), 'Bootstrap-like grid');
    add(w.Intercom || scriptSrc.includes('intercom'), 'Intercom');
    add(w.$crisp || scriptSrc.includes('crisp'), 'Crisp chat');
    add(w.Tawk_API, 'Tawk.to chat');
    add(w.tidioChatApi, 'Tidio chat');
    add(w.zE || scriptSrc.includes('zendesk'), 'Zendesk');
    add(scriptSrc.includes('cloudflareinsights'), 'Cloudflare Insights');

    const rgb = bodyStyle.backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    const luminance = rgb ? Number(rgb[1]) + Number(rgb[2]) + Number(rgb[3]) : 765;
    const alpha = bodyStyle.backgroundColor.match(/rgba\([^)]*,\s*([\d.]+)\)/);
    const htmlStyle = cs(document.documentElement);
    const htmlRgb = htmlStyle.backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    const bodyTransparent = (alpha && Number(alpha[1]) < 0.1) || !rgb;
    const effectiveBg = bodyTransparent
      ? htmlStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' && htmlRgb
        ? htmlStyle.backgroundColor
        : 'rgb(255, 255, 255)'
      : bodyStyle.backgroundColor;
    const effectiveRgb = effectiveBg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    const effectiveLuminance = effectiveRgb
      ? Number(effectiveRgb[1]) + Number(effectiveRgb[2]) + Number(effectiveRgb[3])
      : luminance;
    const headingEl = document.querySelector('h1, h2');

    return {
      title: document.title,
      description:
        document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
      lang: document.documentElement.lang || '',
      headings,
      sections,
      nav,
      ctas,
      images,
      forms,
      links,
      tech: Array.from(new Set(tech)),
      ai: {
        detected:
          (Boolean(composerEl) &&
            (messageNodes > 0 || /\b(chat|assistant|prompt|ask)\b/.test(aiText))) ||
          Boolean(aiEntry),
        signals,
        composer,
        modelPicker,
        fileUpload,
        memory,
        agents,
        streaming,
        codeBlocks,
      },
      tokens: {
        bg: effectiveBg,
        text: bodyStyle.color,
        fontBody: bodyStyle.fontFamily,
        fontHeading: (h1 || headingEl) ? cs(h1 || headingEl!).fontFamily : bodyStyle.fontFamily,
        fontMono: mono ? cs(mono).fontFamily : 'ui-monospace, SFMono-Regular, monospace',
        sizeH1: h1 ? cs(h1).fontSize : headingEl ? cs(headingEl).fontSize : '48px',
        sizeH2: h2 ? cs(h2).fontSize : '32px',
        sizeBody: para ? cs(para).fontSize : bodyStyle.fontSize,
        bgPalette: top(bgCount, 8),
        fgPalette: top(fgCount, 6),
        fonts: top(fontCount, 4),
        radius: top(radiusCount, 1)[0] || '8px',
        containerWidth: top(maxWidthCount, 1)[0] || '1200px',
        shadow: shadowEl ? cs(shadowEl).boxShadow : 'none',
        darkMode: effectiveLuminance < 300,
      },
    };
  })) as RawCapture;

  const finalUrl = page.url();
  const deep = process.env.ANUNNA_DEEP !== '0';
  const looksLikeChat = /(chat|assistant|ask|message|prompt)/i.test(
    `${raw.title} ${raw.ai.composer} ${raw.links.map((l) => l.text).join(' ').slice(0, 400)}`,
  );

  const interaction: InteractionProbe = deep
    ? await probeInteraction(page, outDir).catch(() => emptyProbe('probe crashed'))
    : emptyProbe('deep crawl disabled');

  const wanted = Number(process.env.ANUNNA_MAX_PAGES || (looksLikeChat ? 2 : 3));
  const budget = lowMem ? Math.min(wanted, 1) : wanted;
  const seeds = pickLinks(raw.links, new URL(finalUrl).origin, budget);
  const pages = deep
    ? await crawlPages(context, new URL(finalUrl).origin, seeds, outDir, budget).catch(() => [])
    : [];

  await context.close();

  const tokens = normalizeTokens(raw.tokens);
  const unique = (list: string[]) => Array.from(new Set(list));

  return {
    url: target,
    finalUrl,
    title: raw.title,
    description: raw.description,
    lang: raw.lang,
    capturedAt: new Date().toISOString(),
    viewport: { width: 1440, height: 900 },
    screenshot: 'shot-viewport.png',
    fullScreenshot: 'shot-full.png',
    htmlFile: 'page.html',
    htmlBytes: Buffer.byteLength(html, 'utf8'),
    tokens,
    headings: raw.headings,
    sections: raw.sections,
    nav: raw.nav,
    ctas: raw.ctas,
    images: raw.images,
    forms: raw.forms,
    tech: unique(raw.tech),
    ai: raw.ai,
    links: raw.links,
    consoleErrors: unique(consoleErrors).slice(0, 10),
    pages,
    interaction,
  };
}

function toHex(input: string): string {
  if (!input) return '';
  const m = input.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
  if (!m) return input.startsWith('#') ? input : '';
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  if (alpha < 0.15) return '';
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

function saturation(color: string): number {
  const h = toHex(color);
  if (h.length !== 7) return 0;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function normalizeTokens(raw: Record<string, unknown>): Tokens {
  const bgPalette = ((raw.bgPalette as string[]) || []).map(toHex).filter(Boolean);
  const fgPalette = ((raw.fgPalette as string[]) || []).map(toHex).filter(Boolean);
  const darkMode = Boolean(raw.darkMode);

  const bg = toHex(String(raw.bg || '')) || bgPalette[0] || (darkMode ? '#0b0d12' : '#ffffff');
  const text = toHex(String(raw.text || '')) || fgPalette[0] || (darkMode ? '#e8ecf4' : '#111827');
  const accent =
    [...bgPalette, ...fgPalette]
      .filter((c) => c !== bg && c !== text)
      .sort((a, b) => saturation(b) - saturation(a))[0] ||
    (darkMode ? '#6ea8fe' : '#2563eb');

  return {
    bg,
    text,
    accent,
    palette: Array.from(new Set([bg, text, accent, ...bgPalette, ...fgPalette])).slice(0, 8),
    fonts: {
      heading: String(raw.fontHeading || raw.fontBody || 'system-ui, sans-serif').slice(0, 80),
      body: String(raw.fontBody || 'system-ui, sans-serif').slice(0, 80),
      mono: String(raw.fontMono || 'ui-monospace, monospace').slice(0, 80),
    },
    sizes: {
      h1: String(raw.sizeH1 || '48px'),
      h2: String(raw.sizeH2 || '32px'),
      body: String(raw.sizeBody || '16px'),
    },
    radius: String(raw.radius || '10px'),
    containerWidth: String(raw.containerWidth || '1200px'),
    shadow: String(raw.shadow || 'none').slice(0, 120),
    darkMode,
  };
}
