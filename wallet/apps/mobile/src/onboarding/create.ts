import { unlockMessage } from './restore';

export type SetupIssue = {
  title: string;
  body: string;
  needsLock?: boolean;
  help: { title: string; body: string };
};

const screenLockHelp = {
  title: 'Why a screen lock?',
  body: 'Your phone checks it’s you before Assert can use your wallet key. Enter your PIN or passcode only when your phone asks. Never share it with anyone.',
};

// Only pass display copy to the screen. Native exceptions can include private details.
export function setupIssue(error: unknown, ios: boolean): SetupIssue {
  switch (error instanceof Error ? error.name : '') {
    case 'NoScreenLock':
      return {
        title: ios ? 'Set a passcode' : 'Set a screen lock',
        body: ios
          ? 'Turn on a passcode in Settings, then return to Assert to finish setup.'
          : 'Choose a PIN, pattern or password in Settings, then return here.',
        needsLock: true,
        help: screenLockHelp,
      };
    case 'UnlockCancelled':
      return {
        title: 'Finish wallet setup',
        body: 'The screen lock check didn’t finish. Try again when you’re ready.',
        help: {
          title: 'What should I expect?',
          body: 'Use your screen lock when your phone asks. You may need to unlock more than once while Assert sets up your wallet.',
        },
      };
    case 'CheckUnavailable':
    case 'NoUserCheck':
      return { title: 'Check your screen lock', body: unlockMessage(error), help: screenLockHelp };
    default:
      return {
        title: 'Couldn’t finish setup',
        body: unlockMessage(error),
        help: {
          title: 'What can I do?',
          body: 'Keep Assert installed. If you already have a wallet, you can review your recovery options. Keep your 24 words private.',
        },
      };
  }
}
