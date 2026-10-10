import React from 'react';
import { Share } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';

const mockShowToast = jest.fn();
jest.mock('../../components/Toast', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(() =>
    Promise.resolve({ coords: { latitude: -26.1076, longitude: 28.0567, accuracy: 9 } })),
  Accuracy: { High: 4 },
}));

import SOSModal from '../../components/plan-detail/SOSModal';

const plan = { id: 'p1', title: 'Night Hike', location: 'Trailhead', date: 'Friday, July 18' };
const base = { visible: true, onClose: jest.fn(), plan, emergencyContact: null, onOpenSos: jest.fn() };

describe('SOSModal', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the current plan details', () => {
    render(<SOSModal {...base} />);
    expect(screen.getByText('Emergency SOS')).toBeOnTheScreen();
    expect(screen.getByText('Night Hike')).toBeOnTheScreen();
    expect(screen.getByText('Trailhead')).toBeOnTheScreen();
  });

  it('prompts to add an emergency contact when none is set', () => {
    render(<SOSModal {...base} />);
    expect(screen.getByText('No emergency contact set. Add one in your Profile.')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Call /)).toBeNull();
  });

  it('shows the emergency contact and a call button when set', () => {
    render(<SOSModal {...base} emergencyContact={{ name: 'Mo', phone: '+15551234' }} />);
    expect(screen.getByText('Mo')).toBeOnTheScreen();
    expect(screen.getByText('+15551234')).toBeOnTheScreen();
    expect(screen.getByLabelText('Call Mo')).toBeOnTheScreen();
  });

  it('shares your real GPS position, not the plan venue', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as any);
    render(<SOSModal {...base} plan={{ ...plan, location: '' }} />);
    fireEvent.press(screen.getByLabelText('Share my current location'));
    await waitFor(() => expect(share).toHaveBeenCalled());
    const msg = share.mock.calls[0][0].message as string;
    expect(msg).toContain('https://maps.google.com/?q=-26.107600,28.056700');
    expect(msg).toContain('±9 m');
  });

  it('opens the hold-to-SOS sheet', () => {
    const onOpenSos = jest.fn();
    render(<SOSModal {...base} onOpenSos={onOpenSos} />);
    fireEvent.press(screen.getByLabelText('Alert my SOS contacts'));
    expect(onOpenSos).toHaveBeenCalled();
  });

  it('calls onClose from the Close button', () => {
    const onClose = jest.fn();
    render(<SOSModal {...base} onClose={onClose} />);
    fireEvent.press(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});
