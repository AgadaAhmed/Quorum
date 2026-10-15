import { playlistName, playlistServiceOf } from '../lib/playlistCore';

describe('plan playlists', () => {
  it('knows the services we take', () => {
    expect(playlistServiceOf(' https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M ')).toBe('spotify');
    expect(playlistServiceOf('https://music.youtube.com/playlist?list=PL1')).toBe('youtube');
    expect(playlistServiceOf('https://youtu.be/x')).toBe('youtube');
    expect(playlistServiceOf('https://music.apple.com/za/playlist/x/pl.u-1')).toBe('apple');
    expect(playlistServiceOf('https://www.deezer.com/en/playlist/1')).toBe('deezer');
  });
  it('turns away everything else', () => {
    expect(playlistServiceOf('http://open.spotify.com/playlist/1')).toBeNull();
    expect(playlistServiceOf('https://open.spotify.com.evil.example/x')).toBeNull();
    expect(playlistServiceOf('https://evil.example/?open.spotify.com')).toBeNull();
    expect(playlistServiceOf('spotify')).toBeNull();
    expect(playlistServiceOf('')).toBeNull();
  });
  it('names it', () => {
    expect(playlistName({ title: 'Braai bangers', service: 'spotify' })).toBe('Braai bangers');
    expect(playlistName({ title: null, service: 'apple' })).toBe('Apple Music playlist');
  });
});
