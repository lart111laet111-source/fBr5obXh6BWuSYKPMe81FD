import { RoomGateway, createPagePlayer, resolveRuntimeContext } from './RoomGateway';
import type {
  ActionAck,
  CreateRoomOptions,
  LatencyUpdate,
  PlayerIdentity,
  RoomSnapshot,
  RoomSummary,
  RuntimeEvent,
  Unsubscribe,
} from './roomTypes';

export type RoomGameStoreState = {
  player: PlayerIdentity;
  roomId: string;
  snapshot: RoomSnapshot | null;
  rooms: RoomSummary[];
  events: RuntimeEvent[];
  lastAck: ActionAck | null;
  lastLatency: LatencyUpdate | null;
  latencyMs: number | null;
  error: string;
  busy: boolean;
  connected: boolean;
};

export type RoomGameStoreListener = (state: RoomGameStoreState) => void;

const LATENCY_BADGE_ID = 'seaverse-room-latency-badge';

function syncLatencyBadge(state: RoomGameStoreState) {
  if (typeof document === 'undefined') return;
  let badge = document.getElementById(LATENCY_BADGE_ID);
  if (!state.connected) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('div');
    badge.id = LATENCY_BADGE_ID;
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    Object.assign(badge.style, {
      position: 'fixed',
      top: '12px',
      right: '12px',
      zIndex: '2147483647',
      minWidth: '74px',
      padding: '6px 9px',
      borderRadius: '8px',
      background: 'rgba(17, 24, 39, 0.82)',
      color: '#ffffff',
      fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      fontSize: '12px',
      fontWeight: '700',
      lineHeight: '1',
      textAlign: 'center',
      pointerEvents: 'none',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
    });
    document.body.appendChild(badge);
  }
  badge.textContent = state.latencyMs == null ? '延迟 --ms' : `延迟 ${Math.round(state.latencyMs)}ms`;
}

export function createRoomGameStore(gateway = new RoomGateway(), player = createPagePlayer()) {
  let state: RoomGameStoreState = {
    player,
    roomId: '',
    snapshot: null,
    rooms: [],
    events: [],
    lastAck: null,
    lastLatency: null,
    latencyMs: null,
    error: '',
    busy: false,
    connected: false,
  };

  const listeners = new Set<RoomGameStoreListener>();
  const subscriptions: Unsubscribe[] = [
    gateway.subscribeSnapshot((snapshot) => {
      update({ snapshot, connected: gateway.isConnected(), roomId: gateway.getRoomId() });
    }),
    gateway.subscribeEvent((event) => {
      update({ events: [...state.events, event].slice(-100) });
    }),
    gateway.subscribeAck((lastAck) => {
      update({ lastAck, error: lastAck.type === 'rejected' ? lastAck.reason || 'Action rejected' : state.error });
    }),
    gateway.subscribeLatency((lastLatency) => {
      update({ lastLatency, latencyMs: lastLatency.latencyMs });
    }),
    gateway.subscribeLeave(() => {
      update({
        roomId: '',
        snapshot: null,
        lastAck: null,
        lastLatency: null,
        latencyMs: null,
        error: '',
        busy: false,
        connected: false,
      });
      void refreshRooms();
    }),
  ];

  void syncRuntimePlayer();

  function update(patch: Partial<RoomGameStoreState>) {
    state = { ...state, ...patch };
    syncLatencyBadge(state);
    for (const listener of listeners) listener(state);
  }

  async function runBusy<T>(operation: () => Promise<T>) {
    update({ busy: true, error: '' });
    try {
      return await operation();
    } catch (error) {
      update({ error: error instanceof Error ? error.message : String(error) });
      throw error;
    } finally {
      update({ busy: false, connected: gateway.isConnected(), roomId: gateway.getRoomId() });
    }
  }

  async function refreshRooms() {
    return runBusy(async () => {
      const result = await gateway.listRooms();
      update({ rooms: result.rooms || [] });
      return result.rooms || [];
    });
  }

  async function syncRuntimePlayer() {
    try {
      const context = await resolveRuntimeContext();
      if (context.userId && context.userId !== state.player.userId) {
        update({ player: { ...state.player, userId: context.userId } });
      }
    } catch {
      // Keep the page-local fallback identity when runtime context is unavailable.
    }
  }

  return {
    getState: () => state,
    subscribe(listener: RoomGameStoreListener): Unsubscribe {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    setPlayer(nextPlayer: PlayerIdentity) {
      update({ player: nextPlayer });
    },
    async createRoom(roomConfig?: CreateRoomOptions['roomConfig']) {
      return runBusy(async () => {
        await syncRuntimePlayer();
        const result = await gateway.createRoom({ player: state.player, roomConfig });
        update({ roomId: result.roomId, connected: true });
        return result;
      });
    },
    async joinRoom(roomId: string) {
      return runBusy(async () => {
        await syncRuntimePlayer();
        const targetRoomId = roomId.trim();
        if (!targetRoomId) throw new Error('请输入房间码');
        const result = await gateway.joinRoom(targetRoomId, state.player);
        update({ roomId: result.roomId || targetRoomId, connected: true });
        return result;
      });
    },
    async leaveRoom() {
      await gateway.leaveRoom();
    },
    async dismissRoom(roomId?: string) {
      return runBusy(async () => {
        const targetRoomId = (roomId || state.roomId).trim();
        if (!targetRoomId) throw new Error('请输入房间码');
        const result = await gateway.dismissRoom(targetRoomId);
        update({
          roomId: '',
          snapshot: null,
          lastAck: null,
          lastLatency: null,
          latencyMs: null,
          connected: false,
        });
        void refreshRooms();
        return result;
      });
    },
    sendAction(actionType: string, payload?: unknown) {
      gateway.sendAction(actionType, payload);
    },
    sendGameAction(actionType: string, payload?: unknown) {
      gateway.sendAction(actionType, payload);
    },
    readyGame(payload?: unknown) {
      gateway.sendAction('readyGame', payload);
    },
    cancelReady(payload?: unknown) {
      gateway.sendAction('cancelReady', payload);
    },
    requestLatencySample() {
      gateway.requestLatencySample();
    },
    refreshRooms,
    dispose() {
      for (const unsubscribe of subscriptions) unsubscribe();
      listeners.clear();
      if (typeof document !== 'undefined') document.getElementById(LATENCY_BADGE_ID)?.remove();
    },
  };
}

export type RoomGameStore = ReturnType<typeof createRoomGameStore>;

const roomGameStore = createRoomGameStore();

export function getRoomGameStore() {
  return roomGameStore;
}

export function useRoomGame() {
  return roomGameStore;
}
