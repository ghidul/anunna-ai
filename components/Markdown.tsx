import type { ReactNode } from 'react';

/** Minimal, dependency-free markdown renderer (no innerHTML, so model output cannot inject markup). */
function inline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = pattern.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyBase}-${i++}`;
    if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else {
      const label = token.slice(1, token.indexOf(']'));
      const href = token.slice(token.indexOf('](') + 2, -1);
      const safe = /^https?:\/\//i.test(href) ? href : '#';
      nodes.push(
        <a key={key} href={safe} target="_blank" rel="noreferrer noopener">
          {label}
        </a>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const segments = text.split(/```/);

  segments.forEach((segment, index) => {
    if (index % 2 === 1) {
      const [maybeLang, ...rest] = segment.split('\n');
      const code = rest.length ? rest.join('\n') : maybeLang;
      const lang = rest.length ? maybeLang.trim() : '';
      blocks.push(
        <pre key={`code-${index}`}>
          <code data-lang={lang}>{code.replace(/\n$/, '')}</code>
        </pre>,
      );
      return;
    }

    const lines = segment.split('\n');
    let paragraph: string[] = [];
    let list: string[] = [];
    let listOrdered = false;

    const flushParagraph = () => {
      if (!paragraph.length) return;
      const key = `p-${index}-${blocks.length}`;
      blocks.push(<p key={key}>{inline(paragraph.join(' '), key)}</p>);
      paragraph = [];
    };
    const flushList = () => {
      if (!list.length) return;
      const key = `l-${index}-${blocks.length}`;
      const items = list.map((item, i) => <li key={`${key}-${i}`}>{inline(item, `${key}-${i}`)}</li>);
      blocks.push(listOrdered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>);
      list = [];
    };

    for (const raw of lines) {
      const line = raw.trimEnd();
      if (!line.trim()) {
        flushParagraph();
        flushList();
        continue;
      }
      const heading = line.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        flushParagraph();
        flushList();
        const level = heading[1].length;
        const key = `h-${index}-${blocks.length}`;
        const content = inline(heading[2], key);
        blocks.push(
          level <= 2 ? <h3 key={key}>{content}</h3> : <h4 key={key}>{content}</h4>,
        );
        continue;
      }
      const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
      const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (bullet || ordered) {
        flushParagraph();
        const nextOrdered = Boolean(ordered);
        if (list.length && listOrdered !== nextOrdered) flushList();
        listOrdered = nextOrdered;
        list.push((bullet?.[1] ?? ordered?.[1]) as string);
        continue;
      }
      flushList();
      paragraph.push(line.trim());
    }
    flushParagraph();
    flushList();
  });

  return <div className="content">{blocks}</div>;
}
