import baseData, { type Emoji, type EmojiMartData } from '@emoji-mart/data';

/**
 * `@emoji-mart/data` stops at Emoji 15 and has had no release since, so the
 * emojis added in Emoji 15.1, 16 and 17 are supplied here. Import emoji data
 * from this module, never from the package, or the newer ones go missing.
 *
 * Like the package itself this is large: only load it lazily.
 */

interface NewEmoji {
  id: string;
  native: string;
  name: string;
  keywords: string[];
  /** Id of the existing emoji it is listed after, following Unicode's order. */
  after: string;
  /** Takes a skin tone, on its first code point. */
  tones?: boolean;
}

const RIGHT = '\u200D➡\uFE0F';

/** A person emoji's "facing right" version. */
function facingRight(id: string, person: string, name: string, keywords: string[], after: string): NewEmoji {
  return {
    id: `${id}_facing_right`,
    native: person + RIGHT,
    name: `${name} Facing Right`,
    keywords: [...keywords, 'direction', 'right'],
    after,
    tones: true,
  };
}

const NEW_EMOJIS: NewEmoji[] = [
  // Emoji 15.1
  { id: 'head_shaking_horizontally', native: '🙂\u200D↔\uFE0F', name: 'Head Shaking Horizontally', keywords: ['no', 'shake', 'disagree'], after: 'shaking_face' },
  { id: 'head_shaking_vertically', native: '🙂\u200D↕\uFE0F', name: 'Head Shaking Vertically', keywords: ['yes', 'nod', 'agree'], after: 'shaking_face' },
  facingRight('person_walking', '🚶', 'Person Walking', ['walk', 'hike'], 'woman-walking'),
  facingRight('woman_walking', '🚶\u200D♀\uFE0F', 'Woman Walking', ['walk', 'hike'], 'woman-walking'),
  facingRight('man_walking', '🚶\u200D♂\uFE0F', 'Man Walking', ['walk', 'hike'], 'woman-walking'),
  facingRight('person_kneeling', '🧎', 'Person Kneeling', ['kneel', 'pray'], 'woman_kneeling'),
  facingRight('woman_kneeling', '🧎\u200D♀\uFE0F', 'Woman Kneeling', ['kneel', 'pray'], 'woman_kneeling'),
  facingRight('man_kneeling', '🧎\u200D♂\uFE0F', 'Man Kneeling', ['kneel', 'pray'], 'woman_kneeling'),
  facingRight('person_with_white_cane', '🧑\u200D🦯', 'Person with White Cane', ['blind', 'accessibility'], 'person_with_probing_cane'),
  facingRight('man_with_white_cane', '👨\u200D🦯', 'Man with White Cane', ['blind', 'accessibility'], 'man_with_probing_cane'),
  facingRight('woman_with_white_cane', '👩\u200D🦯', 'Woman with White Cane', ['blind', 'accessibility'], 'woman_with_probing_cane'),
  facingRight('person_in_motorized_wheelchair', '🧑\u200D🦼', 'Person in Motorized Wheelchair', ['disability', 'accessibility'], 'person_in_motorized_wheelchair'),
  facingRight('man_in_motorized_wheelchair', '👨\u200D🦼', 'Man in Motorized Wheelchair', ['disability', 'accessibility'], 'man_in_motorized_wheelchair'),
  facingRight('woman_in_motorized_wheelchair', '👩\u200D🦼', 'Woman in Motorized Wheelchair', ['disability', 'accessibility'], 'woman_in_motorized_wheelchair'),
  facingRight('person_in_manual_wheelchair', '🧑\u200D🦽', 'Person in Manual Wheelchair', ['disability', 'accessibility'], 'person_in_manual_wheelchair'),
  facingRight('man_in_manual_wheelchair', '👨\u200D🦽', 'Man in Manual Wheelchair', ['disability', 'accessibility'], 'man_in_manual_wheelchair'),
  facingRight('woman_in_manual_wheelchair', '👩\u200D🦽', 'Woman in Manual Wheelchair', ['disability', 'accessibility'], 'woman_in_manual_wheelchair'),
  facingRight('person_running', '🏃', 'Person Running', ['run', 'race'], 'woman-running'),
  facingRight('woman_running', '🏃\u200D♀\uFE0F', 'Woman Running', ['run', 'race'], 'woman-running'),
  facingRight('man_running', '🏃\u200D♂\uFE0F', 'Man Running', ['run', 'race'], 'woman-running'),
  { id: 'family_adult_adult_child', native: '🧑\u200D🧑\u200D🧒', name: 'Family: Adult, Adult, Child', keywords: ['parents', 'kid'], after: 'family' },
  { id: 'family_adult_adult_child_child', native: '🧑\u200D🧑\u200D🧒\u200D🧒', name: 'Family: Adult, Adult, Child, Child', keywords: ['parents', 'kids', 'children'], after: 'family' },
  { id: 'family_adult_child', native: '🧑\u200D🧒', name: 'Family: Adult, Child', keywords: ['parent', 'kid'], after: 'family' },
  { id: 'family_adult_child_child', native: '🧑\u200D🧒\u200D🧒', name: 'Family: Adult, Child, Child', keywords: ['parent', 'kids', 'children'], after: 'family' },
  { id: 'phoenix', native: '🐦\u200D🔥', name: 'Phoenix', keywords: ['bird', 'fire', 'rebirth', 'firebird'], after: 'goose' },
  { id: 'lime', native: '🍋\u200D🟩', name: 'Lime', keywords: ['citrus', 'fruit', 'green'], after: 'lemon' },
  { id: 'brown_mushroom', native: '🍄\u200D🟫', name: 'Brown Mushroom', keywords: ['fungus', 'vegetable', 'food'], after: 'pea_pod' },
  { id: 'broken_chain', native: '⛓\uFE0F\u200D💥', name: 'Broken Chain', keywords: ['freedom', 'break', 'cuffs'], after: 'link' },

  // Emoji 16
  { id: 'face_with_bags_under_eyes', native: '🫩', name: 'Face with Bags Under Eyes', keywords: ['tired', 'exhausted', 'sleepy', 'weary'], after: 'sleeping' },
  { id: 'fingerprint', native: '🫆', name: 'Fingerprint', keywords: ['identity', 'detective', 'clue', 'security'], after: 'footprints' },
  { id: 'leafless_tree', native: '🪾', name: 'Leafless Tree', keywords: ['bare', 'winter', 'dead', 'drought'], after: 'mushroom' },
  { id: 'root_vegetable', native: '🫜', name: 'Root Vegetable', keywords: ['beet', 'turnip', 'radish', 'food'], after: 'pea_pod' },
  { id: 'harp', native: '🪉', name: 'Harp', keywords: ['music', 'instrument', 'angel'], after: 'flute' },
  { id: 'shovel', native: '🪏', name: 'Shovel', keywords: ['dig', 'spade', 'tool'], after: 'ladder' },
  { id: 'splatter', native: '🫟', name: 'Splatter', keywords: ['paint', 'splash', 'stain', 'mess'], after: 'tm' },
  { id: 'flag-cq', native: '🇨🇶', name: 'Sark Flag', keywords: ['cq', 'nation', 'country', 'banner'], after: 'flag-cp' },

  // Emoji 17
  { id: 'distorted_face', native: '🫪', name: 'Distorted Face', keywords: ['warped', 'shock', 'weird'], after: 'flushed' },
  { id: 'fight_cloud', native: '🫯', name: 'Fight Cloud', keywords: ['brawl', 'argument', 'dust', 'cartoon'], after: 'anger' },
  { id: 'hairy_creature', native: '🫈', name: 'Hairy Creature', keywords: ['bigfoot', 'sasquatch', 'yeti'], after: 'troll' },
  { id: 'ballet_dancer', native: '🧑\u200D🩰', name: 'Ballet Dancer', keywords: ['dance', 'ballerina'], after: 'woman-running', tones: true },
  { id: 'orca', native: '🫍', name: 'Orca', keywords: ['killer', 'whale', 'ocean'], after: 'dolphin' },
  { id: 'landslide', native: '🛘', name: 'Landslide', keywords: ['rocks', 'avalanche', 'disaster'], after: 'mountain' },
  { id: 'trombone', native: '🪊', name: 'Trombone', keywords: ['music', 'instrument', 'brass'], after: 'trumpet' },
  { id: 'treasure_chest', native: '🪎', name: 'Treasure Chest', keywords: ['pirate', 'gold', 'loot'], after: 'moneybag' },
];

