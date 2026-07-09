export const gameDefinition = {
  schemaVersion: 'room-game.v1',
  id: 'seaverse-room-game',
  version: '1.0.0',
  metadata: {
    name: 'SeaVerse Room Game',
    minPlayers: 2,
    maxPlayers: 4,
    visibility: 'public',
    description: 'Default multiplayer room definition with lobby readiness.',
  },
  initialState: {
    variables: {
      readyCount: 0,
    },
    entities: {},
    collections: {
      readyPlayers: [],
    },
    zones: {},
    logs: [],
  },
  phases: [
    { id: 'lobby', initial: true, next: ['playing'] },
    { id: 'playing', next: ['finished'] },
    { id: 'finished', terminal: true },
  ],
  actions: {
    readyGame: {
      allowedPhases: ['lobby'],
      payloadSchema: {
        type: 'object',
        additionalProperties: true,
      },
    },
    cancelReady: {
      allowedPhases: ['lobby'],
      payloadSchema: {
        type: 'object',
        additionalProperties: true,
      },
    },
    startGame: {
      allowedPhases: ['lobby'],
      payloadSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {},
      },
    },
  },
  rules: [
    {
      id: 'mark-ready',
      when: { actionType: 'readyGame', phase: 'lobby' },
      conditions: [
        {
          op: 'not',
          condition: {
            op: 'collectionContains',
            collection: 'state.collections.readyPlayers',
            value: { $path: 'player.id' },
          },
        },
      ],
      effects: [
        { op: 'push', path: 'state.collections.readyPlayers', value: { $path: 'player.id' } },
        { op: 'set', path: 'state.entities.player_$playerId.ready', value: true },
        { op: 'set', path: 'state.entities.player_$playerId.name', value: { $path: 'player.name' } },
        { op: 'countWhere', from: 'state.collections.readyPlayers', path: 'state.variables.readyCount' },
        { op: 'emitEvent', eventType: 'playerReady', payload: { playerId: { $path: 'player.id' } } },
      ],
    },
    {
      id: 'cancel-ready',
      when: { actionType: 'cancelReady', phase: 'lobby' },
      conditions: [
        {
          op: 'collectionContains',
          collection: 'state.collections.readyPlayers',
          value: { $path: 'player.id' },
        },
      ],
      effects: [
        { op: 'remove', path: 'state.collections.readyPlayers', value: { $path: 'player.id' } },
        { op: 'set', path: 'state.entities.player_$playerId.ready', value: false },
        { op: 'countWhere', from: 'state.collections.readyPlayers', path: 'state.variables.readyCount' },
        { op: 'emitEvent', eventType: 'playerCancelReady', payload: { playerId: { $path: 'player.id' } } },
      ],
    },
    {
      id: 'start-game',
      when: { actionType: 'startGame', phase: 'lobby' },
      conditions: [
        { op: 'greaterThan', left: { $path: 'players.count' }, right: 1 },
      ],
      effects: [
        { op: 'setCurrentPlayer', playerId: { $path: 'players.first.id' } },
        { op: 'changePhase', phase: 'playing' },
        { op: 'emitEvent', eventType: 'gameStarted' },
      ],
    },
  ],
  clientHints: {
    defaultRoomControls: ['createRoom', 'joinRoom', 'leaveRoom', 'dismissRoom', 'readyGame', 'cancelReady', 'latency'],
  },
} as const;
