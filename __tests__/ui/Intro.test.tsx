import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import Intro from '../../components/Intro';

describe('Intro', () => {
  it('is a single welcome screen with the app logo', () => {
    render(<Intro visible onDone={jest.fn()} />);
    expect(screen.getByText('Plans that actually happen')).toBeOnTheScreen();
    expect(screen.getByLabelText('Quorum')).toBeOnTheScreen();
  });

  it('finishes on Get started', () => {
    const onDone = jest.fn();
    render(<Intro visible onDone={onDone} />);
    fireEvent.press(screen.getByText('Get started'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
