import { describe, expect, it } from 'vitest';
import { deletionPlan } from './deletion';

describe('deleting a wallet from Settings', () => {
  it.each([null, 'unchecked', 'restored', 'quiz'] as const)('never permits deletion during preparation (%s)', backup => {
    expect(deletionPlan('prepare', backup, true).canDelete).toBe(false);
  });

  it('cannot delete while backup status is unknown', () => {
    expect(deletionPlan('review', null, true).canDelete).toBe(false);
  });

  it.each(['unchecked', 'restored'] as const)('requires a risk acknowledgement for a %s backup', backup => {
    expect(deletionPlan('review', backup, false)).toMatchObject({ showRisk: true, canDelete: false });
    expect(deletionPlan('review', backup, true).canDelete).toBe(true);
  });

  it('uses the existing backup check without asking for a second acknowledgement', () => {
    expect(deletionPlan('review', 'quiz', false)).toMatchObject({ showRisk: false, canDelete: true });
  });

  it('offers to save the words when unchecked and to verify the paper copy after a restore', () => {
    expect(deletionPlan('prepare', 'unchecked', false).words.route).toBe('/backup');
    expect(deletionPlan('prepare', 'restored', false).words.route).toBe('/check-backup');
  });

  it('can finish an interrupted deletion after the backup marker has been removed', () => {
    expect(deletionPlan('incomplete', null, false)).toMatchObject({ showRisk: false, canDelete: true });
  });
});
