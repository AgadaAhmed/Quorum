jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: new Map(), stickers: [], retry: jest.fn() }),
}));
jest.mock('../../lib/peopleCache', () => ({
  usePeople: (uids: string[]) => Object.fromEntries(uids.map((u) => [u, { name: u.toUpperCase() }])),
}));

import React from 'react';
import { render, screen } from '@testing-library/react-native';
import AvatarStack from '../../components/AvatarStack';

describe('AvatarStack', () => {
  it('shows up to max faces and a +N chip', () => {
    render(<AvatarStack uids={['a', 'b', 'c', 'd', 'e', 'f']} max={4} />);
    expect(screen.getByText('+2')).toBeOnTheScreen();
    expect(screen.queryByText('+3')).toBeNull();
  });
  it('renders nothing for an empty list', () => {
    const { toJSON } = render(<AvatarStack uids={[]} />);
    expect(toJSON()).toBeNull();
  });
  it('labels the group for screen readers', () => {
    render(<AvatarStack uids={['a', 'b']} />);
    expect(screen.getByLabelText('A, B')).toBeOnTheScreen();
  });
});
