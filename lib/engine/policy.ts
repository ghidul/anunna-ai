import dns from 'node:dns/promises';
import net from 'node:net';

export const USER_AGENT = 'AnunnaBot/0.1 (+reverse-engineering; respects robots.txt)';

export type PolicyResult = { allowed: boolean; reason: string; crawlDelayMs: number };

const PRIVATE_HOSTS = /^(localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i;

function isPrivateIp(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  return false;
}

/** Refuses loopback / private-network targets so the engine cannot be used to scan the host. */
export async function assertPublicTarget(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http(s) URLs are supported');
  if (PRIVATE_HOSTS.test(url.hostname)) throw new Error('Private or localhost targets are blocked');

  const addresses = await dns.lookup(url.hostname, { all: true }).catch(() => []);
  if (!addresses.length) throw new Error(`Cannot resolve host ${url.hostname}`);
  if (addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error('Target resolves to a private network address');
  }
  return url;
}

function parseRobots(txt: string) {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[]; delay: number }[] = [];
  let current: (typeof groups)[number] | null = null;
  let expectingAgents = false;

  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [rawKey, ...rest] = line.split(':');
    const key = rawKey.trim().toLowerCase();
    const value = rest.join(':').trim();

    if (key === 'user-agent') {
      if (!current || !expectingAgents) {
        current = { agents: [], rules: [], delay: 0 };
        groups.push(current);
        expectingAgents = true;
      }
      current.agents.push(value.toLowerCase());
    } else if (key === 'disallow' || key === 'allow') {
      expectingAgents = false;
      current?.rules.push({ allow: key === 'allow', path: value });
    } else if (key === 'crawl-delay') {
      expectingAgents = false;
      if (current) current.delay = Number(value) || 0;
    }
  }
  return groups;
}

function ruleMatches(pattern: string, path: string) {
  if (!pattern) return false;
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\\\$$/, '$');
  return new RegExp(`^${escaped}`).test(path);
}

export async function checkRobots(target: string): Promise<PolicyResult> {
  const url = new URL(target);
  const robotsUrl = `${url.origin}/robots.txt`;

  let txt = '';
  try {
    const res = await fetch(robotsUrl, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { allowed: true, reason: 'no robots.txt published', crawlDelayMs: 0 };
    txt = (await res.text()).slice(0, 200_000);
  } catch {
    return { allowed: true, reason: 'robots.txt unreachable', crawlDelayMs: 0 };
  }

  const groups = parseRobots(txt);
  const mine =
    groups.find((g) => g.agents.some((a) => a !== '*' && USER_AGENT.toLowerCase().includes(a))) ??
    groups.find((g) => g.agents.includes('*'));

  if (!mine) return { allowed: true, reason: 'no matching robots group', crawlDelayMs: 0 };

  const path = url.pathname || '/';
  const applicable = mine.rules.filter((r) => ruleMatches(r.path, path));
  const winner = applicable.sort((a, b) => b.path.length - a.path.length)[0];

  if (winner && !winner.allow) {
    return { allowed: false, reason: `robots.txt disallows ${winner.path}`, crawlDelayMs: 0 };
  }
  return {
    allowed: true,
    reason: winner ? `robots.txt allows ${winner.path}` : 'no disallow rule for this path',
    crawlDelayMs: Math.min(mine.delay * 1000, 10_000),
  };
}
