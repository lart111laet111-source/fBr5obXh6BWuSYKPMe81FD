export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type RuntimeExpression = { $expr: Record<string, unknown> };

export type PlayerIdentity = {
  userId: string;
  name: string;
};

export type DynamicGameState = {
  variables?: Record<string, JsonValue>;
  entities?: Record<string, JsonValue>;
  collections?: Record<string, JsonValue[]>;
  zones?: Record<string, JsonValue>;
  logs?: JsonValue[];
  private?: Record<string, JsonValue>;
};

export type RoomPlayer = {
  id: string;
  name?: string;
  seat?: number;
  connected?: boolean;
  role?: string;
  [key: string]: unknown;
};

export type RoomSnapshot = {
  roomId?: string;
  phase?: string;
  currentPlayerId?: string;
  players?: RoomPlayer[];
  playerId?: string;
  dynamicState?: DynamicGameState;
  state?: DynamicGameState;
  [key: string]: unknown;
};

export type RuntimeEvent = {
  type: string;
  payload?: unknown;
  serverSeq?: number;
  timestamp?: number;
};

export type ActionAck = {
  type: 'accepted' | 'rejected';
  actionType: string;
  clientSeq: number;
  serverSeq?: number;
  reason?: string;
  code?: string;
};

export type LatencyUpdate = {
  latencyMs: number;
  seq: number;
  clientTime: number;
  serverTime?: number;
  sampledAt: number;
};

export type RoomSummary = {
  roomId: string;
  clients?: number;
  maxClients?: number;
  metadata?: {
    gameId?: string;
    definitionHash?: string;
    name?: string;
    ownerId?: string;
    visibility?: 'public' | 'private';
    minPlayers?: number;
    maxPlayers?: number;
    phase?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type RoomListResult = {
  rooms: RoomSummary[];
};

export type ReservationResult = {
  roomId: string;
  definitionHash?: string;
  reservation: unknown;
};

export type DismissRoomResult = {
  roomId: string;
  dismissed: true;
};

export type CreateRoomOptions = {
  player: PlayerIdentity;
  roomConfig?: {
    name?: string;
    maxPlayers?: number;
    visibility?: 'public' | 'private';
  };
};

export type Unsubscribe = () => void;
