import type { ReplicaSection, SiteSpec } from './spec';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type PageLink = { url: string; file?: string };

function actionLinks(section: ReplicaSection, resolve: (href: string) => string) {
  if (!section.actions.length) return '';
  return `<div class="actions">${section.actions
    .map(
      (a, i) =>
        `<a class="btn ${i === 0 ? 'btn-primary' : 'btn-ghost'}" href="${esc(resolve(a.href || '#'))}">${esc(a.label)}</a>`,
    )
    .join('')}</div>`;
}

function itemsGrid(section: ReplicaSection) {
  if (!section.items.length) return '';
  const cols = Math.min(3, Math.max(1, section.columns || 2));
  return `<div class="grid cols-${cols}">${section.items
    .map(
      (item) => `<article class="card">
        <h3>${esc(item.title)}</h3>
        <p>${esc(item.text)}</p>
      </article>`,
    )
    .join('')}</div>`;
}

function renderSection(section: ReplicaSection, resolve: (href: string) => string) {
  if (section.kind === 'hero') {
    return `<section class="hero" id="${esc(section.id)}">
      <div class="container">
        <h1>${esc(section.heading)}</h1>
        <p class="lead">${esc(section.subheading)}</p>
        ${actionLinks(section, resolve)}
      </div>
    </section>`;
  }
  if (section.kind === 'footer') {
    return `<footer class="site-footer" id="${esc(section.id)}">
      <div class="container"><p>${esc(section.body.slice(0, 220))}</p></div>
    </footer>`;
  }
  const heading = section.heading ? `<h2>${esc(section.heading)}</h2>` : '';
  return `<section class="block" id="${esc(section.id)}">
    <div class="container">
      ${heading}
      ${section.subheading ? `<p class="sub">${esc(section.subheading)}</p>` : ''}
      ${itemsGrid(section)}
      ${!section.items.length && section.body ? `<p class="body">${esc(section.body)}</p>` : ''}
      ${actionLinks(section, resolve)}
    </div>
  </section>`;
}

function chatWidget(spec: SiteSpec) {
  if (!spec.ai.detected) return '';
  return `
  <button class="chat-toggle" id="chat-toggle" aria-label="Open assistant">✦</button>
  <aside class="chat-panel" id="chat-panel" aria-hidden="true">
    <header>
      <strong>${esc(spec.brand.name)} assistant</strong>
      <span class="pill">demo</span>
      <button id="chat-close" aria-label="Close">×</button>
    </header>
    <div class="chat-log" id="chat-log" role="log" aria-live="polite">
      <div class="msg bot">Hi! I'm a replica of the assistant on ${esc(spec.brand.name)}. Ask me anything about this page.</div>
    </div>
    <form id="chat-form">
      <textarea id="chat-input" rows="1" placeholder="${esc(spec.ai.composer || 'Send a message…')}"></textarea>
      <button type="submit" class="btn btn-primary">Send</button>
    </form>
    <p class="chat-note">Local demo responses — connect an LLM in Anunna AI for real answers.</p>
  </aside>`;
}

