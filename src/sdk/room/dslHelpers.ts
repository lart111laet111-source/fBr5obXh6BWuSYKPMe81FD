function path(value) {
  return value;
}

function ref(value) {
  return { $path: value };
}

function pathExpr(value) {
  return { $expr: { path: value } };
}

function valueExpr(value) {
  return { $expr: { value } };
}

function gridKey(keyPath = 'action.payload.key') {
  return ref(keyPath);
}

const playerPaths = {
  count: path('players.count'),
  first: path('players.first'),
  second: path('players.second'),
  third: path('players.third'),
  fourth: path('players.fourth'),
  last: path('players.last'),
  current: path('players.current'),
  next: path('players.next'),
  previous: path('players.previous'),
  firstId: path('players.first.id'),
  secondId: path('players.second.id'),
  thirdId: path('players.third.id'),
  fourthId: path('players.fourth.id'),
  lastId: path('players.last.id'),
  currentId: path('players.current.id'),
  nextId: path('players.next.id'),
  previousId: path('players.previous.id'),
};

export const roomDsl = {
  paths: {
    players: playerPaths,
    room: {
      phase: path('room.phase'),
      currentPlayerId: path('room.currentPlayerId'),
      ended: path('room.ended'),
      winnerId: path('room.winnerId'),
    },
    player: {
      id: path('player.id'),
      name: path('player.name'),
      role: path('player.role'),
      seat: path('player.seat'),
    },
    action: {
      payload: path('action.payload'),
      payloadField: (field) => path(`action.payload.${field}`),
      timestamp: path('action.timestamp'),
    },
    state: {
      variable: (name) => path(`state.variables.${name}`),
      entity: (name) => path(`state.entities.${name}`),
      collection: (name) => path(`state.collections.${name}`),
      zone: (name) => path(`state.zones.${name}`),
      privateForPlayer: (childPath) => path(`state.private.$playerId.${childPath}`),
      privateForTargetPlayer: (childPath) => path(`state.private.$targetPlayerId.${childPath}`),
    },
  },
  ref,
  gridKey,
  expr: {
    path: pathExpr,
    value: valueExpr,
    eq: (left, right) => ({ $expr: { eq: [left, right] } }),
    ne: (left, right) => ({ $expr: { ne: [left, right] } }),
    gt: (left, right) => ({ $expr: { gt: [left, right] } }),
    gte: (left, right) => ({ $expr: { gte: [left, right] } }),
    lt: (left, right) => ({ $expr: { lt: [left, right] } }),
    lte: (left, right) => ({ $expr: { lte: [left, right] } }),
    and: (...values) => ({ $expr: { and: values } }),
    or: (...values) => ({ $expr: { or: values } }),
    not: (value) => ({ $expr: { not: value } }),
    length: (value) => ({ $expr: { length: value } }),
    includes: (collection, value) => ({ $expr: { includes: [collection, value] } }),
  },
  conditions: {
    phaseIs: (phase) => ({ op: 'phaseIs', phase }),
    isCurrentPlayer: () => ({ op: 'isCurrentPlayer' }),
    playersAtLeast: (count) => ({ op: 'greaterThan', left: ref(playerPaths.count), right: count - 1 }),
    playersExactly: (count) => ({ op: 'equals', left: ref(playerPaths.count), right: count }),
    currentPlayerIs: (playerIdPath) => ({ op: 'equals', left: ref('room.currentPlayerId'), right: ref(playerIdPath) }),
    cellEmpty: (occupiedCollection = 'state.collections.occupiedKeys', key = gridKey()) => ({
      op: 'not',
      condition: { op: 'collectionContains', collection: occupiedCollection, value: key },
    }),
    cellOccupied: (occupiedCollection = 'state.collections.occupiedKeys', key = gridKey()) => ({
      op: 'collectionContains',
      collection: occupiedCollection,
      value: key,
    }),
    collectionDoesNotContain: (collection, value) => ({
      op: 'not',
      condition: { op: 'collectionContains', collection, value },
    }),
    collectionContains: (collection, value) => ({ op: 'collectionContains', collection, value }),
    equals: (left, right) => ({ op: 'equals', left, right }),
    notEquals: (left, right) => ({ op: 'notEquals', left, right }),
    and: (...conditions) => ({ op: 'and', conditions }),
    or: (...conditions) => ({ op: 'or', conditions }),
    not: (condition) => ({ op: 'not', condition }),
  },
  effects: {
    changePhase: (phase) => ({ op: 'changePhase', phase }),
    setCurrentPlayer: (playerIdPath) => ({ op: 'setCurrentPlayer', playerId: ref(playerIdPath) }),
    setFirstPlayer: () => ({ op: 'setCurrentPlayer', playerId: ref(playerPaths.firstId) }),
    setNextPlayer: () => ({ op: 'setCurrentPlayer', playerId: ref(playerPaths.nextId) }),
    set: (targetPath, value) => ({ op: 'set', path: targetPath, value }),
    increment: (targetPath, amount = 1) => ({ op: 'increment', path: targetPath, amount }),
    push: (targetPath, value) => ({ op: 'push', path: targetPath, value }),
    emitEvent: (eventType, payload) => ({ op: 'emitEvent', eventType, payload }),
    checkGridLine: ({
      collection,
      x,
      y,
      playerId = ref(playerPaths.currentId),
      targetCount = 5,
      directions = [[1, 0], [0, 1], [1, 1], [1, -1]],
      winnerPath = 'state.variables.winnerId',
      linePath = 'state.variables.winningLine',
      changePhase = 'finished',
      endGame = true,
    }) => ({
      op: 'checkGridLine',
      collection,
      x,
      y,
      playerId,
      targetCount,
      directions,
      winnerPath,
      linePath,
      changePhase,
      endGame,
    }),
    endGame: (winnerId) => ({ op: 'endGame', winnerId }),
  },
};
