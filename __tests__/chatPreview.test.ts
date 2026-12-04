import { previewOf } from '../lib/chatPreview';

it('describes each message type for the room list', () => {
  expect(previewOf({ type: 'gif' })).toBe('GIF');
  expect(previewOf({ type: 'image' })).toBe('Photo');
  expect(previewOf({ type: 'sticker' })).toBe('Sticker');
  expect(previewOf({ type: 'place', place: { name: 'Café' } })).toBe('Café');
  expect(previewOf({ type: 'place', place: null })).toBe('Place');
  expect(previewOf({ type: 'location' })).toBe('Location');
  expect(previewOf({ type: 'text', text: 'hi' })).toBe('hi');
});
