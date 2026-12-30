import { describe, expect, it } from 'vitest';
import { setupIssue } from './create';
import { unlockMessage } from './restore';

const issue = (name: string) => Object.assign(new Error('private device details'), { name });

describe('wallet setup guidance', () => {
  it('distinguishes a missing screen lock from a cancelled check', () => {
    expect(setupIssue(issue('NoScreenLock'), false)).toMatchObject({ needsLock: true, title: 'Set a screen lock' });
    expect(setupIssue(issue('NoScreenLock'), true).body).toContain('passcode');
    const cancelled = setupIssue(issue('UnlockCancelled'), false);
    expect(cancelled.needsLock).toBeFalsy();
    expect(cancelled.body).toContain('didn’t finish');
  });

  it.each(['CheckUnavailable', 'NoUserCheck', 'RecordsMissing', 'DatabaseConflict', 'WalletKeyUnreadable', 'Other'])(
    'keeps the existing safety instructions for %s without displaying native details', name => {
      const error = issue(name);
      const screen = setupIssue(error, false);
      expect(screen.body).toBe(unlockMessage(error));
      expect(screen.needsLock).toBeFalsy();
      expect(JSON.stringify(screen)).not.toContain(error.message);
    }
  );
});
