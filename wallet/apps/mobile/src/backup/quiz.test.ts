import { describe, expect, it } from 'vitest';
import { buildQuiz } from './quiz';

const LIST = Array.from({ length: 2048 }, (_, i) => `w${i}`);
const PHRASE = LIST.slice(0, 24);

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

describe('buildQuiz', () => {
  it('asks three different positions, each with its own word among three distinct choices', () => {
    for (let seed = 1; seed < 50; seed++) {
      const quiz = buildQuiz(PHRASE, seeded(seed), LIST);
      expect(quiz).toHaveLength(3);
      expect(new Set(quiz.map((q) => q.index)).size).toBe(3);
      for (const q of quiz) {
        expect(q.answer).toBe(PHRASE[q.index]);
        expect(q.choices).toContain(q.answer);
        expect(new Set(q.choices).size).toBe(3);
      }
    }
  });

  it('never offers another word of the phrase as a decoy', () => {
    for (let seed = 1; seed < 50; seed++) {
      for (const q of buildQuiz(PHRASE, seeded(seed), LIST)) {
        const decoys = q.choices.filter((c) => c !== q.answer);
        for (const d of decoys) expect(PHRASE).not.toContain(d);
      }
    }
  });

  it('uses the real BIP-39 list by default', () => {
    const words = 'abandon '.repeat(23).trim().split(' ').concat('art');
    const quiz = buildQuiz(words);
    for (const q of quiz) for (const c of q.choices) expect(c).toMatch(/^[a-z]{3,8}$/);
  });
});
