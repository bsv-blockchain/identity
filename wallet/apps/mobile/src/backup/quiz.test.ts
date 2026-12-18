import { describe, expect, it } from 'vitest';
import { START, answer, buildQuiz, type Question } from './quiz';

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

describe('answer', () => {
  const quiz: Question[] = [
    { index: 2, answer: 'apple', choices: ['apple', 'bread', 'chair'] },
    { index: 9, answer: 'delta', choices: ['eagle', 'delta', 'flute'] },
    { index: 20, answer: 'grape', choices: ['house', 'igloo', 'grape'] },
  ];

  it('passes only after all three are right', () => {
    let s = answer(quiz, START, 'apple');
    expect(s).toEqual({ step: 1, status: 'asking', wrong: null });
    s = answer(quiz, s, 'delta');
    s = answer(quiz, s, 'grape');
    expect(s.status).toBe('passed');
  });

  it('fails the attempt on a wrong pick, so trying every choice cannot pass', () => {
    let s = answer(quiz, START, 'bread');
    expect(s).toEqual({ step: 0, status: 'failed', wrong: 'bread' });
    // Picking the other choices after a wrong one changes nothing.
    for (const c of quiz[0]!.choices) s = answer(quiz, s, c);
    expect(s.status).toBe('failed');
  });

  it('fails on a wrong pick at the last question too', () => {
    let s = answer(quiz, START, 'apple');
    s = answer(quiz, s, 'delta');
    s = answer(quiz, s, 'house');
    expect(s.status).toBe('failed');
  });
});