export function renderReplicaHtml(spec: SiteSpec, pages: PageLink[] = []): string {
  const crawled = new Map<string, string>();
  for (const page of pages) if (page.file) crawled.set(page.url.replace(/\/$/, ''), page.file);
  // A link to a page we crawled stays inside the replica; anything else keeps its original target.
  const resolve = (href: string) => {
    if (!href || href.startsWith('#') || href.startsWith('mailto:')) return href || '#';
    try {
      return crawled.get(new URL(href, spec.sourceUrl).href.replace(/\/$/, '')) ?? href;
    } catch {
      return href;
    }
  };
  const t = spec.theme;
  const body = spec.sections
    .filter((s) => s.kind !== 'footer')
    .map((section) => renderSection(section, resolve))
    .join('\n');
  const footer = spec.sections
    .filter((s) => s.kind === 'footer')
    .map((section) => renderSection(section, resolve))
    .join('\n');

  return `<!doctype html>
<html lang="${esc(spec.brand.lang || 'en')}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="generator" content="Anunna AI reverse engineering engine" />
<title>${esc(spec.brand.title || spec.brand.name)} — replica</title>
<meta name="description" content="${esc(spec.brand.description)}" />
<style>
  :root {
    --bg: ${t.bg};
    --text: ${t.text};
    --accent: ${t.accent};
    --radius: ${t.radius};
    --container: ${t.containerWidth};
    --font-heading: ${t.fonts.heading};
    --font-body: ${t.fonts.body};
    --font-mono: ${t.fonts.mono};
    --h1: ${t.sizes.h1};
    --h2: ${t.sizes.h2};
    --muted: color-mix(in srgb, var(--text) 62%, transparent);
    --line: color-mix(in srgb, var(--text) 14%, transparent);
    --surface: color-mix(in srgb, var(--text) 5%, var(--bg));
    --shadow: ${t.shadow === 'none' ? '0 10px 40px rgba(0,0,0,.18)' : t.shadow};
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    background: var(--bg); color: var(--text);
    font-family: var(--font-body); font-size: ${t.sizes.body}; line-height: 1.6;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3 { font-family: var(--font-heading); line-height: 1.12; letter-spacing: -0.02em; margin: 0 0 .5em; }
  h1 { font-size: clamp(2rem, 5vw, ${t.sizes.h1}); }
  h2 { font-size: clamp(1.5rem, 3vw, ${t.sizes.h2}); }
  h3 { font-size: 1.05rem; margin-bottom: .35em; }
  p { margin: 0 0 1em; }
  a { color: inherit; }
  .container { width: min(100% - 2.5rem, var(--container)); margin-inline: auto; }
  .banner {
    background: var(--accent); color: #0b0d12; font: 500 12px/1.4 var(--font-mono);
    text-align: center; padding: .45rem .75rem;
  }
  .site-header { border-bottom: 1px solid var(--line); backdrop-filter: blur(8px); position: sticky; top: 0; background: color-mix(in srgb, var(--bg) 88%, transparent); z-index: 20; }
  .site-header .container { display: flex; align-items: center; gap: 1.5rem; height: 64px; }
  .brand { display: flex; align-items: center; gap: .6rem; font-weight: 650; text-decoration: none; }
  .brand img { width: 28px; height: 28px; object-fit: contain; border-radius: 6px; }
  .site-nav { display: flex; gap: 1.1rem; margin-left: auto; flex-wrap: wrap; }
  .site-nav a { text-decoration: none; color: var(--muted); font-size: .92rem; }
  .site-nav a:hover { color: var(--text); }
  .hero { padding: clamp(3rem, 8vw, 6.5rem) 0; background: radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 70%); }
  .hero .lead { font-size: clamp(1rem, 1.6vw, 1.2rem); color: var(--muted); max-width: 62ch; }
  .actions { display: flex; gap: .75rem; flex-wrap: wrap; margin-top: 1.4rem; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; padding: .7rem 1.15rem; border-radius: var(--radius); border: 1px solid var(--line); text-decoration: none; font-weight: 600; font-size: .92rem; cursor: pointer; background: transparent; color: var(--text); }
  .btn-primary { background: var(--accent); border-color: var(--accent); color: #0b0d12; }
  .btn-ghost:hover, .btn-primary:hover { filter: brightness(1.06); }
  .block { padding: clamp(2.5rem, 6vw, 4.5rem) 0; border-top: 1px solid var(--line); }
  .block .sub, .block .body { color: var(--muted); max-width: 68ch; }
  .grid { display: grid; gap: 1rem; margin-top: 1.75rem; }
  .cols-1 { grid-template-columns: 1fr; }
  .cols-2 { grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
  .cols-3 { grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 1.15rem 1.2rem; box-shadow: var(--shadow); }
  .card p { margin: 0; color: var(--muted); font-size: .93rem; }
  .site-footer { border-top: 1px solid var(--line); padding: 2rem 0; color: var(--muted); font-size: .88rem; }
  .chat-toggle { position: fixed; right: 1.25rem; bottom: 1.25rem; width: 52px; height: 52px; border-radius: 50%; border: none; background: var(--accent); color: #0b0d12; font-size: 1.3rem; cursor: pointer; box-shadow: var(--shadow); z-index: 40; }
  .chat-panel { position: fixed; right: 1.25rem; bottom: 5.2rem; width: min(380px, calc(100vw - 2.5rem)); max-height: min(520px, calc(100vh - 8rem)); display: none; flex-direction: column; background: var(--bg); border: 1px solid var(--line); border-radius: calc(var(--radius) * 1.4); box-shadow: var(--shadow); z-index: 41; overflow: hidden; }
  .chat-panel.open { display: flex; }
  .chat-panel header { display: flex; align-items: center; gap: .5rem; padding: .8rem 1rem; border-bottom: 1px solid var(--line); }
  .chat-panel header button { margin-left: auto; background: none; border: none; color: var(--muted); font-size: 1.2rem; cursor: pointer; }
  .pill { font: 600 10px/1 var(--font-mono); text-transform: uppercase; letter-spacing: .06em; padding: .25rem .45rem; border-radius: 999px; background: color-mix(in srgb, var(--accent) 22%, transparent); color: var(--accent); }
  .chat-log { padding: 1rem; display: flex; flex-direction: column; gap: .6rem; overflow-y: auto; flex: 1; }
  .msg { padding: .6rem .8rem; border-radius: var(--radius); font-size: .9rem; max-width: 90%; white-space: pre-wrap; }
  .msg.bot { background: var(--surface); border: 1px solid var(--line); }
  .msg.user { background: var(--accent); color: #0b0d12; align-self: flex-end; }
  .chat-panel form { display: flex; gap: .5rem; padding: .75rem; border-top: 1px solid var(--line); }
  .chat-panel textarea { flex: 1; resize: none; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); color: var(--text); padding: .6rem .7rem; font: inherit; font-size: .9rem; }
  .chat-note { margin: 0; padding: 0 .85rem .8rem; font-size: .72rem; color: var(--muted); }
  @media (max-width: 720px) {
    .site-nav { display: none; }
    .site-header .container { height: 56px; }
  }
</style>
</head>
<body>
  <div class="banner">Replica generated by Anunna AI from ${esc(spec.finalUrl)} — original implementation, observable behaviour only</div>
  <header class="site-header">
    <div class="container">
      <a class="brand" href="#">
        ${spec.brand.logo ? `<img src="${esc(spec.brand.logo)}" alt="${esc(spec.brand.name)} logo" />` : '◆'}
        <span>${esc(spec.brand.name)}</span>
      </a>
      <nav class="site-nav">
        ${spec.nav.map((l) => `<a href="${esc(resolve(l.href))}">${esc(l.label)}</a>`).join('')}
      </nav>
    </div>
  </header>
  <main>
${body}
  </main>
${footer || `<footer class="site-footer"><div class="container">© ${new Date().getFullYear()} ${esc(spec.brand.name)}</div></footer>`}
${chatWidget(spec)}
<script>
  (function () {
    var panel = document.getElementById('chat-panel');
    var toggle = document.getElementById('chat-toggle');
    var close = document.getElementById('chat-close');
    var form = document.getElementById('chat-form');
    var input = document.getElementById('chat-input');
    var log = document.getElementById('chat-log');
    if (!panel) return;
    function open(v) {
      panel.classList.toggle('open', v);
      panel.setAttribute('aria-hidden', v ? 'false' : 'true');
    }
    toggle.addEventListener('click', function () { open(!panel.classList.contains('open')); });
    close.addEventListener('click', function () { open(false); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      var user = document.createElement('div');
      user.className = 'msg user';
      user.textContent = text;
      log.appendChild(user);
      input.value = '';
      var bot = document.createElement('div');
      bot.className = 'msg bot';
      log.appendChild(bot);
      var reply = 'This is a local demo replica. The original page exposed a chat surface' +
        ${JSON.stringify(spec.ai.signals.length ? ` (${spec.ai.signals.join(', ')})` : '')} +
        ', so Anunna AI generated a matching UI. Connect a model in the workspace to answer "' + text.slice(0, 60) + '" for real.';
      var i = 0;
      var timer = setInterval(function () {
        bot.textContent = reply.slice(0, i += 2);
        log.scrollTop = log.scrollHeight;
        if (i >= reply.length) clearInterval(timer);
      }, 12);
      log.scrollTop = log.scrollHeight;
    });
  })();
</script>
</body>
</html>`;
}
