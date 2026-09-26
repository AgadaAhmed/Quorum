import { renderHook, waitFor, act } from '@testing-library/react-native';

const mockLoad = jest.fn();
jest.mock('../../lib/catalog', () => ({
  loadCatalog: () => mockLoad(),
  peekCatalog: () => null,
}));

// jest.setup.js mocks this hook globally for avatar-rendering suites; test the real one here.
const { useCatalog } = jest.requireActual('../../hooks/useCatalog') as typeof import('../../hooks/useCatalog');

beforeEach(() => mockLoad.mockReset());

it('goes loading → ready with the loaded catalog', async () => {
  mockLoad.mockResolvedValue({ decorations: new Map(), stickers: [{ id: 's1' }] });
  const { result } = renderHook(() => useCatalog());
  expect(result.current.status).toBe('loading');
  await waitFor(() => expect(result.current.status).toBe('ready'));
  expect(result.current.stickers).toHaveLength(1);
});

it('reports error and recovers on retry', async () => {
  mockLoad.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ decorations: new Map(), stickers: [] });
  const { result } = renderHook(() => useCatalog());
  await waitFor(() => expect(result.current.status).toBe('error'));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.status).toBe('ready'));
});
