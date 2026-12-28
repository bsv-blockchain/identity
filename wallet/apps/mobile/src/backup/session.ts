import type { Question } from './quiz';

// Only the three quiz questions cross routes. Reveal always starts hidden.
// A delayed navigation may briefly retain the handoff, never the full phrase.
let questions: Question[] | null = null;
let expires = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let after: 'scan' | null = null;

export function prepareQuiz(quiz: Question[]): void {
  dropWords();
  questions = quiz;
  expires = Date.now() + 120_000;
  timer = setTimeout(dropWords, 120_000);
}

export function pendingQuiz(): Question[] | null {
  if (Date.now() >= expires) dropWords();
  return questions;
}

export function dropWords(): void {
  clearTimeout(timer);
  questions = null;
}

export function setAfterBackup(next: 'scan' | null): void {
  after = next;
}

/** What to do now that the backup is done; returns it once. */
export function takeAfterBackup(): 'scan' | null {
  const next = after;
  after = null;
  return next;
}
