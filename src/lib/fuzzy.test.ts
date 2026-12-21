import { describe, expect, it } from 'vitest';
import { boundedLevenshtein, fuzzyTokenInText, fuzzyWordDistance, maxFuzzyDistance } from './fuzzy';

describe('fuzzy helpers', () => {
  it('allows more slack as words get longer', () => {
    expect(maxFuzzyDistance(3)).toBe(0);
    expect(maxFuzzyDistance(4)).toBe(1);
    expect(maxFuzzyDistance(7)).toBe(1);
    expect(maxFuzzyDistance(8)).toBe(2);
  });

  it('bounds edit distance to the requested limit', () => {
    expect(boundedLevenshtein('peach', 'peach', 1)).toBe(0);
    expect(boundedLevenshtein('peacch', 'peach', 1)).toBe(1);
    expect(boundedLevenshtein('peach', 'boxhot', 2)).toBe(3);
    expect(boundedLevenshtein('abdc', 'abcd', 2)).toBe(2);
  });

  it('checks each word in normalised text', () => {
    expect(fuzzyTokenInText('peacch', 'peach gummies')).toBe(true);
    expect(fuzzyTokenInText('peacch', 'boxhot cart')).toBe(false);
    expect(fuzzyTokenInText('cbd', 'cbd peach gummies')).toBe(true);
    expect(fuzzyTokenInText('cbx', 'cbd peach gummies')).toBe(false);
  });

  it('reports the word distance or null', () => {
    expect(fuzzyWordDistance('peach', 'peach')).toBe(0);
    expect(fuzzyWordDistance('peacch', 'peach')).toBe(1);
    expect(fuzzyWordDistance('peach', 'boxhot')).toBeNull();
    expect(fuzzyWordDistance('cbd', 'cbx')).toBeNull();
  });
});
