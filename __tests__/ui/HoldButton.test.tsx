import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import HoldButton from '../../components/sos/HoldButton';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success' },
}));

describe('HoldButton', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('fires only after the full hold', () => {
    const onComplete = jest.fn();
    render(<HoldButton holdMs={10_000} label="SOS" onComplete={onComplete} testID="hold" />);
    fireEvent(screen.getByTestId('hold'), 'pressIn');
    act(() => { jest.advanceTimersByTime(3_000); });
    expect(screen.getByText('Hold 7')).toBeOnTheScreen();
    expect(onComplete).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(7_200); });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('does nothing if you let go early', () => {
    const onComplete = jest.fn();
    render(<HoldButton holdMs={10_000} label="SOS" onComplete={onComplete} testID="hold" />);
    fireEvent(screen.getByTestId('hold'), 'pressIn');
    act(() => { jest.advanceTimersByTime(9_000); });
    fireEvent(screen.getByTestId('hold'), 'pressOut');
    act(() => { jest.advanceTimersByTime(5_000); });
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByText('SOS')).toBeOnTheScreen();
  });

  it('ignores presses while disabled', () => {
    const onComplete = jest.fn();
    render(<HoldButton holdMs={1_000} label="SOS" onComplete={onComplete} disabled testID="hold" />);
    fireEvent(screen.getByTestId('hold'), 'pressIn');
    act(() => { jest.advanceTimersByTime(2_000); });
    expect(onComplete).not.toHaveBeenCalled();
  });
});
