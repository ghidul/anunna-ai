import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import type { Settings } from './store';

export type ProviderId = Settings['provider'];
type RealProvider = Exclude<ProviderId, 'none'>;

type ProviderMeta = {
  label: string;
  models: string[];
  envKey: string;
  defaultBaseURL?: string;
  hint: string;
};

export const PROVIDERS: Record<Exclude<ProviderId, 'none'>, ProviderMeta> = {
  openai: {
    label: 'OpenAI',
    models: ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o'],
    envKey: 'OPENAI_API_KEY',
    hint: 'Platform key from platform.openai.com',
  },
  anthropic: {
    label: 'Anthropic',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'],
    envKey: 'ANTHROPIC_API_KEY',
    hint: 'Key from console.anthropic.com',
  },
  openrouter: {
    label: 'OpenRouter',
    models: ['anthropic/claude-sonnet-4.5', 'openai/gpt-4.1', 'google/gemini-2.5-pro'],
    envKey: 'OPENROUTER_API_KEY',
    defaultBaseURL: 'https://openrouter.ai/api/v1',
    hint: 'One key for many models',
  },
  groq: {
    label: 'Groq',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b'],
    envKey: 'GROQ_API_KEY',
    defaultBaseURL: 'https://api.groq.com/openai/v1',
    hint: 'Fast inference, OpenAI-compatible',
  },
  deepseek: {
    label: 'DeepSeek',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    envKey: 'DEEPSEEK_API_KEY',
    defaultBaseURL: 'https://api.deepseek.com/v1',
    hint: 'Low-cost reasoning models',
  },
  mistral: {
    label: 'Mistral',
    models: ['mistral-large-latest', 'mistral-small-latest'],
    envKey: 'MISTRAL_API_KEY',
    defaultBaseURL: 'https://api.mistral.ai/v1',
    hint: 'EU-hosted models',
  },
  together: {
    label: 'Together AI',
    models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'],
    envKey: 'TOGETHER_API_KEY',
    defaultBaseURL: 'https://api.together.xyz/v1',
    hint: 'Open-weight model hosting',
  },
  google: {
    label: 'Google Gemini (free tier)',
    models: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-pro'],
    envKey: 'GEMINI_API_KEY',
    defaultBaseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    hint: 'Free key from aistudio.google.com — generous free tier',
  },
  github: {
    label: 'GitHub Models (free)',
    models: ['openai/gpt-4o-mini', 'openai/gpt-4o', 'meta/Llama-3.3-70B-Instruct', 'deepseek/DeepSeek-V3-0324'],
    envKey: 'GITHUB_TOKEN',
    defaultBaseURL: 'https://models.github.ai/inference',
    hint: 'Free with a GitHub account — uses your GITHUB_TOKEN, no new key',
  },
  kilo: {
    label: 'Kilo AI Gateway (keyless)',
    models: ['kilo-auto/free', 'z-ai/glm-5.3:free', 'openrouter/free'],
    envKey: 'KILO_API_KEY',
    defaultBaseURL: 'https://ai-gateway.kilo.ai/api/v1',
    hint: 'No signup and no key — free models with tool support',
  },
  ollama: {
    label: 'Ollama (local)',
    models: ['llama3.2', 'qwen2.5', 'mistral'],
    envKey: 'OLLAMA_API_KEY',
    defaultBaseURL: 'http://localhost:11434/v1',
    hint: 'No key needed for localhost',
  },
};

export type ResolvedModel = { model: LanguageModel; label: string };

const KEYLESS: RealProvider[] = ['ollama', 'kilo'];

const ENV_ORDER: RealProvider[] = [
  'google',
  'openai',
  'anthropic',
  'groq',
  'openrouter',
  'github',
  'deepseek',
  'mistral',
  'together',
];

function defaultProvider(): RealProvider {
  return ENV_ORDER.find((p) => process.env[PROVIDERS[p].envKey]) ?? 'kilo';
}

export function resolveModel(settings: Settings): ResolvedModel | null {
  const configured = settings.provider;
  const provider: RealProvider =
    !configured || configured === 'none' ? defaultProvider() : configured;
  const meta = PROVIDERS[provider];
  if (!meta) return null;

  const apiKey =
    (provider === configured ? settings.apiKey : '') ||
    process.env[meta.envKey] ||
    (provider === 'ollama' ? 'ollama' : KEYLESS.includes(provider) ? 'anonymous' : '');
  if (!apiKey) return null;

  const own = provider === configured;
  const baseURL = (own ? settings.baseURL : '') || meta.defaultBaseURL;
  const modelId = (own ? settings.model : '') || meta.models[0];

  try {
    if (provider === 'openai') {
      return { model: createOpenAI({ apiKey, baseURL }).chat(modelId), label: `openai/${modelId}` };
    }
    if (provider === 'anthropic') {
      return {
        model: createAnthropic({ apiKey, baseURL }).languageModel(modelId),
        label: `anthropic/${modelId}`,
      };
    }
    return {
      model: createOpenAICompatible({ name: provider, apiKey, baseURL: baseURL ?? '' }).chatModel(
        modelId,
      ),
      label: `${provider}/${modelId}`,
    };
  } catch {
    return null;
  }
}

export function publicSettings(settings: Settings) {
  return {
    provider: settings.provider,
    model: settings.model,
    baseURL: settings.baseURL,
    hasKey: Boolean(settings.apiKey),
    keyPreview: settings.apiKey
      ? `${settings.apiKey.slice(0, 4)}…${settings.apiKey.slice(-4)}`
      : '',
    updatedAt: settings.updatedAt,
  };
}
