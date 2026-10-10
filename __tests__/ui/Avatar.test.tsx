const mockDecorations = new Map([
  ['toy-kitty-ears', {
    id: 'toy-kitty-ears', name: 'Kitty Ears', pack: 'toy', order: 1, active: true,
    url: 'https://x/ears.webp', stillUrl: 'https://x/ears-still.webp',
  }],
]);
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: mockDecorations, stickers: [], retry: jest.fn() }),
}));

import React from 'react';
import { render, screen } from '@testing-library/react-native';
import Avatar from '../../components/Avatar';

describe('Avatar', () => {
  it('renders initials when there is no image', () => {
    render(<Avatar name="amina" testID="av" />);
    expect(screen.getByText('A')).toBeOnTheScreen();
    expect(screen.queryByTestId('av-image')).toBeNull();
  });

  it('renders an image when an uploaded url is provided', () => {
    render(<Avatar name="amina" uploadUrl="https://x/a.jpg" testID="av" />);
    expect(screen.getByTestId('av-image')).toBeOnTheScreen();
    expect(screen.queryByText('A')).toBeNull();
  });

  it('plays the gif by default (chats, lists, profiles) and uses the still only when asked', () => {
    const { rerender } = render(
      <Avatar name="amina" gifUrl="https://x/a.gif" stillUrl="https://x/a.jpg" testID="av" />
    );
    const gifSource = screen.getByTestId('av-image').props.source;
    expect(Array.isArray(gifSource) ? gifSource[0] : gifSource).toEqual({ uri: 'https://x/a.gif' });
    expect(screen.getByTestId('av-image').props.autoplay).toBe(true);

    rerender(
      <Avatar name="amina" gifUrl="https://x/a.gif" stillUrl="https://x/a.jpg" animated={false} testID="av" />
    );
    const stillSource = screen.getByTestId('av-image').props.source;
    expect(Array.isArray(stillSource) ? stillSource[0] : stillSource).toEqual({ uri: 'https://x/a.jpg' });
    expect(screen.getByTestId('av-image').props.autoplay).toBe(false);
  });

  it('overlays a known decoration: animated by default, still only when asked', () => {
    const { rerender } = render(<Avatar name="amina" decorationId="toy-kitty-ears" testID="av" />);
    const deco = screen.getByTestId('avatar-decoration');
    const src = Array.isArray(deco.props.source) ? deco.props.source[0] : deco.props.source;
    expect(src).toEqual({ uri: 'https://x/ears.webp' });
    expect(deco.props.autoplay).toBe(true);

    rerender(<Avatar name="amina" decorationId="toy-kitty-ears" animated={false} testID="av" />);
    const still = screen.getByTestId('avatar-decoration');
    const stillSrc = Array.isArray(still.props.source) ? still.props.source[0] : still.props.source;
    expect(stillSrc).toEqual({ uri: 'https://x/ears-still.webp' });
  });

  it('gives a decorated avatar its own box carrying the call-site size and margins', () => {
    render(
      <Avatar
        name="amina"
        uploadUrl="https://x/a.jpg"
        decorationId="toy-kitty-ears"
        imageStyle={{ width: 32, height: 32, borderRadius: 16, marginLeft: -8 }}
        testID="av"
      />
    );
    const face = screen.getByTestId('av-image');
    const faceStyle = Object.assign({}, ...[face.props.style].flat());
    expect(faceStyle).toMatchObject({ width: '100%', height: '100%', borderRadius: 16 });
    expect(faceStyle.marginLeft).toBeUndefined();
    const box = Object.assign({}, ...[screen.getByTestId('av-box').props.style].flat());
    expect(box).toMatchObject({ width: 32, height: 32, marginLeft: -8 });
  });

  it('renders no decoration for an unknown or missing id', () => {
    const { rerender } = render(<Avatar name="amina" decorationId="deleted-one" testID="av" />);
    expect(screen.queryByTestId('avatar-decoration')).toBeNull();
    rerender(<Avatar name="amina" decorationId={null} testID="av" />);
    expect(screen.queryByTestId('avatar-decoration')).toBeNull();
  });
});
