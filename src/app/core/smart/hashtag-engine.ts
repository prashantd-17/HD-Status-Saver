import { HASHTAG_BANKS } from './hashtag-data';
import { bankLanguageFor } from './text-data';
import { mulberry32 } from './caption-engine';
import type { HashtagRequest, HashtagResult } from './smart-types';

/**
 * Builds a hashtag set from bundled data: category tags + language tags + one slug built from
 * the topic + generic status tags. Deterministic for a given seed, and clearly labelled in the
 * UI as suggestions rather than live trends.
 */
export function generateHashtags(request: HashtagRequest): HashtagResult {
  const { language, fellBack } = bankLanguageFor(request.language);
  const bank = HASHTAG_BANKS[language] ?? HASHTAG_BANKS.en;
  if (!bank) return { tags: [], fellBackToEnglish: fellBack };

  const categoryTags = [...bank.category[request.category]];
  const random = mulberry32(hash(`${request.category}|${request.topic}|${request.seed}|${language}`));
  shuffle(categoryTags, random);

  const tags: string[] = [];
  const push = (tag: string): void => {
    const clean = tag.trim();
    if (!clean || clean === '#') return;
    if (!tags.some((existing) => existing.toLowerCase() === clean.toLowerCase())) tags.push(clean);
  };

  const slug = topicSlug(request.topic);
  if (slug) push(`#${slug}`);
  for (const tag of categoryTags) push(tag);
  for (const tag of bank.languageTags) push(tag);

  const generic = [...bank.generic];
  shuffle(generic, random);
  for (const tag of generic) push(tag);

  const limit = Math.min(24, Math.max(4, request.count ?? 12));
  return { tags: tags.slice(0, limit), fellBackToEnglish: fellBack };
}

/** "Rainy day in Pune!" → "rainydayinpune". Latin only; native-script topics fall back to no slug. */
export function topicSlug(topic: string): string {
  const latin = topic.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
  const slug = latin.split(/\s+/).filter(Boolean).slice(0, 4).join('');
  if (slug.length < 3) return '';
  return slug.slice(0, 30);
}

export function joinTags(tags: readonly string[]): string {
  return tags.join(' ');
}

function shuffle<T>(items: T[], random: () => number): void {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [items[index], items[swap]] = [items[swap], items[index]];
  }
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}
