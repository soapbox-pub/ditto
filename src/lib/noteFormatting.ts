/**
 * Inline formatting that `NoteContent` renders from plain note text.
 * Shared with the composer so it can tell when a draft is worth previewing.
 */

/**
 * A greentext line: `>` then words, optionally after one space. Rules out
 * `>>` replies, emoticons and kaomoji (`>_<`, `>:(`, `>w<`), emoji, and a bare `>`.
 */
export const GREENTEXT_LINE_REGEX = /^>(?!\p{L}{1,2}<(?:\s|$)) ?[\p{L}\p{N}]/u;

/**
 * `~~struck text~~` within one line. The inner text can't start or end with
 * whitespace, and runs of three or more tildes don't count, so `~~~` and a
 * lone `~~ ` stay literal.
 */
export const STRIKETHROUGH_REGEX = /(?<!~)~~(?!~)(?=\S)([^\n]*?\S)(?<!~)~~(?!~)/g;

/** Whether the text has a greentext line or a `~~struck~~` run. */
export function hasNoteFormatting(text: string): boolean {
  if (text.trim().split('\n').some((line) => GREENTEXT_LINE_REGEX.test(line))) return true;
  STRIKETHROUGH_REGEX.lastIndex = 0;
  return STRIKETHROUGH_REGEX.test(text);
}
