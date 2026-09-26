import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import Tutorial from '../../components/tutorial/Tutorial';

describe('Tutorial', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    act(() => jest.runOnlyPendingTimers());
    jest.useRealTimers();
  });

  it('opens on the welcome step', () => {
    render(<Tutorial visible onDone={jest.fn()} />);
    expect(screen.getByText('Plans that actually happen')).toBeOnTheScreen();
    expect(screen.getByText('Show me')).toBeOnTheScreen();
  });

  it('can be skipped', () => {
    const onDone = jest.fn();
    render(<Tutorial visible onDone={onDone} />);
    fireEvent.press(screen.getByLabelText('Skip tutorial'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('teaches voting, then locks Next on the swipe step until both swipes are tried', () => {
    render(<Tutorial visible onDone={jest.fn()} />);
    fireEvent.press(screen.getByText('Show me'));
    expect(screen.getByText('Say "I\'m In"')).toBeOnTheScreen();
    fireEvent.press(screen.getByText("I'm In"));
    expect(screen.getByText("Quorum reached. It's on.")).toBeOnTheScreen();

    fireEvent.press(screen.getByText('Next'));
    expect(screen.getByText('The hidden swipe')).toBeOnTheScreen();
    expect(screen.getByText('Try both swipes to continue')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });
});
