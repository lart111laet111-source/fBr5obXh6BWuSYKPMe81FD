import { Client, type Room } from 'colyseus.js';
import { createClient } from '@seaverse/dataservice';
import { gameDefinition } from './gameDefinition';
import { ROOM_GAME_PUBLIC_SERVER_URL } from './roomConfig';
import type {
  ActionAck,
  CreateRoomOptions,
  DismissRoomResult,
  LatencyUpdate,
  PlayerIdentity,
  ReservationResult,
  RoomListResult,
  RoomSnapshot,
  RuntimeEvent,
  Unsubscribe,
} from './roomTypes';

export const ROOM_GATEWAY_TEMPLATE_VERSION = 'room-game-gateway.v1';
const DEFAULT_LATENCY_PROBE_INTERVAL_MS = 3000;
const MAX_PENDING_PINGS = 8;

const pageUserId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
let runtimeContextPromise: Promise<RuntimeContext> | null = null;

function normalizeEndpoint(endpoint: string | undefined) {
  const raw = endpoint?.trim() || ROOM_GAME_PUBLIC_SERVER_URL;
  return raw.replace(/\/+$/, '');
}

function websocketEndpoint(endpoint: string) {
  return endpoint.replace(/^http/i, 'ws');
}

function randomPlayerName(prefix = 'Player') {
  return `${prefix} ${Math.floor(1000 + Math.random() * 9000)}`;
}

export function createPagePlayer(name = randomPlayerName()): PlayerIdentity {
  return { userId: pageUserId, name };
}

function withRuntimeUserId(player: PlayerIdentity, userId: string): PlayerIdentity {
  return { ...player, userId };
}

export type RuntimeContext = {
  appId: string;
  gameId: string;
  userId: string;
};

