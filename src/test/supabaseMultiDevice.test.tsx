import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { isForbiddenServiceKey } from '../lib/supabaseClient';
import { createDemoSampleDataset, DEFAULT_SCORING_RULES } from '../data/demoSample';
import { DEMO_STORAGE_KEY } from '../services/repository';

// Shared in-memory Supabase Postgres + Realtime broadcast bus to simulate two devices
type Row = Record<string, unknown>;
type Listener = {
  table: string;
  filter?: string;
  cb: (payload: {
    eventType: 'INSERT' | 'UPDATE' | 'DELETE';
    new: Row;
    old: Row;
  }) => void;
};

const dbState = vi.hoisted(() => ({
  tables: {
    teams: [] as Row[],
    profiles: [] as Row[],
    players: [] as Row[],
    matches: [] as Row[],
    match_players: [] as Row[],
    match_events: [] as Row[],
    match_availability: [] as Row[],
    motm_votes: [] as Row[],
    potm_votes: [] as Row[],
    announcements: [] as Row[],
    activities: [] as Row[],
  } as Record<string, Row[]>,
  listeners: new Set<Listener>(),
  currentUserId: 'user-admin-1',
}));

function matchesFilter(row: Row, filter?: string): boolean {
  if (!filter) return true;
  const [col, expr] = filter.split('=');
  if (!expr?.startsWith('eq.')) return true;
  const expected = expr.slice(3);
  return String(row[col]) === expected;
}

function broadcast(
  table: string,
  eventType: 'INSERT' | 'UPDATE' | 'DELETE',
  newRow: Row,
  oldRow: Row,
) {
  for (const listener of dbState.listeners) {
    if (listener.table !== table) continue;
    const target = eventType === 'DELETE' ? oldRow : newRow;
    if (!matchesFilter(target, listener.filter)) continue;
    listener.cb({ eventType, new: newRow, old: oldRow });
  }
}

function makeQueryBuilder(table: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let pendingOp: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  let payloadRows: Row[] = [];
  let updatePatch: Row = {};
  let singleMode = false;

  const exec = async () => {
    const rows = dbState.tables[table] ?? [];
    if (pendingOp === 'select') {
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (singleMode) {
        return { data: matched[0] ?? null, error: matched[0] ? null : { message: 'Not found' } };
      }
      return { data: matched, error: null };
    }

    if (pendingOp === 'insert') {
      const now = new Date().toISOString();
      const inserted = payloadRows.map((p) => ({
        id: p.id ?? crypto.randomUUID(),
        created_at: p.created_at ?? now,
        updated_at: p.updated_at ?? now,
        ...p,
      }));
      dbState.tables[table] = [...rows, ...inserted];
      for (const row of inserted) {
        broadcast(table, 'INSERT', row, {});
      }
      return {
        data: singleMode ? inserted[0] : inserted,
        error: null,
      };
    }

    if (pendingOp === 'upsert') {
      const now = new Date().toISOString();
      const upserted: Row[] = [];
      for (const item of payloadRows) {
        const nextRow = { id: item.id ?? crypto.randomUUID(), updated_at: now, ...item };
        dbState.tables[table] = [...(dbState.tables[table] ?? []), nextRow];
        upserted.push(nextRow);
        broadcast(table, 'INSERT', nextRow, {});
      }
      return { data: singleMode ? upserted[0] : upserted, error: null };
    }

    if (pendingOp === 'update') {
      const updated: Row[] = [];
      dbState.tables[table] = rows.map((r) => {
        if (!filters.every((f) => f(r))) return r;
        const nextRow = { ...r, ...updatePatch, updated_at: new Date().toISOString() };
        updated.push(nextRow);
        broadcast(table, 'UPDATE', nextRow, r);
        return nextRow;
      });
      return { data: singleMode ? updated[0] : updated, error: null };
    }

    if (pendingOp === 'delete') {
      const kept: Row[] = [];
      const removed: Row[] = [];
      for (const r of rows) {
        if (filters.every((f) => f(r))) removed.push(r);
        else kept.push(r);
      }
      dbState.tables[table] = kept;
      for (const r of removed) {
        // Simulate ON DELETE SET NULL on match_players & match_events when a player is deleted
        if (table === 'players') {
          dbState.tables.match_players = dbState.tables.match_players.map((mp) =>
            mp.player_id === r.id ? { ...mp, player_id: null } : mp,
          );
          dbState.tables.match_events = dbState.tables.match_events.map((me) =>
            me.player_id === r.id ? { ...me, player_id: null } : me,
          );
        }
        broadcast(table, 'DELETE', {}, r);
      }
      return { data: removed, error: null };
    }

    return { data: [], error: null };
  };

  const builder: Record<string, unknown> = {
    select: () => builder,
    insert: (val: Row | Row[]) => {
      pendingOp = 'insert';
      payloadRows = Array.isArray(val) ? val : [val];
      return builder;
    },
    upsert: (val: Row | Row[]) => {
      pendingOp = 'upsert';
      payloadRows = Array.isArray(val) ? val : [val];
      return builder;
    },
    update: (patch: Row) => {
      pendingOp = 'update';
      updatePatch = patch;
      return builder;
    },
    delete: () => {
      pendingOp = 'delete';
      return builder;
    },
    eq: (col: string, val: unknown) => {
      filters.push((r) => r[col] === val);
      return builder;
    },
    in: (col: string, vals: unknown[]) => {
      filters.push((r) => vals.includes(r[col]));
      return builder;
    },
    order: () => builder,
    limit: () => builder,
    single: () => {
      singleMode = true;
      return builder;
    },
    then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
      exec().then(resolve, reject),
  };

  return builder;
}

