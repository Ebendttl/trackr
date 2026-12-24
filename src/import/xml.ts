/**
 * Reads GPX and TCX, which are both XML, one tag at a time.
 *
 * Browser workers have no XML parser, and files come from strangers. This reads
 * tags and text and nothing else: no entities are expanded, no document types
 * are followed and nothing is fetched, so the usual XML attacks have nothing to
 * hold on to.
 */
export interface Tag {
  /** Name without its namespace, in lower case. */
  name: string;
  kind: 'open' | 'close' | 'empty';
  attributes: string;
  /** Text between this tag and the next. */
  text: string;
}

export function* tags(xml: string): Generator<Tag> {
  let at = 0;
  while (true) {
    const open = xml.indexOf('<', at);
    if (open < 0) return;
    if (xml.startsWith('<!--', open)) {
      const end = xml.indexOf('-->', open + 4);
      if (end < 0) return;
      at = end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', open)) {
      const end = xml.indexOf(']]>', open + 9);
      if (end < 0) return;
      at = end + 3;
      continue;
    }
    const close = xml.indexOf('>', open + 1);
    if (close < 0) return;
    at = close + 1;
    const first = xml[open + 1];
    if (first === '?' || first === '!') continue;
    const ending = first === '/';
    const empty = xml[close - 1] === '/';
    const inside = xml.slice(open + (ending ? 2 : 1), empty ? close - 1 : close);
    const space = inside.search(/\s/);
    const full = space < 0 ? inside : inside.slice(0, space);
    const next = xml.indexOf('<', at);
    yield {
      name: full.slice(full.indexOf(':') + 1).toLowerCase(),
      kind: ending ? 'close' : empty ? 'empty' : 'open',
      attributes: space < 0 ? '' : inside.slice(space),
      text: xml.slice(at, next < 0 ? xml.length : next).trim(),
    };
  }
}

export function attribute(tag: Tag, name: string): string | null {
  const found = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"<]*)"|'([^'<]*)')`, 'i').exec(tag.attributes);
  return found ? (found[1] ?? found[2] ?? null) : null;
}
