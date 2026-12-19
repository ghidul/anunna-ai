import type { Capture } from './capture';

export type SectionKind =
  | 'nav'
  | 'hero'
  | 'features'
  | 'pricing'
  | 'testimonials'
  | 'faq'
  | 'cta'
  | 'content'
  | 'footer';

export type ReplicaAction = { label: string; href: string };

export type ReplicaItem = { title: string; text: string };

export type ReplicaSection = {
  id: string;
  kind: SectionKind;
  heading: string;
  subheading: string;
  body: string;
  items: ReplicaItem[];
  actions: ReplicaAction[];
  columns: number;
};

export type PageNote = { url: string; title: string; headings: string[] };

export type AiPlan = {
  detected: boolean;
  signals: string[];
  observed: {
    probed: boolean;
    replied: boolean;
    streaming: boolean;
    confidence: 'high' | 'low';
    latencyMs: number;
    excerpt: string;
  };
  composer: string;
  capabilities: {
    chat: boolean;
    streaming: boolean;
    modelPicker: boolean;
    fileUpload: boolean;
    memory: boolean;
    agents: boolean;
    codeRendering: boolean;
  };
  modules: string[];
};

export type SiteSpec = {
  version: 1;
  sourceUrl: string;
  finalUrl: string;
  slug: string;
  capturedAt: string;
  brand: {
    name: string;
    title: string;
    description: string;
    logo: string;
    lang: string;
  };
  theme: Capture['tokens'];
  nav: ReplicaAction[];
  sections: ReplicaSection[];
  ai: AiPlan;
  tech: string[];
  notes: string[];
  pages: PageNote[];
};

const KIND_RULES: { kind: SectionKind; re: RegExp }[] = [
  { kind: 'pricing', re: /\b(pricing|price|plans?|pre[tț]|abonament)\b/i },
  { kind: 'faq', re: /\b(faq|frequently asked|questions|întrebări)\b/i },
  { kind: 'testimonials', re: /\b(testimonial|reviews?|loved by|customers say|recenzii|păreri)\b/i },
  { kind: 'cta', re: /\b(get started|start free|try (it )?free|sign ?up|book a demo|contact|începe|încearcă)\b/i },
  { kind: 'features', re: /\b(features?|how it works|benefits|why|capabilities|func[tț]ionalită[tț]i)\b/i },
];

function slugify(input: string) {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'replica'
  );
}

function brandName(title: string, host: string) {
  const cleaned = title.split(/\s[|–—-]\s/)[0].trim();
  if (cleaned && cleaned.length <= 40) return cleaned;
  return host.replace(/^www\./, '').split('.')[0];
}

function splitItems(text: string, max = 6): ReplicaItem[] {
  const chunks = text
    .split(/\n{2,}|(?<=[.!?])\s{2,}|\s{2,}•\s*|(?=\b[A-Z][a-z]+ [a-z]+\b:)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 18 && s.length < 220);

  return chunks.slice(0, max).map((chunk) => {
    const [head, ...rest] = chunk.split(/:\s+|\s[—–-]\s/);
    if (rest.length && head.length < 60) {
      return { title: head.trim(), text: rest.join(' ').trim().slice(0, 200) };
    }
    const words = chunk.split(' ');
    return {
      title: words.slice(0, 4).join(' ').replace(/[.,;:]$/, ''),
      text: chunk.slice(0, 200),
    };
  });
}

function classify(section: Capture['sections'][number], index: number): SectionKind {
  const haystack = `${section.cls} ${section.heading} ${section.text.slice(0, 300)}`;
  if (index === 0 && section.tag === 'header') return 'nav';
  if (section.tag === 'footer' || /\bfooter\b/i.test(section.cls)) return 'footer';
  for (const rule of KIND_RULES) if (rule.re.test(haystack)) return rule.kind;
  return 'content';
}

