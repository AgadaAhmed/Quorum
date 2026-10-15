// The top-right pfp (Map, Social, Discover, Activity): a decorated, animated
// avatar must sit centred in its ring with the frame drawn around it — not
// clipped and pushed off-centre by the button.
const mockDecorations = new Map([
  ['party-hearts', {
    id: 'party-hearts', name: 'Hearts', pack: 'party', order: 1, active: true,
    url: 'https://x/hearts.webp', stillUrl: 'https://x/hearts-still.webp',
  }],
]);
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: mockDecorations, stickers: [], retry: jest.fn() }),
}));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../../lib/firebase', () => ({ auth: { currentUser: { uid: 'me', displayName: 'Me' } }, db: {} }));
jest.mock('firebase/auth', () => ({ onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => { cb({ uid: 'me' }); return () => {}; } }));
jest.mock('firebase/firestore', () => ({
  doc: () => ({}),
  onSnapshot: (_ref: unknown, cb: (s: unknown) => void) => {
    cb({ data: () => ({ displayName: 'Me', avatarGifUrl: 'https://x/sans.gif', avatarStillUrl: 'https://x/sans.jpg', decorationId: 'party-hearts' }) });
    return () => {};
  },
}));

import React from 'react';
import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import ProfileAvatarButton from '../../components/ProfileAvatarButton';

describe('ProfileAvatarButton', () => {
  it('draws the decoration around the pfp instead of clipping it', () => {
    render(<ProfileAvatarButton />);
    expect(screen.getByTestId('avatar-decoration')).toBeOnTheScreen();
    const button = StyleSheet.flatten(screen.getByLabelText('Open profile').props.style);
    expect(button.overflow).not.toBe('hidden');
  });

  it('fills the space inside the ring, so the photo is centred', () => {
    render(<ProfileAvatarButton />);
    const box = StyleSheet.flatten(screen.getByTestId('avatar-box').props.style);
    expect(box.width).toBe('100%');
    expect(box.height).toBe('100%');
  });
});
