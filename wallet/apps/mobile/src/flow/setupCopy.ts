export const costInfo = {
  title: 'What does this cost?',
  body: 'You can create and back up your wallet for free.\n\nAdding a new digital ID to the public register costs money. The verification service must cover it. If it can’t, setup stops. Assert won’t use your own money.\n\nCovering this cost gives the service no access to your wallet or your 24 words.',
};

export const delayInfo = {
  title: 'Why is this taking longer?',
  body: 'The service hasn’t confirmed the setup cost yet. We can check the same request without sending your passport again.\n\nIf you leave, you may need to scan again. Keep Assert installed. If you’re still waiting, contact the verification service. Never share your 24 words.',
};

export const setupCopy = {
  checking: { title: 'Checking your passport', body: 'The verification service is checking the signature on your passport chip.' },
  rechecking: { title: 'Checking setup', body: 'We’re checking whether the service covered the cost of your digital ID.' },
  missing: { title: 'Check your passport again', body: 'This phone couldn’t find the setup details. Send your passport details again so the service can look up the same request.' },
  manual: { title: 'Setup is still pending', body: 'Your passport passed the check. This service needs your passport details again to check if it can cover setup.' },
  delayed: { title: 'Still waiting for the service', body: 'You won’t be charged. Check again without sending your passport, or come back later. You may need to scan again if you leave.' },
  pending: { title: 'Just a little longer', body: 'Your passport passed the check. We’re waiting for the service to confirm it can cover the setup cost.' },
  unavailable: { title: 'ID setup paused', body: 'The service can’t cover the setup cost right now. You don’t need to pay. Try again later or contact the service.' },
  interrupted: { title: 'Let’s finish setting up', body: 'We couldn’t confirm the setup cost. Keep Assert installed and try again on this phone.' },
  existing: { title: 'You already have a digital ID', body: 'Use the ID on this phone to get your passport certificate. There’s no new setup cost.' },
  history: { title: 'Check your earlier ID', body: 'We couldn’t check your saved ID. Keep this phone and check your old wallet or identity file before trying again.' },
  expired: { title: 'Your check expired', body: 'The service needs to check your passport again. You can send the same details again or come back later.' },
};
