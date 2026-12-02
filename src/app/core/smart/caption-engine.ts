import { bankFor, bankLanguageFor } from './text-data';
import type {
  CaptionLength,
  CaptionRequest,
  CaptionResult,
  CaptionSuggestion,
  CaptionTone,
} from './smart-types';

/**
 * Local caption/description generation.
 *
 * Deterministic and explainable: a category line, a tone phrase and an optional topic
 * connector are assembled per length. No model, no network, no per-request cost — and the UI
 * labels it as a template engine, because calling this "AI" would be a lie.
 */
const DEFAULT_COUNT = 4;

export function generateCaptions(request: CaptionRequest): CaptionResult {
  const { language, fellBack } = bankLanguageFor(request.language);
  const bank = bankFor(language);
  const count = clampCount(request.count);

  const lines = bank.lines[request.category] ?? bank.lines.life;
  const tonePhrases = bank.tones[request.tone] ?? bank.tones.simple;
  const connectors = bank.connectors;
  const topic = request.topic.trim();

  // The seed chooses the rotation, so re-rolling (`Date.now()`) always moves to the next line
  // while a fixed seed stays reproducible — which is exactly what the tests rely on.
  const offset = Math.abs(Math.trunc(request.seed)) % 997;
  const suggestions: CaptionSuggestion[] = [];
  for (let index = 0; index < count; index += 1) {
    const cursor = index + offset;
    const line = lines[cursor % lines.length];
    const tone = tonePhrases[cursor % tonePhrases.length];
    const connector = connectors[cursor % connectors.length];
    suggestions.push({
      id: `${request.category}-${request.length}-${index}`,
      text: compose(request.length, { line, tone, connector, topic }),
    });
  }

  return { suggestions, fellBackToEnglish: fellBack, language };
}

/** Description mode reuses the same bank with a sentence longer than a caption. */
export function generateDescriptions(request: CaptionRequest): CaptionResult {
  const base = generateCaptions({ ...request, length: request.length === 'short' ? 'medium' : request.length });
  return {
    ...base,
    suggestions: base.suggestions.map((suggestion, index) => ({
      id: `description-${index}`,
      text: buildDescription(suggestion.text, request.topic, index),
    })),
  };
}

function compose(
  length: CaptionLength,
  parts: { line: string; tone: string; connector: string; topic: string },
): string {
  const connector = parts.topic ? fillTopic(parts.connector, parts.topic) : '';
  if (length === 'short') return parts.line;
  if (length === 'medium') return `${parts.line} ${parts.tone}`;
  const opening = connector || `${parts.tone}`;
  return `${opening} ${parts.line}`.trim();
}

function buildDescription(seed: string, topic: string, index: number): string {
  const subject = topic.trim();
  const openers = [
    'A moment worth keeping.',
    'Sharing a little of today.',
    'Some days deserve a few more words.',
    'A quick note from this one.',
  ];
  const closer = seed.endsWith('.') ? seed : `${seed}.`;
  const subjectLine = subject ? ` ${subject.charAt(0).toUpperCase()}${subject.slice(1)}.` : '';
  return `${openers[index % openers.length]}${subjectLine} ${closer}`.replace(/\s+/g, ' ').trim();
}

function fillTopic(template: string, topic: string): string {
  return template.replace('{topic}', topic);
}

function clampCount(count: number | undefined): number {
  if (!count || Number.isNaN(count)) return DEFAULT_COUNT;
  return Math.min(6, Math.max(1, Math.round(count)));
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Tiny deterministic PRNG so "generate again" is reproducible and testable. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TONE_HINTS: Record<CaptionTone, string> = {
  simple: 'short, plain sentences',
  emotional: 'warm and personal',
  professional: 'measured and work-safe',
  funny: 'light and self-deprecating',
  inspirational: 'forward-looking',
  stylish: 'minimal and design-led',
};
