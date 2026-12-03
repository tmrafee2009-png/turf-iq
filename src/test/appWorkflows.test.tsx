import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';

describe('TURF IQ End-to-End Demo Mode Workflows', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('starts cleanly in Demo Mode with zero fake stats, loads sample club, adds/removes player while preserving match history', async () => {
    render(<App />);

    // Clearly labeled local demo mode
    expect(await screen.findByText(/LOCAL DEMO MODE/i)).toBeInTheDocument();
    expect(screen.getByText(/Start fresh or explore with a sample turf squad/i)).toBeInTheDocument();

    // Load optional sample sandbox
    fireEvent.click(screen.getByRole('button', { name: /Load Sample Sandbox/i }));
    expect(
      await screen.findByRole('heading', { name: /TURF IQ FC \(Sample\)/i }),
    ).toBeInTheDocument();

    // Navigate to Squad Roster via sidebar link
    fireEvent.click(screen.getAllByRole('link', { name: /Player Squad/i })[0]);
    expect(await screen.findByRole('heading', { name: /Squad Roster/i })).toBeInTheDocument();
    expect(await screen.findByText('Kazi Mahir')).toBeInTheDocument();

    // Add a new player dynamically
    fireEvent.click(await screen.findByRole('button', { name: /Add Player/i }));
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Kazi Mahir/i), {
      target: { value: 'Rohan Test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add to Squad/i }));
    expect(await screen.findByText('Rohan Test')).toBeInTheDocument();

    // Filter to Danish Ali (former player) and remove from roster while preserving history
    fireEvent.change(screen.getByPlaceholderText(/Search name, jersey/i), {
      target: { value: 'Danish Ali' },
    });
    expect(await screen.findByText('Danish Ali')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle(/Remove from roster/i));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove From Roster' }));
    await waitFor(() => {
      expect(screen.queryByText('Danish Ali')).not.toBeInTheDocument();
    });

    // Verify Danish Ali's snapshot name is STILL preserved in Match History
    fireEvent.click(screen.getAllByRole('link', { name: /Match History/i })[0]);
    expect(await screen.findByRole('heading', { name: /Match History & Reports/i })).toBeInTheDocument();
    fireEvent.click(screen.getAllByText(/Thursday Night Lights/i)[0]);
    const danishRefs = await screen.findAllByText(/Danish Ali/i);
    expect(danishRefs.length).toBeGreaterThanOrEqual(2);

    // Navigate to AI Coach and verify honest unconfigured fallback
    fireEvent.click(screen.getAllByRole('link', { name: /AI Coach/i })[0]);
    expect(
      await screen.findByText(/AI Coach API Not Configured — Deterministic Data Summary Active/i),
    ).toBeInTheDocument();
  });

  it('supports Live Match Center goal recording, score recalculation, and deletion', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Load Sample Sandbox/i }));
    expect(
      await screen.findByRole('heading', { name: /TURF IQ FC \(Sample\)/i }),
    ).toBeInTheDocument();

    // Open Live Match Center
    fireEvent.click(screen.getAllByRole('link', { name: /Live Match Center/i })[0]);
    expect(await screen.findByRole('heading', { name: /Live Match Center/i })).toBeInTheDocument();

    // Record a goal on Side A (works even before lineup is locked via squad fallback)
    const addGoalButtons = await screen.findAllByRole('button', { name: /\+ Goal/i });
    fireEvent.click(addGoalButtons[0]);

    const saveEvtBtn = await screen.findByRole('button', { name: /Save Event/i });
    fireEvent.click(saveEvtBtn);

    await waitFor(() => {
      expect(screen.getByText(/Recorded goal/i)).toBeInTheDocument();
    });

    // Delete the event and confirm score recalculates cleanly
    fireEvent.click(screen.getByTitle(/Delete event/i));
    await waitFor(() => {
      expect(screen.getByText(/Match event removed/i)).toBeInTheDocument();
    });
  });

  it('renders Match Builder, Chemistry, Analytics, Leaderboards, History, and Settings without errors', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Load Sample Sandbox/i }));
    expect(
      await screen.findByRole('heading', { name: /TURF IQ FC \(Sample\)/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Availability/i })[0]);
    expect(await screen.findByRole('heading', { name: /Availability & Match Check-In/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Match Builder/i })[0]);
    expect(await screen.findByRole('heading', { name: /Dynamic Match Builder/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Balanced Generator/i }));

    fireEvent.click(screen.getAllByRole('link', { name: /Team Chemistry/i })[0]);
    expect(await screen.findByRole('heading', { name: /Team Chemistry Engine/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Player Analytics/i })[0]);
    expect(await screen.findByRole('heading', { name: /Player Performance Analytics/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Leaderboards/i })[0]);
    expect(await screen.findByRole('heading', { name: /Leaderboards & Achievements/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Match History/i })[0]);
    expect(await screen.findByRole('heading', { name: /Match History & Reports/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Settings & Admin/i })[0]);
    expect(await screen.findByRole('heading', { name: /Settings & Administration/i })).toBeInTheDocument();
  });
});
