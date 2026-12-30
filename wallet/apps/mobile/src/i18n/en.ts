export const signInHelp = {
  title: 'Which apps and websites?',
  body: 'Think of any app or website where you used Assert to sign in or prove who you are. An account is your profile with that app or website. Assert doesn’t keep a list of them.\n\nIf you only set up your wallet, added a card or tried a practice example, you can skip this step.',
};

export const en = {
  help: 'How can we help?',
  search: 'Search for a topic',
  topics: [
    ['Why won’t the page scan?', 'Open the photo page in soft light. Fit the whole page in the frame and keep the two lines at the bottom clear. If the camera struggles, choose manual entry.', 'camera glare passport type code'],
    ['I can’t find the chip', 'Take off the case and close your passport. Move the top of an iPhone or the back of an Android phone slowly over the cover. Hold still when the phone finds the chip. Try the back cover too. On Android, check that NFC is on.', 'scan reading connection lost NFC'],
    ['What does my card prove?', 'Open the badge on your card. An issuer can check the signature on your passport data. That alone can’t tell if the chip is original or if the passport belongs to you. A card you sign yourself has no outside check.', 'verified signature checks face'],
    ['Where are my details stored?', 'Your cards live in this wallet. A saved identity file is a separate encrypted copy. Privacy lists what a verification service sees and what other people can see.', 'privacy backup photo delete'],
    [signInHelp.title, signInHelp.body, 'accounts sign-ins services login'],
    ['How do I move to another phone?', 'In Recovery, check all 24 words and open a recent identity file. Choose Move to a new phone. Keep your old phone until your cards work on the new one. If you used Assert to sign in anywhere, try those sign-ins too.', 'change transfer restore switch'],
    ['I lost my recovery words', 'If you can unlock this wallet, open Recovery and choose 24 recovery words. Keep them on paper. If you also lost access, a file alone can’t unlock the wallet. Practice contacts can’t recover it.', 'phrase forgotten lost key contact'],
    ['Who pays for my ID?', 'If a new digital ID needs a payment, the verification service has to cover it. If the app is still checking, keep this wallet and check again before starting over.', 'sponsor money fee pending cost'],
    ['How do I contact an issuer?', 'Open the card to check who issued it. Use the organisation’s official support channel to ask about a pause or replacement. Never give support your 24 words. A card you sign yourself has no outside issuer.', 'help report email revoked'],
    ['Can I share my age?', 'You can practise with a made-up request. The live check only confirms that the issuer has a card on record for the responding wallet and reports no pause. It doesn’t check anyone’s age.', 'age sharing QR proof'],
  ],
};
