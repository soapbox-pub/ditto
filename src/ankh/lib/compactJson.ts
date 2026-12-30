/** JSON to read: whatever fits on a line stays on one, or a definition would be hundreds of lines of brackets. */
export function compactJson(value: unknown, width = 80): string {
  const inline = (x: unknown): string => {
    if (Array.isArray(x)) return `[${x.map(inline).join(', ')}]`;
    if (typeof x !== 'object' || x === null) return JSON.stringify(x);
    const members = Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${inline(v)}`);
    return members.length > 0 ? `{ ${members.join(', ')} }` : '{}';
  };
  /** `used` is how much of the line is taken: its indent, and the member's name. */
  const write = (x: unknown, indent: string, used: number): string => {
    const line = inline(x);
    if (typeof x !== 'object' || x === null || used + line.length <= width) return line;
    const deeper = `${indent}  `;
    const [open, close] = Array.isArray(x) ? '[]' : '{}';
    const members = Array.isArray(x)
      ? x.map((v) => write(v, deeper, deeper.length))
      : Object.entries(x).map(([k, v]) => {
        const name = `${JSON.stringify(k)}: `;
        return name + write(v, deeper, deeper.length + name.length);
      });
    return `${open}\n${members.map((m) => deeper + m).join(',\n')}\n${indent}${close}`;
  };
  return write(value, '', 0);
}
