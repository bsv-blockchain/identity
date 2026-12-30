import { describe, expect, it } from 'vitest';
import { searchHelp, signInHelp } from './index';

describe('help with sign-ins outside Assert', () => {
  it.each(['account', 'accounts', 'app or website', 'sign in', 'login'])('finds the same explanation for "%s"', query => {
    expect(searchHelp(query)).toContainEqual([signInHelp.title, signInHelp.body, expect.any(String)]);
  });
});
