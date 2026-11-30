/**
 * Minimal RFC 4180 CSV parser (quoted fields, "" escapes, CRLF) — enough for the tag files,
 * which are edited in Excel / Google Sheets. Returns rows keyed by header, plus 1-based line numbers.
 */
export type CsvRow = { line: number; values: Record<string, string> };

export function parseCsv(text: string): { headers: string[]; rows: CsvRow[] } {
  const records: { line: number; fields: string[] }[] = [];
  let field = '';
  let fields: string[] = [];
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;

  const src = text.replace(/^﻿/, ''); // Excel adds a BOM
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') inQuotes = false;
      else {
        if (ch === '\n') line++;
        field += ch;
      }
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      fields.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      fields.push(field);
      records.push({ line: recordLine, fields });
      fields = [];
      field = '';
      line++;
      recordLine = line;
    } else field += ch;
  }
  if (field !== '' || fields.length) {
    fields.push(field);
    records.push({ line: recordLine, fields });
  }

  const nonEmpty = records.filter((r) => r.fields.some((f) => f.trim() !== ''));
  const [head, ...body] = nonEmpty;
  if (!head) return { headers: [], rows: [] };
  const headers = head.fields.map((h) => h.trim());
  const rows = body.map((r) => ({
    line: r.line,
    values: Object.fromEntries(headers.map((h, i) => [h, (r.fields[i] ?? '').trim()])),
  }));
  return { headers, rows };
}
