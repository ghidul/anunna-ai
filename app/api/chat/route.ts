import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  tool,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { z } from 'zod';
import { getSettings } from '@/lib/store';
import { pickModel, resolveModelChain } from '@/lib/providers';
import { memoryBlock, searchMemory, addFact, ingestExchange } from '@/lib/memory';
import { getFile, summarizeFiles } from '@/lib/files';
import { startReplication } from '@/lib/engine/run';
import { assertPublicTarget, checkRobots } from '@/lib/engine/policy';
import { clientKey, rateLimit, tooMany } from '@/lib/ratelimit';

export const maxDuration = 120;

type Body = {
  messages: UIMessage[];
  fileIds?: string[];
  useMemory?: boolean;
};

const BASE_INSTRUCTIONS = `You are Anunna AI, the assistant inside a reverse-engineering workspace.
You help people understand an existing AI product from its observable behaviour and then rebuild that behaviour with their own stack (Next.js, Vercel AI SDK, their own models).

Rules you must follow:
- You replicate observable behaviour (layout, flows, interaction patterns, copy structure). You never claim to copy proprietary code, weights, private endpoints, or to bypass authentication or paywalls.
- Only crawl public pages, respect robots.txt, and cite the URL you looked at.
- When a request needs a website crawl or a long build, use the tools instead of guessing.
- Prefer concrete, verifiable statements. Say "not observable from the public page" when something cannot be determined.
- Answer in the language the user writes in.`;

async function buildInstructions(query: string, fileIds: string[], useMemory: boolean) {
  const parts = [BASE_INSTRUCTIONS];

  if (useMemory) {
    const facts = await searchMemory(query, 6);
    const block = memoryBlock(facts);
    if (block) parts.push(block);
  }

  if (fileIds.length) {
    const files = (await Promise.all(fileIds.map((id) => getFile(id)))).filter(
      (f): f is NonNullable<typeof f> => Boolean(f),
    );
    if (files.length) parts.push(`Attached documents:\n\n${summarizeFiles(files)}`);
  }

  return parts.join('\n\n');
}

function demoStream(modelConfigured: boolean) {
  const text = modelConfigured
    ? `I could not reach the configured model. Check the provider key, model name and base URL in **Settings**, then send the message again.`
    : `**No model is connected yet, so this chat runs local tooling only.**

Open **Settings → Model provider** and add an API key (OpenAI, Anthropic, OpenRouter) or point me at a local Ollama instance. After that this chat streams real answers.

Everything else works without a key:
- **Replicate** tab: crawls a public URL with Playwright, extracts design tokens and section structure, detects the AI surface (composer, model picker, uploads, memory wording), generates a standalone replica, then tests it in a real browser.
- **Memory**: facts are extracted from your messages and injected into later turns.
- **Files**: drop a PDF or DOCX in the composer and I read it once a model is connected.

Try the Replicate tab, or \`npm run replicate -- https://example.com\` from a shell.`;

  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: async ({ writer }) => {
        const id = `demo-${Date.now()}`;
        writer.write({ type: 'text-start', id });
        for (const chunk of text.match(/[\s\S]{1,24}/g) ?? []) {
          writer.write({ type: 'text-delta', id, delta: chunk });
          await new Promise((r) => setTimeout(r, 12));
        }
        writer.write({ type: 'text-end', id });
      },
    }),
  });
}

function describeModelError(error: unknown, label: string): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/401|unauthori[sz]ed|invalid.*(api )?key|incorrect api key/i.test(message)) {
    return `**${label} rejected the key.** Open Settings, check the key and the model id, then send the message again.`;
  }
  if (/429|rate.?limit|quota/i.test(message)) {
    return `**${label} is rate limited right now.** Wait a moment or switch model in Settings.`;
  }
  if (/bad request|400/i.test(message)) {
    return `**${label} rejected the request (400).** In practice that is a wrong key or a model id this provider does not serve — check both in Settings.`;
  }
  if (/404|does not exist|not found/i.test(message)) {
    return `**That model id is not available on ${label}.** Pick another model in Settings.`;
  }
  return `**${label} failed:** ${message}`;
}

export async function POST(req: Request) {
  const limit = rateLimit(clientKey(req, 'chat'), 30, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter);

  const body = (await req.json()) as Body;
  const messages = body.messages ?? [];
  const fileIds = body.fileIds ?? [];
  const useMemory = body.useMemory !== false;

  const settings = await getSettings();
  const resolved = await pickModel(resolveModelChain(settings));

  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const query =
    lastUser?.parts
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join(' ') ?? '';

  if (useMemory && query) await ingestExchange(query).catch(() => undefined);

  if (!resolved) return demoStream(settings.provider !== 'none');

  const instructions = await buildInstructions(query, fileIds, useMemory);

  const tools = {
    fetch_page: tool({
      description:
        'Fetch a public web page and return its readable text. Use it to inspect documentation or a product page before answering.',
      inputSchema: z.object({ url: z.string().describe('Absolute http(s) URL') }),
      execute: async ({ url }) => {
        try {
          const target = await assertPublicTarget(url);
          const policy = await checkRobots(target.href);
          if (!policy.allowed) return { error: `robots.txt blocks this page: ${policy.reason}` };
          const res = await fetch(target.href, {
            headers: { 'user-agent': 'AnunnaBot/0.1' },
            signal: AbortSignal.timeout(15_000),
          });
          const html = await res.text();
          const { load } = await import('cheerio');
          const $ = load(html);
          $('script, style, noscript, svg').remove();
          return {
            url: target.href,
            status: res.status,
            title: $('title').first().text().trim(),
            text: $('body').text().replace(/\s+/g, ' ').trim().slice(0, 8000),
          };
        } catch (err) {
          return { error: (err as Error).message };
        }
      },
    }),

    remember_fact: tool({
      description:
        'Store a durable fact about the user or their project in long-term memory. Use it when the user says "remember", shares a preference, or states a constraint.',
      inputSchema: z.object({
        fact: z.string().describe('One self-contained sentence'),
        tags: z.array(z.string()).optional(),
      }),
      execute: async ({ fact, tags }) => {
        const saved = await addFact(fact, { tags, source: 'assistant' });
        return { saved: Boolean(saved), fact: saved?.text };
      },
    }),

    replicate_website: tool({
      description:
        'Run the replication pipeline on a public URL: crawl, extract design tokens and structure, detect the AI surface, generate a standalone replica and test it. Returns a run id you can poll.',
      inputSchema: z.object({ url: z.string().describe('Public http(s) URL to replicate') }),
      execute: async ({ url }) => {
        try {
          const run = await startReplication(url, { model: resolved.model });
          return {
            runId: run.id,
            status: 'running',
            inspect: `/api/replicate/${run.id}`,
            preview: `/api/replicate/${run.id}/preview`,
            note: 'The pipeline runs in the background. Poll the inspect URL or open the Replicate tab.',
          };
        } catch (err) {
          return { error: (err as Error).message };
        }
      },
    }),
  };

  const result = streamText({
    model: resolved.model,
    instructions,
    messages: await convertToModelMessages(messages),
    tools,
    toolApproval: { replicate_website: 'user-approval' },
    stopWhen: stepCountIs(6),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (error) => describeModelError(error, resolved.label),
    }),
  });
}
