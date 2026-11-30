import { describe, expect, it } from 'vitest';
import { parseCsv } from '../scripts/lib/csv.ts';

describe('parseCsv', () => {
  it('parses headers, quoted commas, escaped quotes, CRLF and a BOM', () => {
    const { headers, rows } = parseCsv(
      '﻿slug,note\r\nplank,"Keep breathing, short holds"\r\ncrunches,"Say ""no"""\r\n',
    );
    expect(headers).toEqual(['slug', 'note']);
    expect(rows.map((r) => r.values)).toEqual([
      { slug: 'plank', note: 'Keep breathing, short holds' },
      { slug: 'crunches', note: 'Say "no"' },
    ]);
  });

  it('reports the line each row came from and skips blank lines', () => {
    const { rows } = parseCsv('a,b\n\n1,2\n"multi\nline",3\n4,5');
    expect(rows.map((r) => r.line)).toEqual([3, 4, 6]);
  });

  it('fills missing trailing cells with empty strings', () => {
    expect(parseCsv('a,b,c\n1').rows[0].values).toEqual({ a: '1', b: '', c: '' });
  });
});
