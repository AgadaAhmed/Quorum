import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';

const mk = (id: string, pack: string) => ({
  id, name: id, pack, order: 1, active: true, url: `https://x/${id}.webp`, stillUrl: `https://x/${id}-s.webp`,
});
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({
    status: 'ready', decorations: new Map(), retry: jest.fn(),
    stickers: [mk('toy-wave', 'toy'), mk('pixel-heart', 'pixel')],
  }),
}));

import StickerPicker from '../../components/StickerPicker';
import StickerMessage from '../../components/chat/StickerMessage';

it('picks a sticker from another pack', () => {
  const onSelect = jest.fn();
  render(<StickerPicker visible onSelect={onSelect} onClose={jest.fn()} />);
  expect(screen.getByLabelText('Sticker toy-wave')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Pixel'));
  fireEvent.press(screen.getByLabelText('Sticker pixel-heart'));
  expect(onSelect).toHaveBeenCalledWith({
    id: 'pixel-heart', url: 'https://x/pixel-heart.webp', stillUrl: 'https://x/pixel-heart-s.webp',
  });
});

it('renders a sticker, and a placeholder if the image fails', () => {
  render(<StickerMessage sticker={{ id: 's', url: 'https://x/s.webp', stillUrl: 'https://x/s-s.webp' }} />);
  const img = screen.getByLabelText('Sticker');
  fireEvent(img, 'error', { nativeEvent: { error: 'failed' } });
  expect(screen.getByText('Sticker unavailable')).toBeOnTheScreen();
});