const SKIN_TONES = ['🏻', '🏼', '🏽', '🏾', '🏿'];

function toSkin(native: string): { unified: string; native: string } {
  return { native, unified: [...native].map((ch) => ch.codePointAt(0)!.toString(16)).join('-') };
}

function toEmoji({ id, native, name, keywords, tones }: NewEmoji): Emoji {
  const [first, ...rest] = [...native];
  const natives = tones ? [native, ...SKIN_TONES.map((tone) => first + tone + rest.join(''))] : [native];
  // emoji-mart hides versions above the newest it can test for, which is 15.
  // Support has already been tested here, so opt out of that with version 1.
  return { id, name, keywords, skins: natives.map(toSkin), version: 1 };
}

/**
 * Returns a test for whether this device's fonts can draw an emoji. A real one
 * keeps its own colors whatever the fill color, unlike a missing-glyph box or
 * flag letters, and an unsupported sequence is drawn as several emojis, so it
 * comes out too wide.
 */
function createSupportTest(): (native: string) => boolean {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return () => false;

  ctx.font = '16px sans-serif';
  ctx.textBaseline = 'middle';
  const maxWidth = ctx.measureText('😀').width * 1.5;

  const draw = (native: string, color: string) => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = color;
    ctx.fillText(native, 0, size / 2);
    return ctx.getImageData(0, 0, size, size).data;
  };

  return (native) => {
    if (ctx.measureText(native).width > maxWidth) return false;
    const red = draw(native, '#f00');
    const blue = draw(native, '#00f');
    return red.some((value) => value > 0) && red.every((value, i) => value === blue[i]);
  };
}

/** `base` plus every newer emoji that `isSupported` accepts. Leaves `base` unmodified. */
export function withNewEmojis(base: EmojiMartData, isSupported: (native: string) => boolean): EmojiMartData {
  const added = NEW_EMOJIS.filter((e) => !Object.hasOwn(base.emojis, e.id) && isSupported(e.native));
  return {
    ...base,
    emojis: { ...base.emojis, ...Object.fromEntries(added.map((e) => [e.id, toEmoji(e)])) },
    categories: base.categories.map((category) => ({
      ...category,
      emojis: category.emojis.flatMap((id) => [id, ...added.filter((e) => e.after === id).map((e) => e.id)]),
    })),
  };
}

const emojiData = withNewEmojis(baseData as EmojiMartData, createSupportTest());

export default emojiData;
