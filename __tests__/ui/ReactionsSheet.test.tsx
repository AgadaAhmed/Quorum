jest.mock('../../hooks/useUsers', () => ({
  useUsers: () => ({
    me: { id: 'me', displayName: 'Me' },
    amina: { id: 'amina', displayName: 'Amina' },
    bo: { id: 'bo', displayName: 'Bo' },
  }),
}));
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: new Map(), stickers: [], banners: [], retry: jest.fn() }),
}));

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ReactionsSheet from '../../components/chat/ReactionsSheet';

const reactions = { love: ['amina', 'me'], fire: ['bo'], wow: [] };
const iconFor = () => 'heart' as const;

describe('ReactionsSheet', () => {
  it('lists everyone on All, you first, and counts every reaction', () => {
    render(
      <ReactionsSheet visible reactions={reactions} myUid="me" iconFor={iconFor} onRemoveMine={jest.fn()} onClose={jest.fn()} />,
    );
    expect(screen.getByText('All 3')).toBeOnTheScreen();
    const names = screen.getAllByText(/^(You|Amina|Bo)$/).map((n) => n.props.children);
    expect(names[0]).toBe('You');
    expect(names).toEqual(expect.arrayContaining(['Amina', 'Bo']));
  });

  it('opens on the tapped reaction and shows only those people', () => {
    render(
      <ReactionsSheet visible reactions={reactions} initialKey="fire" myUid="me" iconFor={iconFor} onRemoveMine={jest.fn()} onClose={jest.fn()} />,
    );
    expect(screen.getByText('Bo')).toBeOnTheScreen();
    expect(screen.queryByText('Amina')).toBeNull();
  });

  it('removes your reaction when you tap your own row', () => {
    const onRemoveMine = jest.fn();
    render(
      <ReactionsSheet visible reactions={reactions} initialKey="love" myUid="me" iconFor={iconFor} onRemoveMine={onRemoveMine} onClose={jest.fn()} />,
    );
    fireEvent.press(screen.getByLabelText('Your reaction. Tap to remove'));
    expect(onRemoveMine).toHaveBeenCalledWith('love');
  });

  it('opens a profile when you tap someone else', () => {
    const onPressPerson = jest.fn();
    render(
      <ReactionsSheet visible reactions={reactions} myUid="me" iconFor={iconFor} onRemoveMine={jest.fn()} onPressPerson={onPressPerson} onClose={jest.fn()} />,
    );
    fireEvent.press(screen.getByLabelText('Bo reacted'));
    expect(onPressPerson).toHaveBeenCalledWith('bo');
  });

  it('closes itself once the last reaction is gone', () => {
    const onClose = jest.fn();
    render(<ReactionsSheet visible reactions={{ love: [] }} myUid="me" iconFor={iconFor} onRemoveMine={jest.fn()} onClose={onClose} />);
    expect(onClose).toHaveBeenCalled();
  });
});
