import type { BackupStatus } from '../platform/backupGate';

const reviewInterval = 180 * 86400000;
export function due(checked?: number, now = Date.now()) {
  return !checked || !Number.isSafeInteger(checked) || checked > now || now - checked >= reviewInterval;
}

export type Snapshot = {
  status: BackupStatus; words?: number; hasRecords: boolean; complete: boolean;
  matches: boolean; fileCheck?: number; resume: boolean; folderFailed: boolean;
};

export function nextStep(s: Snapshot) {
  if (s.resume) return 'finish';
  if (s.status === 'unchecked') return 'saveWords';
  if (!s.complete) return 'incomplete';
  if (s.folderFailed) return 'folder';
  if (s.hasRecords && !s.matches) return 'saveFile';
  if (due(s.words)) return 'checkWords';
  if (s.hasRecords && due(s.fileCheck)) return 'checkFile';
  return 'current';
}

export const advice = {
  finish: 'Finish restoring your ID',
  saveWords: 'Save your 24 words',
  incomplete: 'Check your missing records',
  folder: 'Check your backup folder',
  saveFile: 'Save an up-to-date identity file',
  checkWords: 'Check your written words',
  checkFile: 'Open your saved file again',
  current: 'Your backup checks are up to date',
} as const;
