import { generateText } from 'ai';
import type { LanguageModel } from 'ai';
import type { SiteSpec } from './spec';

type Patch = {
  brandName?: string;
  tagline?: string;
  sections?: { id: string; heading?: string; subheading?: string; items?: { title: string; text: string }[] }[];
};

/**
 * Optional pass: the model rewrites copy and names sections. It never invents
 * features — only cleans up text that already exists in the captured spec.
 */
export async function polishSpec(spec: SiteSpec, model: LanguageModel): Promise<SiteSpec> {
  const prompt = `You are cleaning up a structural spec extracted from a public web page.
Return ONLY JSON matching: {"brandName":string,"tagline":string,"sections":[{"id":string,"heading":string,"subheading":string,"items":[{"title":string,"text":string}]}]}

Rules:
- Keep the same section ids that appear in the input.
- Rewrite headings/subheadings to be crisp and grammatical, in the page's language.
- Never invent product claims, prices or features that are not in the input text.
- Keep at most 4 items per section.

Input spec:
${JSON.stringify({
  brand: spec.brand,
  sections: spec.sections.map((s) => ({
    id: s.id,
    kind: s.kind,
    heading: s.heading,
    subheading: s.subheading,
    body: s.body.slice(0, 400),
    items: s.items,
  })),
})}`;

  const { text } = await generateText({
    model,
    instructions: 'You return only valid JSON. No prose, no markdown fences.',
    prompt,
  });

  const jsonStart = text.indexOf('{');
  const jsonEnd = text.lastIndexOf('}');
  if (jsonStart === -1 || jsonEnd <= jsonStart) return spec;

  let patch: Patch;
  try {
    patch = JSON.parse(text.slice(jsonStart, jsonEnd + 1)) as Patch;
  } catch {
    return spec;
  }

  const next: SiteSpec = structuredClone(spec);
  if (typeof patch.brandName === 'string' && patch.brandName.trim()) {
    next.brand.name = patch.brandName.trim().slice(0, 60);
  }
  const hero = next.sections.find((s) => s.kind === 'hero');
  if (hero && typeof patch.tagline === 'string' && patch.tagline.trim()) {
    hero.subheading = patch.tagline.trim().slice(0, 200);
  }
  for (const section of next.sections) {
    const update = patch.sections?.find((s) => s.id === section.id);
    if (!update) continue;
    if (update.heading?.trim()) section.heading = update.heading.trim().slice(0, 140);
    if (update.subheading?.trim()) section.subheading = update.subheading.trim().slice(0, 220);
    if (Array.isArray(update.items) && update.items.length) {
      section.items = update.items
        .filter((i) => i && typeof i.title === 'string' && typeof i.text === 'string')
        .slice(0, 4)
        .map((i) => ({ title: i.title.slice(0, 80), text: i.text.slice(0, 220) }));
    }
  }
  next.notes.push('Copy polished by the configured language model.');
  return next;
}
