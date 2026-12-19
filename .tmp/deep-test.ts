import { captureSite, closeBrowser } from '../lib/engine/capture';

const out = '.tmp/run-deep';
const capture = await captureSite('http://127.0.0.1:13000/', out);
console.log('title:', capture.title);
console.log('ai detected:', capture.ai.detected, '| signals:', capture.ai.signals.join(' ; '));
console.log('pages:', capture.pages.map((p) => `${p.url.replace('http://127.0.0.1:13000', '')} ok=${p.ok} h=${p.headings[0] ?? '-'}`).join(' | '));
console.log('probe:', JSON.stringify(capture.interaction, null, 1));
const okProbe = capture.interaction.attempted && capture.interaction.replyAppeared;
const okStream = capture.interaction.streaming;
const okPages = capture.pages.length >= 2 && !capture.pages.some((p) => /login/.test(p.url));
console.log('ASSERT probe-reply:', okProbe, '| streaming:', okStream, '| pages:', okPages);
await closeBrowser();
process.exit(okProbe && okStream && okPages ? 0 : 1);
