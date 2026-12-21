export type FuzzyMatch = {
  word: string;
  distance: number;
};

/** Short tokens are too collision-prone to correct; longer typos get two edits. */
export function maxFuzzyDistance(length: number): number {
  if (length < 4) return 0;
  return length >= 8 ? 2 : 1;
}

export function boundedLevenshtein(a: string, b: string, maxDistance: number): number {
  if (Math.abs(a.length - b.length) > maxDistance) return maxDistance + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let previous = new Array<number>(cols);
  let current = new Array<number>(cols);
  for (let j = 0; j < cols; j += 1) previous[j] = j;
  for (let i = 1; i < rows; i += 1) {
    current[0] = i;
    let rowMin = i;
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const deletion = (previous[j] ?? 0) + 1;
      const insertion = (current[j - 1] ?? 0) + 1;
      const substitution = (previous[j - 1] ?? 0) + cost;
      const value = Math.min(deletion, insertion, substitution);
      current[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > maxDistance) return maxDistance + 1;
    [previous, current] = [current, previous];
  }
  return previous[b.length] ?? maxDistance + 1;
}

export function fuzzyWordDistance(token: string, word: string): number | null {
  const max = maxFuzzyDistance(token.length);
  if (max === 0 || Math.abs(token.length - word.length) > max) return null;
  const distance = boundedLevenshtein(token, word, max);
  return distance <= max ? distance : null;
}

export function fuzzyTokenInText(token: string, normalisedText: string): boolean {
  if (normalisedText.includes(token)) return true;
  const max = maxFuzzyDistance(token.length);
  if (max === 0) return false;
  for (const word of normalisedText.split(' ')) {
    if (Math.abs(word.length - token.length) > max) continue;
    if (boundedLevenshtein(token, word, max) <= max) return true;
  }
  return false;
}
