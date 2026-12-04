import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import ContextSheet from '../../components/home/ContextSheet';
import { Plan } from '../../components/home/shared';

const plan: Plan = {
  id: 'p1',
  title: 'Game Night',
  description: '',
  date: '',
  location: '',
  votes: [],
  requiredVotes: 3,
  createdBy: 'creator1',
  status: 'pending',
};

function renderSheet(overrides: Record<string, unknown> = {}) {
  const handlers = {
    onClose: jest.fn(),
    onView: jest.fn(),
    onChat: jest.fn(),
    onPin: jest.fn(),
    onUnpin: jest.fn(),
    onArchive: jest.fn(),
    onUnarchive: jest.fn(),
    onDelete: jest.fn(),
    onLeave: jest.fn(),
  };
  render(
    <ContextSheet
      plan={plan}
      uid="creator1"
      isPinned={false}
      isArchived={false}
      {...handlers}
      {...overrides}
    />
  );
  return handlers;
}

describe('ContextSheet', () => {
  it('shows the plan title and core actions', () => {
    renderSheet();
    expect(screen.getByText('Game Night')).toBeOnTheScreen();
    expect(screen.getByText('View Plan')).toBeOnTheScreen();
    expect(screen.getByText('Open Chat')).toBeOnTheScreen();
    expect(screen.getByText('Pin to Top')).toBeOnTheScreen();
    expect(screen.getByText('Archive')).toBeOnTheScreen();
  });

  it('closes and opens the plan on View Plan', () => {
    const h = renderSheet();
    fireEvent.press(screen.getByText('View Plan'));
    expect(h.onClose).toHaveBeenCalled();
    expect(h.onView).toHaveBeenCalledWith('p1');
  });

  it('passes the plan id and title to chat', () => {
    const h = renderSheet();
    fireEvent.press(screen.getByText('Open Chat'));
    expect(h.onChat).toHaveBeenCalledWith('p1', 'Game Night');
  });

  it('flips pin/unpin and archive/restore labels with state', () => {
    renderSheet({ isPinned: true, isArchived: true });
    expect(screen.getByText('Unpin')).toBeOnTheScreen();
    expect(screen.getByText('Restore')).toBeOnTheScreen();
  });

  it('offers Delete to the creator and Leave to everyone else', () => {
    const h = renderSheet();
    fireEvent.press(screen.getByText('Delete Plan'));
    expect(h.onDelete).toHaveBeenCalledWith(plan);

    const h2 = renderSheet({ uid: 'someoneElse' });
    fireEvent.press(screen.getByText('Leave Plan'));
    expect(h2.onLeave).toHaveBeenCalledWith(plan);
  });

  it('shows in / out with your current answer ticked, when RSVPs are on', () => {
    renderSheet({ plan: { ...plan, votes: ['creator1'] }, onRsvp: jest.fn() });
    expect(screen.getByText("I'm in")).toBeOnTheScreen();
    expect(screen.getByText("Can't make it")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: "I'm in", selected: true })).toBeOnTheScreen();
  });

  it('offers Share Invite only when the plan has an invite code', () => {
    renderSheet({ onShare: jest.fn() });
    expect(screen.queryByText('Share Invite')).toBeNull();
    renderSheet({ plan: { ...plan, inviteCode: 'ABC123' }, onShare: jest.fn() });
    expect(screen.getByText('Share Invite')).toBeOnTheScreen();
  });

  it('discover mode shows Join, View and Share only', () => {
    const onJoin = jest.fn();
    render(
      <ContextSheet mode="discover" plan={plan} uid="me" joined={false}
        onClose={jest.fn()} onView={jest.fn()} onShare={jest.fn()} onJoin={onJoin} />
    );
    expect(screen.getByText('Share')).toBeOnTheScreen();
    expect(screen.queryByText('Delete Plan')).toBeNull();
    fireEvent.press(screen.getByText('Join'));
    expect(onJoin).toHaveBeenCalledWith(plan);
  });

  it('renders nothing when no plan is selected', () => {
    renderSheet({ plan: null });
    expect(screen.queryByText('View Plan')).toBeNull();
  });
});
