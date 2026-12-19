"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.USER_AGENT = void 0;
exports.assertPublicTarget = assertPublicTarget;
exports.checkRobots = checkRobots;
const promises_1 = __importDefault(require("node:dns/promises"));
const node_net_1 = __importDefault(require("node:net"));
exports.USER_AGENT = 'AnunnaBot/0.1 (+reverse-engineering; respects robots.txt)';
const PRIVATE_HOSTS = /^(localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i;
function isPrivateIp(ip) {
    if (node_net_1.default.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return (a === 10 ||
            a === 127 ||
            a === 0 ||
            (a === 169 && b === 254) ||
            (a === 172 && b >= 16 && b <= 31) ||
            (a === 192 && b === 168) ||
            (a === 100 && b >= 64 && b <= 127));
    }
    if (node_net_1.default.isIPv6(ip)) {
        const lower = ip.toLowerCase();
        return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
    }
    return false;
}
/** Refuses loopback / private-network targets so the engine cannot be used to scan the host. */
async function assertPublicTarget(rawUrl) {
    let url;
    try {
        url = new URL(rawUrl);
    }
    catch {
        throw new Error('Invalid URL');
    }
    if (!['http:', 'https:'].includes(url.protocol))
        throw new Error('Only http(s) URLs are supported');
    if (PRIVATE_HOSTS.test(url.hostname))
        throw new Error('Private or localhost targets are blocked');
    const addresses = await promises_1.default.lookup(url.hostname, { all: true }).catch(() => []);
    if (!addresses.length)
        throw new Error(`Cannot resolve host ${url.hostname}`);
    if (addresses.some((a) => isPrivateIp(a.address))) {
        throw new Error('Target resolves to a private network address');
    }
    return url;
}
function parseRobots(txt) {
    const groups = [];
    let current = null;
    let expectingAgents = false;
    for (const rawLine of txt.split(/\r?\n/)) {
        const line = rawLine.replace(/#.*$/, '').trim();
        if (!line)
            continue;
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
        }
        else if (key === 'disallow' || key === 'allow') {
            expectingAgents = false;
            current?.rules.push({ allow: key === 'allow', path: value });
        }
        else if (key === 'crawl-delay') {
            expectingAgents = false;
            if (current)
                current.delay = Number(value) || 0;
        }
    }
    return groups;
}
function ruleMatches(pattern, path) {
    if (!pattern)
        return false;
    const escaped = pattern
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\\\$$/, '$');
    return new RegExp(`^${escaped}`).test(path);
}
async function checkRobots(target) {
    const url = new URL(target);
    const robotsUrl = `${url.origin}/robots.txt`;
    let txt = '';
    try {
        const res = await fetch(robotsUrl, {
            headers: { 'user-agent': exports.USER_AGENT },
            signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok)
            return { allowed: true, reason: 'no robots.txt published', crawlDelayMs: 0 };
        txt = (await res.text()).slice(0, 200_000);
    }
    catch {
        return { allowed: true, reason: 'robots.txt unreachable', crawlDelayMs: 0 };
    }
    const groups = parseRobots(txt);
    const mine = groups.find((g) => g.agents.some((a) => a !== '*' && exports.USER_AGENT.toLowerCase().includes(a))) ??
        groups.find((g) => g.agents.includes('*'));
    if (!mine)
        return { allowed: true, reason: 'no matching robots group', crawlDelayMs: 0 };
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