export async function resolveRuntimeContext(): Promise<RuntimeContext> {
  if (!runtimeContextPromise) {
    runtimeContextPromise = (async () => {
      try {
        const dataClient = await createClient({ options: { tokenFetchTimeout: 1500 } });
        if (!dataClient.appId) {
          throw new Error('Missing appId from Seaverse runtime');
        }
        return {
          appId: dataClient.appId,
          gameId: dataClient.appId,
          userId: dataClient.userId || pageUserId,
        };
      } catch (error) {
        runtimeContextPromise = null;
        throw new Error(
          `Room game requires appId from the Seaverse iframe runtime: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    })();
  }
  return runtimeContextPromise;
}

export function getSnapshotState(snapshot: RoomSnapshot | null | undefined) {
  return snapshot?.dynamicState || snapshot?.state || {};
}

export function getPublicState(snapshot: RoomSnapshot | null | undefined) {
  const state = getSnapshotState(snapshot);
  return {
    variables: state.variables || {},
    entities: state.entities || {},
    collections: state.collections || {},
    zones: state.zones || {},
    logs: state.logs || [],
  };
}

export function getPrivateState(snapshot: RoomSnapshot | null | undefined, playerId = snapshot?.playerId) {
  const privateState = getSnapshotState(snapshot).private || {};
  return playerId ? privateState[playerId] : undefined;
}

export function getPrivateHand(snapshot: RoomSnapshot | null | undefined, playerId = snapshot?.playerId, handKey = 'hand') {
  const privateState = getPrivateState(snapshot, playerId);
  if (!privateState || typeof privateState !== 'object' || Array.isArray(privateState)) return [];
  const hand = (privateState as Record<string, unknown>)[handKey];
  return Array.isArray(hand) ? hand : [];
}

export function getCollection(snapshot: RoomSnapshot | null | undefined, name: string) {
  const collection = getSnapshotState(snapshot).collections?.[name];
  return Array.isArray(collection) ? collection : [];
}

export function sendGameAction(gateway: Pick<RoomGateway, 'sendAction'>, actionType: string, payload?: unknown) {
  gateway.sendAction(actionType, payload);
}

export class RoomGateway {
  private clientSeq = 0;
  private pingSeq = 0;
  private pingTimer?: ReturnType<typeof setInterval>;
  private room?: Room;
  private roomId = '';
  private readonly endpoint: string;
  private readonly pendingPings = new Map<number, number>();
  private readonly snapshotListeners = new Set<(snapshot: RoomSnapshot) => void>();
  private readonly eventListeners = new Set<(event: RuntimeEvent) => void>();
  private readonly ackListeners = new Set<(ack: ActionAck) => void>();
  private readonly latencyListeners = new Set<(update: LatencyUpdate) => void>();
  private readonly leaveListeners = new Set<(code?: number) => void>();
  private leaving = false;

  constructor(endpoint = ROOM_GAME_PUBLIC_SERVER_URL) {
    this.endpoint = normalizeEndpoint(endpoint);
  }

  getEndpoint() {
    return this.endpoint;
  }

  getRoomId() {
    return this.roomId;
  }

  isConnected() {
    return Boolean(this.room);
  }

  async listRooms(): Promise<RoomListResult> {
    const context = await resolveRuntimeContext();
    const response = await fetch(`${this.endpoint}/api/rooms?gameId=${encodeURIComponent(context.gameId)}`);
    if (!response.ok) throw new Error(await response.text());
    return response.json() as Promise<RoomListResult>;
  }

  async createRoom(options: CreateRoomOptions) {
    const context = await resolveRuntimeContext();
    const player = withRuntimeUserId(options.player, context.userId);
    const response = await fetch(`${this.endpoint}/api/rooms`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        definition: gameDefinition,
        gameId: context.gameId,
        ownerId: player.userId,
        roomConfig: options.roomConfig,
        joinOptions: player,
      }),
    });
    if (!response.ok) throw new Error(await response.text());
    const created = (await response.json()) as ReservationResult;
    await this.consumeReservation(created.reservation, created.roomId);
    return created;
  }

  async joinRoom(roomId: string, player: PlayerIdentity) {
    const context = await resolveRuntimeContext();
    const targetRoomId = roomId.trim();
    if (!targetRoomId) throw new Error('Room ID is required');
    const runtimePlayer = withRuntimeUserId(player, context.userId);
    const response = await fetch(`${this.endpoint}/api/rooms/${encodeURIComponent(targetRoomId)}/join`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gameId: context.gameId, joinOptions: runtimePlayer }),
    });
    if (!response.ok) throw new Error(await response.text());
    const joined = (await response.json()) as ReservationResult;
    await this.consumeReservation(joined.reservation, joined.roomId || targetRoomId);
    return joined;
  }

  async dismissRoom(roomId = this.roomId): Promise<DismissRoomResult> {
    const context = await resolveRuntimeContext();
    const targetRoomId = roomId.trim();
    if (!targetRoomId) throw new Error('Room ID is required');
    const response = await fetch(
      `${this.endpoint}/api/rooms/${encodeURIComponent(targetRoomId)}?gameId=${encodeURIComponent(context.gameId)}`,
      { method: 'DELETE' },
    );
    if (!response.ok) throw new Error(await response.text());
    if (targetRoomId === this.roomId) this.clearConnection();
    return { roomId: targetRoomId, dismissed: true };
  }

  sendAction(actionType: string, payload?: unknown) {
    if (!this.room) throw new Error('room is not connected');
    this.room.send('action', {
      actionType,
      payload,
      clientSeq: ++this.clientSeq,
      timestamp: Date.now(),
    });
  }

  requestSnapshot() {
    if (this.room) this.room.send('getSnapshot', {});
  }

  requestLatencySample() {
    this.sendPing();
  }

  async leaveRoom() {
    const leaving = this.room;
    if (!leaving || this.leaving) {
      this.clearConnection();
      return;
    }
    this.leaving = true;
    try {
      await leaving.leave(true);
    } finally {
      if (this.room === leaving) this.clearConnection();
      this.leaving = false;
    }
  }

  subscribeSnapshot(listener: (snapshot: RoomSnapshot) => void): Unsubscribe {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  }

  subscribeEvent(listener: (event: RuntimeEvent) => void): Unsubscribe {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  subscribeAck(listener: (ack: ActionAck) => void): Unsubscribe {
    this.ackListeners.add(listener);
    return () => this.ackListeners.delete(listener);
  }

  subscribeLatency(listener: (update: LatencyUpdate) => void): Unsubscribe {
    this.latencyListeners.add(listener);
    return () => this.latencyListeners.delete(listener);
  }

  subscribeLeave(listener: (code?: number) => void): Unsubscribe {
    this.leaveListeners.add(listener);
    return () => this.leaveListeners.delete(listener);
  }

  private async consumeReservation(reservation: unknown, roomId: string) {
    const previous = this.room;
    if (previous) await previous.leave(true);
    if (this.room === previous) this.clearConnection();

    const client = new Client(websocketEndpoint(this.endpoint));
    const joinedRoom = await client.consumeSeatReservation(reservation as never);
    this.room = joinedRoom;
    this.roomId = roomId;

    joinedRoom.onMessage('snapshot', (snapshot) => this.notifySnapshot(snapshot as RoomSnapshot));
    joinedRoom.onMessage('event', (event) => this.notifyEvent(event as RuntimeEvent));
    joinedRoom.onMessage('accepted', (ack) => this.notifyAck(ack as ActionAck));
    joinedRoom.onMessage('rejected', (ack) => this.notifyAck(ack as ActionAck));
    joinedRoom.onMessage('pong', (message) => this.handlePong(message as { seq?: number; clientTime?: number; serverTime?: number }));
    joinedRoom.onStateChange((state) => this.notifySnapshot(state as RoomSnapshot));
    joinedRoom.onLeave((code) => {
      if (this.room !== joinedRoom) return;
      this.clearConnection();
      this.leaving = false;
      this.notifyLeave(code);
    });
    this.requestSnapshot();
    this.startLatencyProbe();
  }

  private clearConnection() {
    this.stopLatencyProbe();
    this.room = undefined;
    this.roomId = '';
    this.clientSeq = 0;
  }

  private startLatencyProbe() {
    this.stopLatencyProbe();
    this.sendPing();
    this.pingTimer = setInterval(() => this.sendPing(), DEFAULT_LATENCY_PROBE_INTERVAL_MS);
  }

  private stopLatencyProbe() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = undefined;
    this.pendingPings.clear();
  }

  private sendPing() {
    if (!this.room) return;
    const seq = ++this.pingSeq;
    const clientTime = Date.now();
    this.pendingPings.set(seq, clientTime);
    if (this.pendingPings.size > MAX_PENDING_PINGS) {
      const oldestSeq = this.pendingPings.keys().next().value;
      if (typeof oldestSeq === 'number') this.pendingPings.delete(oldestSeq);
    }
    this.room.send('ping', { seq, clientTime });
  }

  private handlePong(message: { seq?: number; clientTime?: number; serverTime?: number }) {
    const seq = Number(message?.seq || 0);
    const sentAt = this.pendingPings.get(seq);
    if (!sentAt) return;
    this.pendingPings.delete(seq);
    const sampledAt = Date.now();
    this.notifyLatency({
      latencyMs: Math.max(0, sampledAt - sentAt),
      seq,
      clientTime: Number(message?.clientTime || sentAt),
      serverTime: typeof message?.serverTime === 'number' ? message.serverTime : undefined,
      sampledAt,
    });
  }

  private notifySnapshot(snapshot: RoomSnapshot) {
    for (const listener of this.snapshotListeners) listener(snapshot);
  }

  private notifyEvent(event: RuntimeEvent) {
    for (const listener of this.eventListeners) listener(event);
  }

  private notifyAck(ack: ActionAck) {
    for (const listener of this.ackListeners) listener(ack);
  }

  private notifyLatency(update: LatencyUpdate) {
    for (const listener of this.latencyListeners) listener(update);
  }

  private notifyLeave(code?: number) {
    for (const listener of this.leaveListeners) listener(code);
  }
}
