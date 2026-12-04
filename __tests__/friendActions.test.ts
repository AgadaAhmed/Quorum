// Keep the module import side-effect-free: stub the Firebase app + SDK (whose
// ESM Jest doesn't transform). We only exercise the pure canSendFriendRequest.
jest.mock('../lib/firebase', () => ({ db: {}, functions: {} }));
jest.mock('firebase/firestore', () => ({
  arrayRemove: jest.fn(),
  arrayUnion: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  writeBatch: jest.fn(),
}));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));

import { canSendFriendRequest } from '../lib/friendActions';

const ME = 'me';

describe('canSendFriendRequest', () => {
  it('offers the button for a stranger in the plan', () => {
    expect(canSendFriendRequest('stranger', ME, [], new Set())).toBe(true);
  });

  it('never offers it for yourself', () => {
    expect(canSendFriendRequest(ME, ME, [], new Set())).toBe(false);
  });

  it('does not offer it for an existing friend', () => {
    expect(canSendFriendRequest('bff', ME, ['bff'], new Set())).toBe(false);
  });

  it('does not offer it once a request was sent this session', () => {
    expect(canSendFriendRequest('stranger', ME, [], new Set(['stranger']))).toBe(false);
  });

  it('is false for an empty target id', () => {
    expect(canSendFriendRequest('', ME, [], new Set())).toBe(false);
  });
});