function dedupeSections(sections: Capture['sections']) {
  const out: Capture['sections'] = [];
  const seen = new Set<string>();
  for (const s of sections) {
    const key = `${s.heading}|${s.text.slice(0, 80)}`;
    if (seen.has(key)) continue;
    // drop nested duplicates: keep the taller section when one contains the other
    if (out.some((o) => o.text.includes(s.text.slice(0, 60)) && o.height >= s.height)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

export function buildSpec(capture: Capture): SiteSpec {
  const host = new URL(capture.finalUrl).hostname;
  const name = brandName(capture.title, host);
  const sectionsRaw = dedupeSections(capture.sections).slice(0, 14);

  const sections: ReplicaSection[] = [];
  let heroAdded = false;

  for (const [index, section] of sectionsRaw.entries()) {
    const kind = classify(section, index);
    if (kind === 'nav') continue;

    const heading = section.heading || (kind === 'footer' ? 'Footer' : '');
    const body = section.text.replace(/\s+/g, ' ').slice(0, 600);
    const isHero =
      !heroAdded &&
      (section.heading === capture.headings.find((h) => h.level === 1)?.text ||
        /\bhero\b/i.test(section.cls) ||
        index <= 1);

    const actions: ReplicaAction[] = capture.ctas
      .slice(0, 4)
      .map((c) => ({ label: c.text, href: c.href || '#' }));

    sections.push({
      id: `${kind}-${index}`,
      kind: isHero ? 'hero' : kind,
      heading: isHero ? heading || name : heading,
      subheading: isHero
        ? capture.description || body.slice(0, 160)
        : heading
          ? ''
          : body.slice(0, 90),
      body,
      items: ['features', 'pricing', 'faq', 'testimonials'].includes(kind)
        ? splitItems(section.text)
        : [],
      actions: isHero || kind === 'cta' ? actions.slice(0, 2) : [],
      columns: Math.min(3, Math.max(1, Math.round(section.width / 380))),
    });
    if (isHero) heroAdded = true;
  }

  if (!sections.some((s) => s.kind === 'hero')) {
    sections.unshift({
      id: 'hero-0',
      kind: 'hero',
      heading: capture.headings.find((h) => h.level === 1)?.text || name,
      subheading: capture.description || capture.title,
      body: '',
      items: [],
      actions: capture.ctas.slice(0, 2).map((c) => ({ label: c.text, href: c.href || '#' })),
      columns: 1,
    });
  }

  const logo =
    capture.images.find((img) => /logo/i.test(img.src + img.alt))?.src ??
    capture.images[0]?.src ??
    '';

  const probe = capture.interaction;
  const ai: AiPlan = {
    detected: capture.ai.detected || probe.replyAppeared,
    signals: probe.attempted
      ? [
          ...capture.ai.signals,
          probe.replyAppeared
            ? `live probe: answer in ${(probe.latencyMs / 1000).toFixed(1)}s${probe.streaming ? ', streamed' : ''}`
            : 'live probe: no answer returned',
        ]
      : capture.ai.signals,
    observed: {
      probed: probe.attempted,
      replied: probe.replyAppeared,
      streaming: probe.streaming,
      confidence: probe.confidence,
      latencyMs: probe.latencyMs,
      excerpt: probe.replyExcerpt,
    },
    composer: capture.ai.composer,
    capabilities: {
      chat: capture.ai.detected,
      streaming: probe.streaming || capture.ai.streaming || capture.ai.detected,
      modelPicker: capture.ai.modelPicker,
      fileUpload: capture.ai.fileUpload,
      memory: capture.ai.memory,
      agents: capture.ai.agents,
      codeRendering: capture.ai.codeBlocks > 0,
    },
    modules: [],
  };

  ai.modules = [
    ai.capabilities.chat ? 'chat-replicator' : null,
    ai.capabilities.fileUpload ? 'file-engine' : null,
    ai.capabilities.memory ? 'memory-engine' : null,
    ai.capabilities.agents ? 'agent-builder' : null,
    ai.capabilities.modelPicker ? 'llm-connector' : null,
  ].filter(Boolean) as string[];

  const notes: string[] = [
    'Generated from observable behaviour only: DOM structure, computed styles, copy and interaction affordances.',
    'No proprietary code, model weights or private endpoints were accessed.',
    'Assets referenced by absolute URL stay on the original host; replace them before publishing.',
  ];
  if (capture.consoleErrors.length) {
    notes.push(`${capture.consoleErrors.length} console error(s) observed on the source page.`);
  }
  if (probe.attempted) {
    notes.push(
      probe.replyAppeared && probe.confidence === 'high'
        ? `A single probe message was sent through the site's own composer; the answer took ${(probe.latencyMs / 1000).toFixed(1)}s${probe.streaming ? ' and streamed in' : ''}, and its shape is kept as a rendering reference.`
        : probe.replyAppeared
          ? 'A probe message was sent, but what changed afterwards looks like page chrome rather than a model answer, so no reply shape was recorded.'
          : 'A probe message was sent through the site composer, but no answer was rendered in the observation window.',
    );
  }
  if (capture.pages.length) {
    notes.push(
      `${capture.pages.length} additional page(s) were crawled for navigation and structure: ${capture.pages
        .map((p) => new URL(p.url).pathname)
        .join(', ')}.`,
    );
  }

  return {
    version: 1,
    sourceUrl: capture.url,
    finalUrl: capture.finalUrl,
    slug: slugify(name),
    capturedAt: capture.capturedAt,
    brand: {
      name,
      title: capture.title,
      description: capture.description,
      logo,
      lang: capture.lang || 'en',
    },
    theme: capture.tokens,
    nav: capture.nav.slice(0, 7).map((l) => ({ label: l.text, href: l.href })),
    sections,
    ai,
    tech: capture.tech,
    notes,
    pages: capture.pages.map((p) => ({ url: p.url, title: p.title, headings: p.headings })),
  };
}
