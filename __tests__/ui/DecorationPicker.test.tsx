import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';

const mk = (id: string, pack: string, order: number) => ({
  id, name: id, pack, order, active: true, url: `https://x/${id}.webp`, stillUrl: `https://x/${id}-s.webp`,
});
const mockDecorations = new Map([
  ['toy-ears', mk('toy-ears', 'toy', 1)],
  ['anime-halo', mk('anime-halo', 'anime', 1)],
]);
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: mockDecorations, stickers: [], retry: jest.fn() }),
}));

import DecorationPicker from '../../components/profile/DecorationPicker';

it('shows the first pack, switches packs, and picks', () => {
  const onPick = jest.fn();
  render(<DecorationPicker visible selectedId={null} avatar={{ name: 'amina' }} onPick={onPick} onClose={jest.fn()} />);
  expect(screen.getByLabelText('toy-ears')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Anime'));
  fireEvent.press(screen.getByLabelText('anime-halo'));
  fireEvent.press(screen.getByText('Use this'));
  expect(onPick).toHaveBeenCalledWith('anime-halo');
});

it('can choose no decoration', () => {
  const onPick = jest.fn();
  render(<DecorationPicker visible selectedId="toy-ears" avatar={{ name: 'amina' }} onPick={onPick} onClose={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('No decoration'));
  fireEvent.press(screen.getByText('Use this'));
  expect(onPick).toHaveBeenCalledWith(null);
});