vi.mock('../lib/supabaseClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/supabaseClient')>();
  return {
    ...actual,
    isSupabaseConfigured: true,
    supabaseConfigError: null,
    supabase: {
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: dbState.currentUserId } } },
        }),
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: () => {} } },
        }),
        signInWithPassword: async () => ({ error: null }),
        signUp: async () => ({ error: null }),
        signOut: async () => ({ error: null }),
      },
      from: (table: string) => makeQueryBuilder(table),
      rpc: async () => ({ data: null, error: { message: 'RPC mocked out' } }),
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.example/${p}` } }),
        }),
      },
      channel: () => {
        const channelListeners: Listener[] = [];
        const channelObj = {
          on: (
            _type: string,
            opts: { table: string; filter?: string },
            cb: Listener['cb'],
          ) => {
            const l: Listener = { table: opts.table, filter: opts.filter, cb };
            channelListeners.push(l);
            dbState.listeners.add(l);
            return channelObj;
          },
          subscribe: (statusCb?: (status: string) => void) => {
            statusCb?.('SUBSCRIBED');
            return channelObj;
          },
          _listeners: channelListeners,
        };
        return channelObj;
      },
      removeChannel: async (ch: { _listeners?: Listener[] }) => {
        for (const l of ch._listeners ?? []) {
          dbState.listeners.delete(l);
        }
      },
    },
  };
});

import { ClubProvider, useClub } from '../context/ClubContext';
import { PlayersPage } from '../pages/PlayersPage';
import { HistoryPage } from '../pages/HistoryPage';

const ConnectionProbe: React.FC = () => {
  const { connectionState, migrateLocalStorageToCloud, localMigrationInfo } = useClub();
  return (
    <div>
      <span data-testid="conn-state">{connectionState}</span>
      <span data-testid="local-count">{localMigrationInfo.playerCount}</span>
      <button type="button" onClick={() => void migrateLocalStorageToCloud()}>
        Run Migration
      </button>
    </div>
  );
};

describe('Supabase Security & Multi-Device Realtime Sync', () => {
  const teamId = '11111111-1111-4111-8111-111111111111';
  const adminId = 'user-admin-1';
  const playerUserId = 'user-player-2';

  beforeEach(() => {
    localStorage.clear();
    dbState.listeners.clear();
    dbState.currentUserId = adminId;
    const now = new Date().toISOString();
    dbState.tables = {
      teams: [
        {
          id: teamId,
          name: 'Cloud Turf FC',
          slug: 'cloud-turf-fc',
          workspace_code: 'TURF2026',
          logo_url: null,
          primary_color: '#10B981',
          accent_color: '#38BDF8',
          description: 'Shared cloud squad',
          scoring_rules: { ...DEFAULT_SCORING_RULES },
          created_at: now,
          updated_at: now,
        },
      ],
      profiles: [
        {
          id: adminId,
          team_id: teamId,
          email: 'admin@club.test',
          full_name: 'Club Admin',
          role: 'admin',
          linked_player_id: null,
          created_at: now,
          updated_at: now,
        },
        {
          id: playerUserId,
          team_id: teamId,
          email: 'member@club.test',
          full_name: 'Squad Member',
          role: 'player',
          linked_player_id: null,
          created_at: now,
          updated_at: now,
        },
      ],
      players: [],
      matches: [],
      match_players: [],
      match_events: [],
      match_availability: [],
      motm_votes: [],
      potm_votes: [],
      announcements: [],
      activities: [],
    };
  });

  it('rejects Supabase service_role or secret keys from frontend env config', () => {
    const fakeServiceJwt = `header.${btoa(JSON.stringify({ role: 'service_role' }))}.sig`;
    const fakeAnonJwt = `header.${btoa(JSON.stringify({ role: 'anon' }))}.sig`;

    expect(isForbiddenServiceKey(fakeServiceJwt)).toBe(true);
    expect(isForbiddenServiceKey('sb_secret_abc123')).toBe(true);
    expect(isForbiddenServiceKey(fakeAnonJwt)).toBe(false);
    expect(isForbiddenServiceKey('sb_publishable_xyz')).toBe(false);
  });

  it('syncs adding, editing, and deleting players across two separate devices in real time while preserving match history', async () => {
    const matchId = '22222222-2222-4222-8222-222222222222';
    const legacyPlayerId = '33333333-3333-4333-8333-333333333333';
    const now = new Date().toISOString();

    dbState.tables.players.push({
      id: legacyPlayerId,
      team_id: teamId,
      name: 'Historic Striker',
      avatar_url: null,
      preferred_position: 'FWD',
      secondary_positions: [],
      jersey_number: 9,
      playing_foot: 'Right',
      strengths: 'Finishing',
      weaknesses: '',
      notes: '',
      manual_rating: 8.0,
      status: 'active',
      joined_at: now,
      left_at: null,
      created_at: now,
      updated_at: now,
    });
    dbState.tables.matches.push({
      id: matchId,
      team_id: teamId,
      title: 'Shared Cloud Match',
      match_date: '2026-12-05',
      match_time: '20:00',
      venue: 'Main Turf',
      opponent_name: null,
      match_mode: 'internal_split',
      format_label: '5v5',
      team_a_name: 'Alpha',
      team_b_name: 'Bravo',
      team_a_size: 5,
      team_b_size: 5,
      team_a_formation: '1-2-1',
      team_b_formation: '1-2-1',
      team_a_score: 1,
      team_b_score: 0,
      duration_minutes: 60,
      elapsed_seconds: 3600,
      status: 'completed',
      notes: '',
      ai_report: null,
      created_by: adminId,
      created_at: now,
      updated_at: now,
    });
    dbState.tables.match_players.push({
      id: '44444444-4444-4444-8444-444444444444',
      match_id: matchId,
      player_id: legacyPlayerId,
      player_name_snapshot: 'Historic Striker',
      jersey_snapshot: 9,
      preferred_position_snapshot: 'FWD',
      side: 'A',
      role_slot: 'FWD',
      slot_index: 4,
      pitch_x: 50,
      pitch_y: 20,
      is_starter: true,
      attendance_status: 'present',
      match_rating: 8.5,
      minutes_played: 60,
      created_at: now,
    });

    // Mount Device A (Admin session)
    const deviceA = render(
      <MemoryRouter>
        <ClubProvider>
          <ConnectionProbe />
          <PlayersPage />
        </ClubProvider>
      </MemoryRouter>,
    );

    expect(await within(deviceA.container).findByText('Historic Striker')).toBeInTheDocument();
    expect(within(deviceA.container).getByTestId('conn-state')).toHaveTextContent('connected');

    // Mount Device B (Separate Player member session on a second device)
    dbState.currentUserId = playerUserId;
    const deviceB = render(
      <MemoryRouter>
        <ClubProvider>
          <ConnectionProbe />
          <PlayersPage />
          <HistoryPage />
        </ClubProvider>
      </MemoryRouter>,
    );

    expect(await within(deviceB.container).findAllByText('Historic Striker')).not.toHaveLength(0);
    // Access control check: Device B (player role) does not get Admin "Add Player" button
    expect(within(deviceB.container).queryByRole('button', { name: /Add Player/i })).not.toBeInTheDocument();

    // 1. ADD player on Device A -> appears automatically on Device B
    fireEvent.click(within(deviceA.container).getByRole('button', { name: /Add Player/i }));
    fireEvent.change(within(deviceA.container).getByPlaceholderText(/e\.g\. Kazi Mahir/i), {
      target: { value: 'Realtime Wingback' },
    });
    fireEvent.click(within(deviceA.container).getByRole('button', { name: /Add to Squad/i }));

    await waitFor(() => {
      expect(within(deviceB.container).getAllByText('Realtime Wingback').length).toBeGreaterThanOrEqual(1);
    });

    // 2. EDIT player on Device A -> updates automatically on Device B
    const editButtons = within(deviceA.container).getAllByTitle('Edit player');
    const targetEditBtn = editButtons[editButtons.length - 1];
    fireEvent.click(targetEditBtn);
    const nameInput = within(deviceA.container).getByDisplayValue('Realtime Wingback');
    fireEvent.change(nameInput, { target: { value: 'Realtime Wingback Pro' } });
    fireEvent.click(within(deviceA.container).getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(within(deviceB.container).getAllByText('Realtime Wingback Pro').length).toBeGreaterThanOrEqual(1);
    });

    // 3. DELETE player on Device A -> removed from Device B roster, while History snapshot stays intact!
    fireEvent.change(within(deviceA.container).getByPlaceholderText(/Search name, jersey/i), {
      target: { value: 'Historic Striker' },
    });
    fireEvent.click(within(deviceA.container).getByTitle(/Remove from roster/i));
    fireEvent.click(await within(deviceA.container).findByRole('button', { name: 'Remove From Roster' }));

    await waitFor(() => {
      expect(within(deviceA.container).queryByText('Historic Striker')).not.toBeInTheDocument();
    });

    // On Device B: Historic Striker's snapshot remains preserved in HistoryPage (`Historic Striker (Former)`)
    await waitFor(() => {
      expect(within(deviceB.container).getByText(/\(Former\)/i)).toBeInTheDocument();
    });

    deviceA.unmount();
    deviceB.unmount();
  });

  it('safely migrates existing localStorage data to Supabase without duplicates or data loss', async () => {
    const sample = createDemoSampleDataset();
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(sample));

    const view = render(
      <MemoryRouter>
        <ClubProvider>
          <ConnectionProbe />
        </ClubProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(within(view.container).getByTestId('conn-state')).toHaveTextContent('connected');
    });
    expect(within(view.container).getByTestId('local-count')).toHaveTextContent(
      String(sample.players.length),
    );

    fireEvent.click(within(view.container).getByRole('button', { name: /Run Migration/i }));

    await waitFor(() => {
      expect(dbState.tables.players).toHaveLength(sample.players.length);
      expect(dbState.tables.matches).toHaveLength(sample.matches.length);
      expect(dbState.tables.match_events).toHaveLength(sample.matchEvents.length);
    });

    // Re-running migration skips duplicates cleanly
    fireEvent.click(within(view.container).getByRole('button', { name: /Run Migration/i }));
    await waitFor(() => {
      expect(dbState.tables.players).toHaveLength(sample.players.length);
    });

    view.unmount();
  });
});
