import { promises as fs } from 'node:fs';
import path from 'node:path';
import { UPLOADS_DIR, newId, readDb, updateDb, type FileRecord } from './store';

const MAX_CHARS = 60_000;

export async function extractText(buffer: Buffer, name: string, mime: string): Promise<string> {
  const ext = path.extname(name).toLowerCase();

  if (ext === '.pdf' || mime === 'application/pdf') {
    const { extractText: pdfText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const result = (await pdfText(pdf, { mergePages: true })) as { text?: string | string[] };
    const text = Array.isArray(result.text) ? result.text.join('\n\n') : (result.text ?? '');
    return text.slice(0, MAX_CHARS);
  }

  if (ext === '.docx' || mime.includes('officedocument.wordprocessingml')) {
    const mammoth = await import('mammoth');
    const { value } = await mammoth.extractRawText({ buffer });
    return value.slice(0, MAX_CHARS);
  }

  if (['.html', '.htm'].includes(ext) || mime === 'text/html') {
    const { load } = await import('cheerio');
    const $ = load(buffer.toString('utf8'));
    $('script, style, noscript').remove();
    return $.root().text().replace(/\n{3,}/g, '\n\n').slice(0, MAX_CHARS);
  }

  if (
    mime.startsWith('text/') ||
    ['.txt', '.md', '.csv', '.json', '.tsv', '.log', '.yml', '.yaml', '.xml'].includes(ext)
  ) {
    return buffer.toString('utf8').slice(0, MAX_CHARS);
  }

  if (mime.startsWith('image/')) {
    return `[image file ${name}, ${(buffer.length / 1024).toFixed(1)} KB — stored, not parsed as text]`;
  }

  return `[binary file ${name} (${mime || 'unknown type'}) — no text extractor available]`;
}

export async function storeUpload(input: {
  buffer: Buffer;
  name: string;
  mime: string;
  conversationId?: string;
}): Promise<FileRecord> {
  const id = newId('file');
  const safeName = input.name.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'upload';
  const target = path.join(UPLOADS_DIR, `${id}-${safeName}`);
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(target, input.buffer);

  const text = await extractText(input.buffer, safeName, input.mime).catch(
    (err) => `[extraction failed: ${(err as Error).message}]`,
  );

  const record: FileRecord = {
    id,
    name: safeName,
    mime: input.mime || 'application/octet-stream',
    size: input.buffer.length,
    text,
    createdAt: new Date().toISOString(),
    conversationId: input.conversationId,
  };

  await updateDb((db) => {
    db.files.push(record);
  });

  return record;
}

export async function deleteFile(id: string) {
  const removed = await updateDb((db) => {
    const found = db.files.find((f) => f.id === id);
    db.files = db.files.filter((f) => f.id !== id);
    return found ?? null;
  });
  if (!removed) return false;

  const entries = await fs.readdir(UPLOADS_DIR).catch(() => [] as string[]);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(`${id}-`))
      .map((name) => fs.unlink(path.join(UPLOADS_DIR, name)).catch(() => undefined)),
  );
  return true;
}

export async function getFile(id: string) {
  const db = await readDb();
  return db.files.find((f) => f.id === id) ?? null;
}

export function summarizeFiles(files: FileRecord[], perFile = 12_000) {
  if (!files.length) return '';
  return files
    .map(
      (f) =>
        `### File: ${f.name} (${f.mime}, ${(f.size / 1024).toFixed(1)} KB)\n${f.text.slice(0, perFile)}`,
    )
    .join('\n\n');
}
