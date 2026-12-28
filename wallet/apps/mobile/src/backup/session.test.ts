import { expect, it, vi } from 'vitest';
import { dropWords, pendingQuiz, prepareQuiz } from './session';

it('expires an unclaimed quiz even while JS timers are suspended', () => {
  vi.useFakeTimers();
  try {
    prepareQuiz([{ index: 1, choices: ['a', 'b', 'c'], answer: 'b' }]);
    expect(pendingQuiz()).toHaveLength(1);
    vi.setSystemTime(Date.now() + 120_001);
    expect(pendingQuiz()).toBeNull();
    prepareQuiz([]);
    dropWords();
    expect(pendingQuiz()).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
