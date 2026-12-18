import { Mnemonic } from '@bsv/sdk';
import { pickConfirmationIndices } from 'identity-core';

/*
 * The backup check: three questions, each "which is word #n?" with the right word and two
 * decoys from the BIP-39 list, in random order. Picking is easier than typing on a phone and
 * still proves the words were written down: a guess passes one question in three, all three in
 * twenty-seven. Decoys never come from the phrase itself, so no choice is right for another
 * position.
 */

export type Question = { index: number; choices: [string, string, string]; answer: string };

let english: readonly string[] | null = null;
function wordlist(): readonly string[] {
  english ??= (new Mnemonic().Wordlist as { value: string[] }).value;
  return english;
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rand() * (i + 1)));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

export function buildQuiz(words: readonly string[], rand: () => number = Math.random, list: readonly string[] = wordlist()): Question[] {
  const inPhrase = new Set(words);
  return pickConfirmationIndices(rand).map((index) => {
    const answer = words[index] as string;
    const decoys: string[] = [];
    // Bounded: the list has 2048 words and the phrase at most 24, so this ends quickly.
    for (let tries = 0; decoys.length < 2 && tries < 1000; tries++) {
      const w = list[Math.floor(rand() * list.length) % list.length] as string;
      if (!inPhrase.has(w) && !decoys.includes(w)) decoys.push(w);
    }
    return { index, answer, choices: shuffle([answer, ...decoys], rand) as [string, string, string] };
  });
}

/**
 * Where a check stands: on a question, failed, or passed. A wrong pick fails the whole attempt
 * rather than leaving the question open: with three choices, letting the user tap until one is
 * right would pass anyone who tries all three, written down or not.
 */
export type CheckState = { step: number; status: 'asking' | 'failed' | 'passed'; wrong: string | null };

export const START: CheckState = { step: 0, status: 'asking', wrong: null };

export function answer(quiz: readonly Question[], state: CheckState, word: string): CheckState {
  if (state.status !== 'asking') return state;
  const q = quiz[state.step];
  if (q === undefined) return state;
  if (word !== q.answer) return { ...state, status: 'failed', wrong: word };
  return state.step < quiz.length - 1 ? { step: state.step + 1, status: 'asking', wrong: null } : { ...state, status: 'passed', wrong: null };
}
