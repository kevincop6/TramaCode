(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;

  const context = canvas.getContext('2d');
  const root = document.querySelector('.editor-layout');
  const challenge = JSON.parse(root.dataset.reto);
  const keys = new Map();
  const keyDirections = new Map([
    ['ArrowUp', 'up'], ['KeyW', 'up'], ['ArrowDown', 'down'], ['KeyS', 'down'],
    ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right']
  ]);
  const heldDirections = new Map();
  const pressedKeys = new Set();
  const images = {};
  const assetAliases = { coin: 'moneda', wall: 'pared', goal: 'meta' };
  const initialWorld = challenge.gameplay && typeof challenge.gameplay === 'object'
    ? challenge.gameplay
    : {};
  const configuredPoint = (value, fallback) => ({
    x: value && value.x !== undefined && value.x !== null && Number.isFinite(Number(value.x))
      ? Math.max(20, Math.min(canvas.width - 20, Number(value.x)))
      : fallback.x,
    y: value && value.y !== undefined && value.y !== null && Number.isFinite(Number(value.y))
      ? Math.max(20, Math.min(canvas.height - 20, Number(value.y)))
      : fallback.y
  });
  const startPosition = configuredPoint(initialWorld.player, challenge.id === 0 || challenge.id === 3
    ? { x: 70, y: 70 }
    : { x: 320, y: 200 });
  const configuredCoin = Array.isArray(initialWorld.coins) ? initialWorld.coins[0] : null;
  const configuredWall = Array.isArray(initialWorld.walls) ? initialWorld.walls[0] : null;
  const configuredEnemy = Array.isArray(initialWorld.enemies) ? initialWorld.enemies[0] : null;
  const configuredGoal = initialWorld.goal && typeof initialWorld.goal === 'object' ? initialWorld.goal : null;
  const coinPoint = configuredPoint(configuredCoin, { x: 145, y: 110 });
  const wallPoint = configuredPoint(configuredWall, { x: 320, y: 205 });
  const enemyPoint = configuredPoint(configuredEnemy, { x: 475, y: 140 });
  const goalPoint = configuredPoint(configuredGoal, { x: 555, y: 325 });
  const entities = {
    player: { x: startPosition.x, y: startPosition.y, radius: 17 },
    coin: { ...coinPoint, radius: Number(configuredCoin && configuredCoin.radius) || 13 },
    wall: { ...wallPoint, width: Number(configuredWall && configuredWall.width) || 110, height: Number(configuredWall && configuredWall.height) || 22 },
    goal: { ...goalPoint, radius: Number(configuredGoal && configuredGoal.radius) || 18 },
    enemy: { ...enemyPoint, radius: Number(configuredEnemy && configuredEnemy.radius) || 17 }
  };
  const variables = { puntos: 0, vidas: 3, monedas: 0, municion: 6, municion_max: 6 };
  const initialGlobalVariables = initialWorld.variables && typeof initialWorld.variables === 'object'
    ? { ...initialWorld.variables }
    : {};
  const metrics = {
    keyTriggered: false,
    directionsMoved: new Set(),
    moved: false,
    coinCollision: false,
    wallChecked: false,
    wallBlocked: false,
    wallContact: false,
    goalReached: false,
    goalMessage: false,
    repeatExecuted: false,
    randomRespawn: false,
    lostLife: false,
    projectileFired: false,
    anyCollision: false,
    gameOver: false,
    restarted: false,
    scoreAfterCoin: false,
    allDirections: false
  };
  const state = {
    running: false,
    ended: false,
    x: startPosition.x,
    y: startPosition.y,
    speed: 210,
    points: 0,
    message: '',
    messageUntil: 0,
    dialogue: null,
    menu: null,
    projectiles: [],
    lastFrame: 0,
    lastRun: 0,
    currentEventKey: null,
    currentCollision: null
  };
  const stageActor = {
    id: 'tc-stage',
    kind: 'stage',
    active: true,
    visible: true,
    size: 100,
    localVariables: {},
    image: 'fondo',
    x: 0,
    y: 0
  };
  let currentActor;
  let currentTouched = null;
  let mousePosition = { x: 0, y: 0 };
  let nextActorId = 0;
  const worldObjects = {
    stage: [stageActor],
    player: [],
    coin: [],
    wall: [],
    goal: [],
    enemy: [],
    projectile: state.projectiles
  };
  const touchHandlers = new Map();
  const activeContacts = new Set();
  const coinSpawners = [];
  const enemyRoutines = [];
  const enemyDefenses = [];
  const hudWidgets = new Map();
  let frameWallContact = null;
  const startHandlers = [];
  const tickHandlers = [];
  const menuHandlers = new Map();
  const pendingMenuOptions = [];
  const objectiveListeners = new Set();
  const runListeners = new Set();
  const eventHandlers = new Map();
  const runners = new Set();
  const timers = new Map();
  const runnerCancelled = new Error('Ejecución detenida');
  const activeSounds = new Set();
  const messageQueue = [];
  let audioContext;
  let codeToRun = '';
  let loopIterations = 0;
  let nextMenuOptionY = 0;
  let runGeneration = 0;
  let animationFrameId = null;
  let timerStartedAt = performance.now();
  let stageBackdrop = 'fondo';

  function decorateActor(kind, actor, isSpawned = false) {
    actor.id = `tc-${kind}-${++nextActorId}`;
    actor.kind = kind;
    actor.isSpawned = isSpawned;
    actor.active = true;
    actor.directionX = Number(actor.directionX) || 1;
    actor.directionY = Number(actor.directionY) || 0;
    actor.speed = Number(actor.speed) || (kind === 'enemy' ? 100 : 210);
    actor.vidas = Number.isFinite(Number(actor.vidas)) ? Number(actor.vidas) : (kind === 'enemy' ? 2 : 3);
    actor.maxVidas = Number.isFinite(Number(actor.maxVidas)) ? Number(actor.maxVidas) : actor.vidas;
    actor.municion_max = Number.isFinite(Number(actor.municion_max)) ? Number(actor.municion_max) : 6;
    actor.municion = Number.isFinite(Number(actor.municion)) ? Number(actor.municion) : actor.municion_max;
    actor.monedas = Number.isFinite(Number(actor.monedas)) ? Number(actor.monedas) : 0;
    actor.recargando = false;
    actor.origen = actor.origen || '';
    actor.creado_por = actor.creado_por || '';
    actor.cooldown = {};
    actor.patrol = null;
    actor.bounce = 'none';
    actor.status = '';
    actor.statusUntil = 0;
    actor.visible = actor.visible !== false;
    actor.size = Number.isFinite(Number(actor.size)) ? Number(actor.size) : 100;
    actor.rotationStyle = actor.rotationStyle || 'all-around';
    actor.costumeIndex = Number(actor.costumeIndex) || 0;
    actor.layer = Number(actor.layer) || 0;
    actor.localVariables = actor.localVariables && typeof actor.localVariables === 'object'
      ? { ...actor.localVariables }
      : {};
    actor.reloadAt = 0;
    actor.defenseAt = 0;
    actor.contactDamageAt = 0;
    if (kind === 'wall') {
      actor.vida = Number.isFinite(Number(actor.vida)) ? Number(actor.vida) : 3;
      actor.maxVida = Number.isFinite(Number(actor.maxVida)) ? Number(actor.maxVida) : actor.vida;
      actor.expiresAt = Number(actor.expiresAt) || 0;
    }
    return actor;
  }

  function addWorldActor(kind, config = {}, isSpawned = true) {
    if (!config || typeof config !== 'object') config = {};
    const point = configuredPoint(config, { x: canvas.width / 2, y: canvas.height / 2 });
    const actor = decorateActor(kind, {
      ...config,
      x: point.x,
      y: point.y,
      radius: Number(config.radius) || (kind === 'coin' ? 13 : 17),
      width: Number(config.width) || (kind === 'wall' ? 80 : 34),
      height: Number(config.height) || (kind === 'wall' ? 20 : 34)
    }, isSpawned);
    worldObjects[kind].push(actor);
    return actor;
  }

  for (const kind of ['player', 'coin', 'wall', 'goal', 'enemy']) {
    entities[kind] = decorateActor(kind, entities[kind], false);
    worldObjects[kind].push(entities[kind]);
  }
  const initialActors = [
    [entities.player, initialWorld.player],
    [entities.coin, configuredCoin],
    [entities.wall, configuredWall],
    [entities.goal, configuredGoal],
    [entities.enemy, configuredEnemy]
  ];
  for (const [actor, config] of initialActors) {
    if (!config || typeof config !== 'object') continue;
    for (const property of ['vidas', 'municion', 'municion_max', 'monedas', 'vida', 'speed']) {
      if (Number.isFinite(Number(config[property]))) actor[property] = Number(config[property]);
    }
  }
  variables.vidas = entities.player.vidas;
  variables.monedas = entities.player.monedas;
  variables.municion = entities.player.municion;
  variables.municion_max = entities.player.municion_max;
  currentActor = entities.player;
  if (Array.isArray(initialWorld.coins)) initialWorld.coins.slice(1, 21).forEach((item) => addWorldActor('coin', item, false));
  if (Array.isArray(initialWorld.walls)) initialWorld.walls.slice(1, 21).forEach((item) => addWorldActor('wall', item, false));
  if (Array.isArray(initialWorld.enemies)) initialWorld.enemies.slice(1, 10).forEach((item) => addWorldActor('enemy', item, false));

  function loadImage(name, source) {
    if (!source) {
      delete images[name];
      return;
    }
    const image = new Image();
    image.src = source;
    images[name] = image;
  }

  for (const [name, path] of Object.entries(challenge.imagenes || {})) {
    if (!path) continue;
    loadImage(name, path);
  }

  function sound(frequency = 440, duration = 0.06) {
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.06, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
      oscillator.connect(gain).connect(audioContext.destination);
      activeSounds.add(oscillator);
      oscillator.addEventListener('ended', () => activeSounds.delete(oscillator), { once: true });
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.warn('El audio no está disponible en este navegador.', error);
    }
  }

  function goalValues() {
    const moved = metrics.moved;
    switch (challenge.id) {
      case 1:
        return [metrics.keyTriggered, metrics.allDirections, state.lastRun > 0 && moved];
      case 2:
        return [moved, metrics.coinCollision, metrics.scoreAfterCoin];
      case 3:
        return [metrics.wallChecked, metrics.wallBlocked, metrics.goalReached && metrics.goalMessage];
      case 4:
        return [metrics.repeatExecuted, metrics.randomRespawn, metrics.lostLife];
      case 5:
        return [moved && metrics.anyCollision, metrics.projectileFired, metrics.gameOver && metrics.restarted];
      default:
        return challenge.objetivos.map(() => false);
    }
  }

  function notifyObjectives() {
    const checks = goalValues();
    checks.forEach((complete, index) => {
      const indicator = document.querySelector(`[data-objective="${index}"] .objective-check`);
      if (!indicator) return;
      indicator.textContent = complete ? '✓' : '○';
      indicator.classList.toggle('is-complete', complete);
      indicator.setAttribute('aria-label', complete ? 'Cumplido' : 'Pendiente');
    });
    const completed = checks.length > 0 && checks.every(Boolean);
    objectiveListeners.forEach((listener) => listener(checks, completed));
    return { checks, completed };
  }

  function keyDirection(key) {
    return keyDirections.get(key) || null;
  }

  function registerKey(key, callback) {
    const handlers = keys.get(key) || [];
    handlers.push({ actor: entities.player, callback, asynchronous: false });
    keys.set(key, handlers);
  }

  function registerKeyFor(target, key, callback) {
    const handlers = keys.get(key) || [];
    handlers.push({ target, callback, asynchronous: true });
    keys.set(key, handlers);
  }

  function registerStart(callback) {
    startHandlers.push(callback);
  }

  function registerTick(callback) {
    tickHandlers.push(callback);
  }

  function registerEvent(type, target, value, callback) {
    const handlers = eventHandlers.get(type) || [];
    handlers.push({ target, value: String(value), callback });
    eventHandlers.set(type, handlers);
  }

  function actorKind(target, source = null) {
    if (target === 'self') return source ? source.kind : 'player';
    return target === 'fondo' ? 'stage' : target;
  }

  function actorsForEventTarget(target, source = null) {
    const kind = actorKind(target, source);
    if (kind === 'stage') return [stageActor];
    if (kind === 'projectile') return state.projectiles.filter((actor) => actor.active !== false);
    return (worldObjects[kind] || []).filter((actor) => actor.active !== false);
  }

  function launchRunner(callback, actor) {
    const runner = { generation: runGeneration, stopped: false, actor };
    runners.add(runner);
    runner.done = Promise.resolve()
      .then(() => callback(actor, runner))
      .catch((error) => {
        if (runnerActive(runner)) {
          console.error('Error en el programa de bloques:', error);
          state.running = false;
          setRunButtonRunning(false);
        }
      })
      .finally(() => runners.delete(runner));
    return runner;
  }

  function runnerActive(runner) {
    return Boolean(runner && !runner.stopped && runner.generation === runGeneration && state.running);
  }

  function stopRunner(mode, actor, runner) {
    if (mode === 'all') {
      resetGame(false);
      return;
    }
    if (runner) runner.stopped = true;
    if (mode === 'others') {
      runners.forEach((other) => {
        if (other.actor === actor && other !== runner) other.stopped = true;
      });
    }
  }

  function waitMilliseconds(milliseconds, runner) {
    if (!runnerActive(runner)) return Promise.reject(runnerCancelled);
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        timers.delete(timeout);
        if (runnerActive(runner)) resolve(true);
        else reject(runnerCancelled);
      }, Math.max(0, milliseconds));
      timers.set(timeout, () => reject(runnerCancelled));
    });
  }

  function waitSeconds(seconds, runner) {
    return waitMilliseconds(Math.max(0, Math.min(3600, Number(seconds) || 0) * 1000), runner);
  }

  function waitFrame(runner) {
    return waitMilliseconds(16, runner);
  }

  async function runForever(actor, runner, callback) {
    while (runnerActive(runner)) {
      await callback(actor, runner);
      if (!runnerActive(runner)) break;
      await waitFrame(runner);
    }
  }

  function guardLoop() {
    loopIterations += 1;
    if (loopIterations > 500) throw new Error('El programa superó el límite de acciones por ciclo.');
  }

  function movePlayer(direction) {
    const key = state.currentEventKey;
    const keysForDirection = heldDirections.get(direction) || new Set();
    if (key) keysForDirection.add(key);
    else keysForDirection.add(`program:${direction}`);
    heldDirections.set(direction, keysForDirection);
  }

  function releaseKey(key) {
    heldDirections.forEach((keysForDirection, direction) => {
      keysForDirection.delete(key);
      if (!keysForDirection.size) heldDirections.delete(direction);
    });
  }

  function normalizedKind(kind) {
    return assetAliases[kind] ? kind : kind;
  }

  function actorsForTarget(target) {
    if (target === 'mouse') return [mousePosition];
    if (target === 'edge') return [];
    if (target === 'projectile-player') return state.projectiles.filter((item) => item.active && item.origen === 'jugador');
    if (target === 'projectile-enemy') return state.projectiles.filter((item) => item.active && item.origen === 'enemigo');
    const kind = normalizedKind(target);
    if (kind === 'stage') return [stageActor];
    if (kind === 'projectile') return state.projectiles;
    return worldObjects[kind] || [];
  }

  function actorPosition(actor) {
    if (typeof actor === 'string') {
      if (actor === 'mouse') return mousePosition;
      if (actor === 'stage') return { x: 0, y: 0 };
      if (actor === 'player') return { x: state.x, y: state.y };
      return (worldObjects[actor] || []).find((item) => item.active !== false) || null;
    }
    return actor === entities.player ? { x: state.x, y: state.y } : actor;
  }

  function overlaps(first, second) {
    if (!first || !second || first.active === false || second.active === false) return false;
    const firstPosition = actorPosition(first);
    const secondPosition = actorPosition(second);
    if (first.kind === 'wall' || second.kind === 'wall') {
      const wall = first.kind === 'wall' ? first : second;
      const circle = wall === first ? second : first;
      const position = actorPosition(circle);
      const wallScale = (Number(wall.size) || 100) / 100;
      const radius = (Number(circle.radius) || 8) * (Number(circle.size) || 100) / 100;
      const halfWidth = wall.width * wallScale / 2;
      const halfHeight = wall.height * wallScale / 2;
      const nearestX = Math.max(wall.x - halfWidth, Math.min(position.x, wall.x + halfWidth));
      const nearestY = Math.max(wall.y - halfHeight, Math.min(position.y, wall.y + halfHeight));
      return Math.hypot(position.x - nearestX, position.y - nearestY) < radius;
    }
    return Math.hypot(firstPosition.x - secondPosition.x, firstPosition.y - secondPosition.y)
      < (Number(first.radius) || 8) * (Number(first.size) || 100) / 100 +
        (Number(second.radius) || 8) * (Number(second.size) || 100) / 100;
  }

  function withActor(actor, callback, touched = null) {
    const previousActor = currentActor;
    const previousTouched = currentTouched;
    currentActor = actor || entities.player;
    currentTouched = touched;
    try {
      return callback();
    } finally {
      currentActor = previousActor;
      currentTouched = previousTouched;
    }
  }

  function collisionWith(target, x = state.x, y = state.y) {
    const targetKind = normalizedKind(target);
    const point = { kind: 'player', active: true, x, y, radius: 17 };
    const hitEntity = actorsForTarget(targetKind).find((entity) => entity.active !== false && entity !== entities.player && overlaps(point, entity));
    if (!hitEntity) return false;
    currentTouched = hitEntity;
    if (state.running) {
      state.currentCollision = targetKind;
      metrics.anyCollision = true;
      if (targetKind === 'coin') metrics.coinCollision = true;
      if (targetKind === 'goal') metrics.goalReached = true;
    }
    return true;
  }

  function touching(target) {
    const kind = normalizedKind(target);
    const current = currentActor || entities.player;
    const hitEntity = actorsForTarget(kind).find((entity) => entity !== current && overlaps(current, entity));
    const hit = Boolean(hitEntity);
    if (hitEntity) {
      currentTouched = hitEntity;
      if (current === entities.player && state.running) {
        state.currentCollision = kind;
        metrics.anyCollision = true;
        if (kind === 'coin') metrics.coinCollision = true;
        if (kind === 'goal') metrics.goalReached = true;
      }
    } else if (kind === 'wall' && current === entities.player) {
      currentTouched = null;
    }
    const wallHit = kind === 'wall' && (hit || (current === entities.player && metrics.wallContact));
    if (kind === 'wall' && wallHit && state.running) metrics.wallChecked = true;
    return wallHit;
  }

  function ifTouching(target, callback) {
    if (touching(target)) callback();
  }

  function resolveActor(actorName = 'self') {
    if (actorName === 'self') return currentActor || entities.player;
    const list = worldObjects[actorName];
    return list && list.find((actor) => actor.active !== false) || null;
  }

  function readStat(name, actor = currentActor || entities.player) {
    if (!actor) return 0;
    if (name === 'puntos') return variables.puntos;
    return Number(actor[name]) || 0;
  }

  function setStat(name, value, actor = currentActor || entities.player) {
    const numeric = Number(value);
    if (!actor || !Number.isFinite(numeric)) return;
    const previousValue = Number(actor[name]) || 0;
    const normalized = name === 'municion' || name === 'municion_max' || name === 'monedas' || name === 'vidas'
      ? Math.max(0, Math.min(9999, numeric))
      : numeric;
    if (name === 'puntos') {
      setVariable('puntos', normalized);
      return;
    }
    if (!['monedas', 'vidas', 'municion', 'municion_max'].includes(name)) return;
    actor[name] = normalized;
    if (name === 'municion_max') {
      actor.municion = Math.min(actor.municion, normalized);
      if (actor === entities.player) variables.municion = actor.municion;
    }
    if (actor === entities.player) variables[name] = actor[name];
    if (name === 'vidas' && actor === entities.player && normalized < previousValue && state.currentCollision === 'enemy') {
      metrics.lostLife = true;
    }
    if (name === 'vidas' && normalized <= 0 && state.running) {
      if (actor.kind === 'enemy') finishGame('win');
      else if (actor.kind === 'player') endGame('game_over');
    }
    updateHud();
    notifyObjectives();
  }

  function changeStat(name, amount) {
    setStat(name, readStat(name) + Number(amount || 0));
  }

  function trySpend(actor, amount) {
    const cost = Math.max(0, Number(amount) || 0);
    if (readStat('monedas', actor) < cost) {
      withActor(actor, () => showActorStatus('Monedas insuficientes', 'self', 2));
      sound(180, 0.08);
      return false;
    }
    setStat('monedas', readStat('monedas', actor) - cost, actor);
    return true;
  }

  function ifCurrencyAtLeast(cost, whenEnough, whenNotEnough) {
    const player = entities.player;
    if (readStat('monedas', player) >= Math.max(0, Number(cost) || 0)) {
      withActor(player, whenEnough);
      return true;
    }
    withActor(player, () => showActorStatus('Monedas insuficientes', 'self', 2));
    if (typeof whenNotEnough === 'function') withActor(player, whenNotEnough);
    return false;
  }

  function cooldownReady(name, milliseconds = 350) {
    const actor = currentActor || entities.player;
    const now = performance.now();
    const nextAllowed = Number(actor.cooldown[name]) || 0;
    if (now < nextAllowed) return false;
    actor.cooldown[name] = now + Math.max(0, Number(milliseconds) || 0);
    return true;
  }

  function registerCoinSpawner(seconds, position, x, y) {
    if (coinSpawners.length >= 20) {
      showMessage('El juego ya tiene el máximo de generadores de monedas.');
      return;
    }
    coinSpawners.push({
      interval: Math.max(200, Math.min(120000, Number(seconds) * 1000 || 3000)),
      position,
      x: Math.max(0, Math.min(canvas.width, Number(x) || 0)),
      y: Math.max(0, Math.min(canvas.height, Number(y) || 0)),
      nextAt: 0
    });
  }

  function updateCoinSpawners(now) {
    for (const spawner of coinSpawners) {
      if (!spawner.nextAt) spawner.nextAt = now + spawner.interval;
      if (now < spawner.nextAt || worldObjects.coin.filter((coin) => coin.active !== false).length >= 30) continue;
      const location = spawner.position === 'random'
        ? { x: randomInt(28, canvas.width - 28), y: randomInt(28, canvas.height - 28) }
        : { x: spawner.x, y: spawner.y };
      addWorldActor('coin', { ...location, radius: 13, monedas: 1 });
      spawner.nextAt = now + spawner.interval;
    }
  }

  function directionFor(actor) {
    return { x: Number(actor.directionX) || 1, y: Number(actor.directionY) || 0 };
  }

  function aimToward(targetName) {
    const actor = currentActor || entities.player;
    const target = resolveActor(targetName);
    if (!target || target === actor) return;
    const position = actorPosition(actor);
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const length = Math.hypot(dx, dy) || 1;
    actor.directionX = dx / length;
    actor.directionY = dy / length;
  }

  function pointDirection(actor, degrees) {
    if (!actor || actor.kind === 'stage') return;
    const radians = (Number(degrees) || 0) * Math.PI / 180;
    actor.directionX = Math.sin(radians);
    actor.directionY = -Math.cos(radians);
  }

  function pointTowards(actor, targetName) {
    if (targetName === 'mouse') {
      const dx = mousePosition.x - actor.x;
      const dy = mousePosition.y - actor.y;
      const length = Math.hypot(dx, dy) || 1;
      actor.directionX = dx / length;
      actor.directionY = dy / length;
      return;
    }
    withActor(actor, () => aimToward(targetName));
  }

  function getDirection(actor) {
    if (!actor) return 90;
    return ((Math.atan2(actor.directionX, -actor.directionY) * 180 / Math.PI) + 360) % 360;
  }

  function updatePlayerPosition(actor) {
    if (actor === entities.player) {
      state.x = actor.x;
      state.y = actor.y;
    }
  }

  function setCoordinate(actor, axis, value) {
    if (!actor || actor.kind === 'stage' || !Number.isFinite(Number(value))) return;
    const limit = axis === 'x' ? canvas.width : canvas.height;
    actor[axis] = Math.max(0, Math.min(limit, Number(value)));
    updatePlayerPosition(actor);
  }

  function changeCoordinate(actor, axis, value) {
    if (!actor || actor.kind === 'stage') return;
    setCoordinate(actor, axis, Number(actor[axis]) + (Number(value) || 0));
  }

  function getCoordinate(actor, axis) {
    return actor && Number.isFinite(Number(actor[axis])) ? Number(actor[axis]) : 0;
  }

  function moveSteps(actor, steps) {
    if (!actor || actor.kind === 'stage') return;
    const distance = Math.max(-2000, Math.min(2000, Number(steps) || 0)) * 4;
    const nextX = actor.x + actor.directionX * distance;
    const nextY = actor.y + actor.directionY * distance;
    if (actor.bounce === 'edge') {
      if (nextX < 18 || nextX > canvas.width - 18) actor.directionX *= -1;
      if (nextY < 18 || nextY > canvas.height - 18) actor.directionY *= -1;
    }
    const next = {
      kind: actor.kind,
      active: true,
      x: Math.max(18, Math.min(canvas.width - 18, nextX)),
      y: Math.max(18, Math.min(canvas.height - 18, nextY)),
      radius: actor.radius,
      size: actor.size
    };
    const wall = worldObjects.wall.find((item) => item.active !== false && overlaps(next, item));
    if (wall) {
      currentTouched = wall;
      if (actor.bounce === 'wall' || actor.bounce === 'both') {
        actor.directionX *= -1;
        actor.directionY *= -1;
      }
      return;
    }
    actor.x = next.x;
    actor.y = next.y;
    updatePlayerPosition(actor);
    if (actor === entities.player && state.running) metrics.moved = true;
  }

  function turnActor(actor, direction, degrees) {
    const sign = direction === 'left' ? -1 : 1;
    pointDirection(actor, getDirection(actor) + sign * (Number(degrees) || 0));
  }

  function goToActor(actor, position, x, y) {
    if (!actor || actor.kind === 'stage') return;
    if (position === 'random') {
      actor.x = randomInt(20, canvas.width - 20);
      actor.y = randomInt(20, canvas.height - 20);
    } else if (position === 'player' || position === 'enemy') {
      const target = resolveActor(position);
      if (target) {
        actor.x = target.x;
        actor.y = target.y;
      }
    } else {
      actor.x = Math.max(0, Math.min(canvas.width, Number(x) || 0));
      actor.y = Math.max(0, Math.min(canvas.height, Number(y) || 0));
    }
    updatePlayerPosition(actor);
  }

  async function glideActor(actor, seconds, position, x, y, runner) {
    if (!actor || actor.kind === 'stage') return;
    const start = { x: actor.x, y: actor.y };
    const target = position === 'random'
      ? { x: randomInt(20, canvas.width - 20), y: randomInt(20, canvas.height - 20) }
      : { x: Math.max(0, Math.min(canvas.width, Number(x) || 0)), y: Math.max(0, Math.min(canvas.height, Number(y) || 0)) };
    const duration = Math.max(0, Math.min(60, Number(seconds) || 0)) * 1000;
    const startedAt = performance.now();
    do {
      if (!runnerActive(runner)) return;
      const progress = duration ? Math.min(1, (performance.now() - startedAt) / duration) : 1;
      actor.x = start.x + (target.x - start.x) * progress;
      actor.y = start.y + (target.y - start.y) * progress;
      updatePlayerPosition(actor);
      if (progress >= 1) break;
      if (!await waitFrame(runner)) return;
    } while (true);
  }

  function bounceAtEdge(actor) {
    if (!actor) return;
    actor.bounce = 'edge';
    if (actor.x <= 18 || actor.x >= canvas.width - 18) actor.directionX *= -1;
    if (actor.y <= 18 || actor.y >= canvas.height - 18) actor.directionY *= -1;
  }

  function setRotationStyle(actor, style) {
    if (actor) actor.rotationStyle = style;
  }

  function say(actor, text) {
    if (!actor) return;
    actor.status = String(text).slice(0, 120);
    actor.statusUntil = Infinity;
  }

  async function sayFor(actor, text, seconds, runner) {
    say(actor, text);
    await waitSeconds(seconds, runner);
    if (actor && actor.status === String(text).slice(0, 120)) {
      actor.status = '';
      actor.statusUntil = 0;
    }
  }

  function setCostume(actor, costume) {
    if (!actor || actor.kind === 'stage') return;
    actor.image = costume === 'default' ? actor.kind : costume;
  }

  function nextCostume(actor) {
    if (!actor) return;
    const options = ['jugador', 'enemigo', 'moneda', 'pared', 'meta', 'proyectil'];
    actor.costumeIndex = (actor.costumeIndex + 1) % options.length;
    actor.image = options[actor.costumeIndex];
  }

  function setBackdrop(backdrop) {
    stageBackdrop = backdrop === 'default' ? 'fondo' : backdrop;
  }

  function nextBackdrop() {
    stageBackdrop = stageBackdrop === 'fondo' ? 'default' : 'fondo';
  }

  function changeSize(actor, amount) {
    setSize(actor, (actor && Number(actor.size) || 100) + (Number(amount) || 0));
  }

  function setSize(actor, size) {
    if (actor) actor.size = Math.max(10, Math.min(500, Number(size) || 100));
  }

  function setVisible(actor, visible) {
    if (actor) actor.visible = Boolean(visible);
  }

  function setLayer(actor, layer) {
    if (actor) actor.layer = layer === 'front' ? 1 : -1;
  }

  function playSound(name) {
    const frequencies = { recoger: 760, golpe: 190, disparo: 540, victoria: 880 };
    sound(frequencies[name] || 440, 0.12);
  }

  function stopSounds() {
    activeSounds.forEach((oscillator) => {
      try { oscillator.stop(); } catch (error) { /* The oscillator may already have stopped. */ }
    });
    activeSounds.clear();
  }

  function timerSeconds() {
    return Math.max(0, (performance.now() - timerStartedAt) / 1000);
  }

  function resetTimer() {
    timerStartedAt = performance.now();
  }

  function advanceActor(steps) {
    const actor = currentActor || entities.player;
    const position = actorPosition(actor);
    const direction = directionFor(actor);
    const distance = Math.max(0, Math.min(2000, Number(steps) || 0)) * 4;
    const rawX = position.x + direction.x * distance;
    const rawY = position.y + direction.y * distance;
    if ((rawX < 18 || rawX > canvas.width - 18) && ['edge', 'both'].includes(actor.bounce)) actor.directionX *= -1;
    if ((rawY < 18 || rawY > canvas.height - 18) && ['edge', 'both'].includes(actor.bounce)) actor.directionY *= -1;
    const next = {
      x: Math.max(18, Math.min(canvas.width - 18, rawX)),
      y: Math.max(18, Math.min(canvas.height - 18, rawY))
    };
    const wall = worldObjects.wall.find((item) => item.active !== false && overlaps(
      { kind: actor.kind, active: true, x: next.x, y: next.y, radius: actor.radius || 17 },
      item
    ));
    if (wall) {
      if (['wall', 'both'].includes(actor.bounce)) {
        actor.directionX *= -1;
        actor.directionY *= -1;
      }
      return;
    }
    actor.x = next.x;
    actor.y = next.y;
    if (actor === entities.player) {
      state.x = next.x;
      state.y = next.y;
      metrics.moved = true;
    }
  }

  function setPatrol(minX, maxX) {
    const actor = currentActor || entities.player;
    actor.patrol = {
      minX: Math.max(18, Math.min(canvas.width - 18, Math.min(Number(minX) || 0, Number(maxX) || canvas.width))),
      maxX: Math.max(18, Math.min(canvas.width - 18, Math.max(Number(minX) || 0, Number(maxX) || canvas.width)))
    };
    if (actor.directionX === 0) actor.directionX = 1;
  }

  function setBounce(surface) {
    const actor = currentActor || entities.player;
    actor.bounce = surface === 'wall' || surface === 'edge' ? surface : 'both';
  }

  function registerTouch(target, callback) {
    const handlers = touchHandlers.get(target) || [];
    handlers.push(callback);
    touchHandlers.set(target, handlers);
  }

  function isTouching(target) {
    const actor = currentActor || entities.player;
    return actorsForTarget(target).some((other) => other !== actor && overlaps(actor, other));
  }

  function isTouchingFor(actor, target) {
    if (!actor) return false;
    if (target === 'edge') {
      return actor.x <= 18 || actor.x >= canvas.width - 18 ||
        actor.y <= 18 || actor.y >= canvas.height - 18;
    }
    if (target === 'mouse') return overlaps(actor, { ...mousePosition, radius: 4, active: true });
    return actorsForTarget(target).some((other) => other !== actor && overlaps(actor, other));
  }

  function distanceTo(actor, targetName) {
    const target = targetName === 'mouse' ? mousePosition : resolveActor(targetName);
    if (!actor || !target) return Infinity;
    return Math.hypot(actor.x - target.x, actor.y - target.y);
  }

  function isKeyPressed(key) {
    return pressedKeys.has(key);
  }

  function cloneEventHandlers(actor) {
    (eventHandlers.get('clone') || []).forEach((handler) => {
      if (actorKind(handler.target, actor) === actor.kind) launchRunner(handler.callback, actor);
    });
  }

  function createClone(target, actor) {
    const source = actor || currentActor || entities.player;
    const kind = actorKind(target, source);
    if (kind === 'stage') return null;
    if (kind === 'projectile') {
      if (state.projectiles.filter((projectile) => projectile.active !== false).length >= 100) {
        showActorStatus('Hay demasiados proyectiles', 'self', 1.5);
        return null;
      }
      const projectile = {
        ...source,
        id: `tc-projectile-${++nextActorId}`,
        kind: 'projectile',
        active: true,
        isClone: true,
        origen: source.kind === 'enemy' ? 'enemigo' : 'jugador',
        ownerId: source.id,
        radius: 6,
        image: 'proyectil',
        speed: 0,
        dx: 0,
        dy: 0,
        localVariables: { ...(source.localVariables || {}) },
        x: source.x,
        y: source.y
      };
      state.projectiles.push(projectile);
      cloneEventHandlers(projectile);
      return projectile;
    }
    const sourceEntity = kind === source.kind
      ? source
      : actorsForEventTarget(kind)[0];
    if (!sourceEntity || !worldObjects[kind]) return null;
    const limits = { coin: 30, wall: 50, enemy: 20, player: 10, goal: 10 };
    const limit = limits[kind] || 100;
    if (worldObjects[kind].filter((item) => item.active !== false).length >= limit) {
      withActor(source, () => showActorStatus(`Máximo de ${kind} alcanzado`, 'self', 1.5));
      return null;
    }
    const clone = addWorldActor(kind, {
      ...sourceEntity,
      x: source.x,
      y: source.y,
      localVariables: { ...(sourceEntity.localVariables || {}) },
      origen: source.id
    }, true);
    clone.isClone = true;
    cloneEventHandlers(clone);
    return clone;
  }

  function deleteClone(actor) {
    if (actor && actor.isClone) actor.active = false;
  }

  function broadcast(message, actor, runner, waitForHandlers) {
    const normalizedMessage = String(message);
    messageQueue.push(normalizedMessage);
    const tasks = [];
    (eventHandlers.get('receive') || []).forEach((handler) => {
      if (handler.value !== normalizedMessage) return;
      actorsForEventTarget(handler.target, actor).forEach((targetActor) => {
        tasks.push(launchRunner(handler.callback, targetActor));
      });
    });
    const finish = Promise.all(tasks.map((task) => task.done)).finally(() => {
      const index = messageQueue.indexOf(normalizedMessage);
      if (index >= 0) messageQueue.splice(index, 1);
    });
    return waitForHandlers && runnerActive(runner) ? finish : undefined;
  }

  function localStore(actor) {
    if (!actor.localVariables || typeof actor.localVariables !== 'object') actor.localVariables = {};
    return actor.localVariables;
  }

  function getVariableFor(name, actor, local) {
    if (local) return actor ? Number(localStore(actor)[name]) || 0 : 0;
    return getVariable(name);
  }

  function setVariableFor(name, value, actor, local) {
    if (local) {
      if (!actor || !Number.isFinite(Number(value))) return;
      localStore(actor)[name] = Number(value);
      updateHud();
      return;
    }
    setVariable(name, value);
  }

  function changeVariableFor(name, amount, actor, local) {
    setVariableFor(name, getVariableFor(name, actor, local) + (Number(amount) || 0), actor, local);
  }

  function showVariable(name, actor, local) {
    const key = `variable:${local && actor ? actor.id : 'global'}:${name}`;
    hudWidgets.set(key, { variable: name, actor, local, visible: true });
  }

  function hideVariable(name, actor, local) {
    const key = `variable:${local && actor ? actor.id : 'global'}:${name}`;
    hudWidgets.delete(key);
  }

  function dispatchTouch(target, actor, touched) {
    const handlers = touchHandlers.get(target) || [];
    handlers.forEach((handler) => withActor(actor, () => executeSafely(handler), touched));
  }

  function processContacts() {
    const contacts = new Set();
    const player = entities.player;
    if (frameWallContact) {
      const key = `${player.id}:${frameWallContact.id}`;
      contacts.add(key);
      state.currentCollision = 'wall';
      currentTouched = frameWallContact;
      metrics.anyCollision = true;
      metrics.wallChecked = true;
      metrics.wallContact = true;
      if (!activeContacts.has(key)) {
        dispatchTouch('wall', player, frameWallContact);
        dispatchTouch('player', player, frameWallContact);
      }
    }
    frameWallContact = null;
    const collidableKinds = ['coin', 'wall', 'enemy', 'goal'];
    for (const kind of collidableKinds) {
      for (const other of worldObjects[kind]) {
        if (other.active === false || !overlaps(player, other)) continue;
        const key = `${player.id}:${other.id}`;
        contacts.add(key);
        currentTouched = other;
        state.currentCollision = kind;
        metrics.anyCollision = true;
        if (kind === 'coin') metrics.coinCollision = true;
        if (kind === 'goal') metrics.goalReached = true;
        if (!activeContacts.has(key)) {
          dispatchTouch(kind, player, other);
          dispatchTouch('player', player, other);
        }
        if (kind === 'goal' && challenge.id === 0 && state.running) finishGame('win');
        if (kind === 'enemy' && performance.now() >= player.contactDamageAt) {
          player.contactDamageAt = performance.now() + 700;
          setStat('vidas', readStat('vidas', player) - 1, player);
        }
      }
    }
    for (const projectile of state.projectiles) {
      if (projectile.active === false) continue;
      const targets = projectile.origen === 'jugador'
        ? worldObjects.enemy.filter((actor) => actor.active !== false)
        : [player];
      for (const target of targets) {
        if (target.id === projectile.ownerId || !overlaps(projectile, target)) continue;
        const key = `${projectile.id}:${target.id}`;
        contacts.add(key);
        state.currentCollision = target.kind;
        metrics.anyCollision = true;
        currentTouched = projectile;
        dispatchTouch(target.kind, target, projectile);
        dispatchTouch(projectile.origen === 'jugador' ? 'projectile-player' : 'projectile-enemy', target, projectile);
        if (target.kind === 'enemy') {
          if (challenge.id === 5 && projectile.origen === 'jugador') {
            state.currentCollision = 'enemy';
            changeVariable('puntos', 1);
            respawnRandom('enemy');
            sound(760, 0.08);
          } else {
            setStat('vidas', readStat('vidas', target) - 1, target);
            if (target.vidas > 0) target.status = `${target.vidas} vida(s)`;
          }
        } else {
          setStat('vidas', readStat('vidas', target) - 1, target);
        }
        projectile.active = false;
        break;
      }
      const wall = projectile.active !== false
        ? worldObjects.wall.find((item) => item.active !== false && overlaps(projectile, item))
        : null;
      if (wall) {
        dispatchTouch('wall', wall, projectile);
        dispatchTouch(projectile.origen === 'jugador' ? 'projectile-player' : 'projectile-enemy', wall, projectile);
        wall.vida = Math.max(0, wall.vida - 1);
        if (wall.vida <= 0) wall.active = false;
        projectile.active = false;
      }
    }
    activeContacts.clear();
    contacts.forEach((key) => activeContacts.add(key));
  }

  function removeObject(which) {
    const actor = which === 'touched' ? currentTouched : currentActor;
    if (!actor || actor === entities.player) {
      showMessage('No se puede eliminar al jugador.');
      return;
    }
    actor.active = false;
  }

  function displayStat(stat, actorName, position) {
    const key = `${stat}:${actorName}:${position}`;
    hudWidgets.set(key, { stat, actorName, position });
  }

  function showActorStatus(text, actorName = 'self', seconds = 2) {
    const actor = resolveActor(actorName);
    if (!actor) return;
    actor.status = String(text).slice(0, 60);
    actor.statusUntil = performance.now() + Math.max(0.2, Math.min(60, Number(seconds) || 2)) * 1000;
  }

  function reloadAmmo(maximum, seconds) {
    const actor = currentActor || entities.player;
    if (actor.recargando) return;
    actor.municion_max = Math.max(1, Math.min(99, Number(maximum) || actor.municion_max));
    actor.recargando = true;
    actor.reloadAt = performance.now() + Math.max(0.2, Math.min(60, Number(seconds) || 2)) * 1000;
    showActorStatus('Recargando...', 'self', Number(seconds) || 2);
  }

  function shootProjectile(kind, directionName, speed, cost = 0, actor = currentActor || entities.player) {
    if (actor.municion <= 0) {
      withActor(actor, () => showActorStatus('Sin munición', 'self', 1.5));
      return false;
    }
    if (state.projectiles.length >= 100) {
      withActor(actor, () => showActorStatus('Hay demasiados proyectiles en pantalla', 'self', 1.5));
      return false;
    }
    if (!trySpend(actor, cost)) return false;
    actor.municion -= 1;
    if (actor === entities.player) variables.municion = actor.municion;
    const direction = directionName === 'target'
      ? (() => {
        const target = worldObjects.enemy.find((item) => item.active !== false) || entities.goal;
        const dx = target.x - actor.x;
        const dy = target.y - actor.y;
        const length = Math.hypot(dx, dy) || 1;
        return { x: dx / length, y: dy / length };
      })()
      : ({ right: { x: 1, y: 0 }, left: { x: -1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } }[directionName] || directionFor(actor));
    const projectile = {
      ...actorPosition(actor),
      id: `tc-projectile-${++nextActorId}`,
      kind: 'projectile',
      radius: 6,
      dx: direction.x,
      dy: direction.y,
      speed: Math.max(20, Math.min(1200, Number(speed) || 360)),
      origen: actor.kind === 'enemy' ? 'enemigo' : 'jugador',
      ownerId: actor.id,
      image: kind || 'proyectil',
      active: true
    };
    projectile.x += direction.x * ((Number(actor.radius) || 17) + 8);
    projectile.y += direction.y * ((Number(actor.radius) || 17) + 8);
    state.projectiles.push(projectile);
    if (actor.kind === 'player' && state.running) metrics.projectileFired = true;
    sound(actor.kind === 'enemy' ? 240 : 540, 0.05);
    notifyObjectives();
    return true;
  }

  function buildWall(kind, cost, distance, actorName, health) {
    const actor = resolveActor(actorName);
    if (!actor) return null;
    if (worldObjects.wall.filter((wall) => wall.active !== false).length >= 50) {
      withActor(actor, () => showActorStatus('Ya hay demasiadas paredes', 'self', 1.5));
      return null;
    }
    if (!trySpend(actor, cost)) return null;
    const direction = directionFor(actor);
    const wall = addWorldActor('wall', {
      x: actor.x + direction.x * Math.max(10, Number(distance) || 40),
      y: actor.y + direction.y * Math.max(10, Number(distance) || 40),
      width: 72,
      height: 20,
      vida: Math.max(1, Number(health) || 1),
      creado_por: actor.kind === 'enemy' ? 'enemigo' : 'jugador'
    });
    wall.image = kind || 'pared';
    return wall;
  }

  function buildTemporaryWall(kind, distance, actorName, seconds) {
    const wall = buildWall(kind, 0, distance, actorName, 99);
    if (wall) wall.expiresAt = performance.now() + Math.max(0.2, Math.min(120, Number(seconds) || 5)) * 1000;
    return wall;
  }

  function registerEnemyRoutine(seconds, action, callback) {
    enemyRoutines.push({
      interval: Math.max(200, Math.min(120000, Number(seconds) * 1000 || 2000)),
      action,
      callback: typeof callback === 'function' ? callback : null,
      nextAt: 0
    });
  }

  function registerEnemyDefense(range, distance, health) {
    enemyDefenses.push({
      range: Math.max(20, Math.min(500, Number(range) || 120)),
      distance: Math.max(10, Math.min(300, Number(distance) || 45)),
      health: Math.max(1, Math.min(99, Number(health) || 2))
    });
  }

  function updateActorBehaviors(now, delta) {
    for (const actor of [...worldObjects.player, ...worldObjects.enemy]) {
      if (actor.active === false) continue;
      if (actor.recargando && now >= actor.reloadAt) {
        actor.recargando = false;
        actor.municion = actor.municion_max;
        if (actor === entities.player) variables.municion = actor.municion;
        actor.status = '';
      }
      if (actor.patrol) {
        const nextX = actor.x + (actor.directionX || 1) * actor.speed * delta;
        const probe = { kind: actor.kind, active: true, x: nextX, y: actor.y, radius: actor.radius || 17 };
        const wall = worldObjects.wall.find((item) => item.active !== false && overlaps(probe, item));
        if (wall && ['wall', 'both'].includes(actor.bounce)) {
          actor.directionX *= -1;
        } else {
          actor.x = Math.max(actor.patrol.minX, Math.min(actor.patrol.maxX, nextX));
          if (actor.x <= actor.patrol.minX || actor.x >= actor.patrol.maxX) actor.directionX *= -1;
        }
        if (actor === entities.player) {
          state.x = actor.x;
          state.y = actor.y;
        }
      }
    }

    for (const routine of enemyRoutines) {
      if (!routine.nextAt) routine.nextAt = now + routine.interval;
      if (now < routine.nextAt) continue;
      routine.nextAt = now + routine.interval;
      for (const enemy of worldObjects.enemy.filter((item) => item.active !== false)) {
        withActor(enemy, () => {
          let action = routine.action;
          if (action === 'random') action = ['attack', 'cover', 'approach', 'retreat', 'patrol'][randomInt(0, 4)];
          if (action === 'attack') {
            if (enemy.municion <= 0) reloadAmmo(enemy.municion_max, 2);
            else {
              aimToward('player');
              shootProjectile('proyectil', 'target', 260, 0, enemy);
            }
          } else if (action === 'cover') {
            aimToward('player');
            buildTemporaryWall('wall', 42, 'self', 4);
          } else if (action === 'approach' || action === 'retreat') {
            aimToward('player');
            if (action === 'retreat') {
              enemy.directionX *= -1;
              enemy.directionY *= -1;
            }
            advanceActor(8);
          } else if (action === 'patrol') {
            setPatrol(90, canvas.width - 90);
          }
          if (routine.callback) executeSafely(routine.callback);
        });
      }
    }

    for (const enemy of worldObjects.enemy.filter((item) => item.active !== false)) {
      for (const defense of enemyDefenses) {
        const incoming = state.projectiles.find((projectile) =>
          projectile.active !== false &&
          projectile.origen === 'jugador' &&
          Math.hypot(projectile.x - enemy.x, projectile.y - enemy.y) <= defense.range
        );
        if (!incoming || now < enemy.defenseAt) continue;
        enemy.defenseAt = now + 1800;
        withActor(enemy, () => {
          aimToward('player');
          buildWall('wall', 0, defense.distance, 'self', defense.health);
        });
      }
    }
  }

  function finishGame(action) {
    if (action === 'next') {
      const link = document.getElementById('next-challenge-link');
      if (link && !link.hidden) {
        window.location.assign(link.href);
        return;
      }
      showMessage('Completa los objetivos para desbloquear el siguiente reto.');
    }
    endGame('victoria');
  }

  function loseGame(action) {
    if (action === 'restart') {
      resetGame(true);
      return;
    }
    endGame('game_over');
  }

  function setVariable(name, value) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) return;
    if (['monedas', 'vidas', 'municion', 'municion_max'].includes(name)) {
      setStat(name, numericValue);
      return;
    }
    variables[name] = numericValue;
    state.points = variables.puntos;
    if (name === 'puntos' && numericValue > 0 && state.currentCollision === 'coin') {
      metrics.scoreAfterCoin = true;
      respawnRandom('coin');
      sound(760, 0.09);
    }
    if (name === 'vidas' && numericValue < 3 && state.currentCollision === 'enemy') {
      metrics.lostLife = true;
      sound(180, 0.12);
    }
    notifyObjectives();
  }

  function getVariable(name) {
    if (['monedas', 'vidas', 'municion', 'municion_max'].includes(name)) {
      return readStat(name);
    }
    return Object.prototype.hasOwnProperty.call(variables, name) ? variables[name] : 0;
  }

  function changeVariable(name, amount) {
    setVariable(name, getVariable(name) + Number(amount || 0));
  }

  function randomInt(minimum, maximum) {
    const min = Math.ceil(Number(minimum));
    const max = Math.floor(Number(maximum));
    if (!Number.isFinite(min) || !Number.isFinite(max)) return 0;
    return Math.floor(Math.random() * (Math.max(min, max) - min + 1)) + min;
  }

  function respawnRandom(target) {
    const entity = (worldObjects[target] || []).find((item) => item.active !== false);
    if (!entity) return;
    const padding = target === 'wall' ? entity.width : 30;
    entity.x = padding + Math.random() * (canvas.width - padding * 2);
    entity.y = 30 + Math.random() * (canvas.height - 60);
    if (state.running) metrics.randomRespawn = true;
    notifyObjectives();
  }

  function fireProjectile() {
    const direction = keyDirection(state.currentEventKey) || 'right';
    return shootProjectile('proyectil', direction, 340, 0, entities.player);
  }

  function showMessage(value) {
    state.message = String(value);
    state.messageUntil = performance.now() + 4500;
    if (state.running && metrics.goalReached) metrics.goalMessage = true;
    notifyObjectives();
  }

  function showDialogue(actor, text, seconds) {
    state.dialogue = {
      actor,
      text: String(text).slice(0, 120),
      expires: performance.now() + Math.max(1, Math.min(20, Number(seconds) || 2)) * 1000
    };
  }

  function createMenu(title) {
    state.menu = { title: String(title).slice(0, 60), options: pendingMenuOptions.splice(0, 6) };
    nextMenuOptionY = 0;
  }

  function addMenuOption(label) {
    const option = String(label).slice(0, 40);
    if (state.menu) {
      if (state.menu.options.length >= 6) return;
      state.menu.options.push(option);
    } else {
      if (pendingMenuOptions.length >= 6) return;
      pendingMenuOptions.push(option);
    }
    nextMenuOptionY += 42;
  }

  function onMenuChoice(label, callback) {
    menuHandlers.set(String(label), callback);
  }

  function chooseMenuOption(label) {
    const handler = menuHandlers.get(label);
    state.menu = null;
    if (handler) executeSafely(handler);
  }

  function setRunButtonRunning(running) {
    const button = document.getElementById('run-button');
    button.innerHTML = running
      ? '<span aria-hidden="true">■</span> Detener'
      : '<span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd>';
    button.title = running ? 'Detener ejecución' : 'Probar (Espacio)';
    button.setAttribute('aria-label', running ? 'Detener ejecución' : 'Probar');
  }

  function startGame() {
    state.ended = false;
    state.running = true;
    setRunButtonRunning(true);
    state.lastRun = performance.now();
    for (const callback of startHandlers) executeSafely(callback);
    (eventHandlers.get('flag') || []).forEach((handler) => {
      actorsForEventTarget(handler.target).forEach((actor) => launchRunner(handler.callback, actor));
    });
    runListeners.forEach((listener) => listener());
    notifyObjectives();
    sound(620);
    if (animationFrameId === null) animationFrameId = window.requestAnimationFrame(frame);
  }

  function endGame(result) {
    if (result === 'victoria' && metrics.goalReached) metrics.goalMessage = true;
    state.running = false;
    state.ended = true;
    setRunButtonRunning(false);
    state.message = result === 'victoria' ? '¡Victoria!' : 'Game Over';
    state.messageUntil = Infinity;
    if (result === 'game_over') metrics.gameOver = true;
    sound(result === 'victoria' ? 880 : 190, 0.18);
    notifyObjectives();
  }

  function executeSafely(callback) {
    loopIterations = 0;
    try {
      callback();
    } catch (error) {
      console.error('Error en el programa de bloques:', error);
      state.running = false;
      setRunButtonRunning(false);
    }
  }

  function configure(code) {
    codeToRun = code;
    keys.clear();
    startHandlers.length = 0;
    tickHandlers.length = 0;
    eventHandlers.clear();
    touchHandlers.clear();
    coinSpawners.length = 0;
    enemyRoutines.length = 0;
    enemyDefenses.length = 0;
    hudWidgets.clear();
    heldDirections.clear();
    pressedKeys.clear();
    state.menu = null;
    menuHandlers.clear();
    pendingMenuOptions.length = 0;
    loopIterations = 0;
    try {
      const execute = new Function(
        'registerEvent', 'registerKeyFor', 'runnerActive', 'waitSeconds', 'waitFrame', 'runForever',
        'stopRunner', 'resetGame', 'broadcast', 'createClone', 'deleteClone',
        'moveSteps', 'turnActor', 'goToActor', 'glideActor', 'pointDirection', 'pointTowards',
        'changeCoordinate', 'setCoordinate', 'getCoordinate', 'getDirection', 'bounceAtEdge',
        'setRotationStyle', 'say', 'sayFor', 'setCostume', 'nextCostume', 'setBackdrop',
        'nextBackdrop', 'changeSize', 'setSize', 'setVisible', 'setLayer', 'playSound',
        'stopSounds', 'isTouchingFor', 'distanceTo', 'isKeyPressed', 'timerSeconds',
        'resetTimer', 'getVariableFor', 'setVariableFor', 'changeVariableFor',
        'showVariable', 'hideVariable',
        'registerKey', 'onStart', 'onTick', 'movePlayer', 'releaseKey', 'tcLoopGuard',
        'ifTouching', 'touching', 'respawnRandom', 'fireProjectile', 'changeVariable',
        'setVariable', 'getVariable', 'randomInt', 'showMessage', 'showDialogue',
        'createMenu', 'addMenuOption', 'onMenuChoice', 'startGame', 'endGame', 'markRepeat',
        'registerCoinSpawner', 'setStat', 'changeStat', 'ifCurrencyAtLeast',
        'cooldownReady', 'shootProjectile', 'buildWall', 'buildTemporaryWall',
        'aimToward', 'advanceActor', 'setPatrol', 'setBounce', 'registerTouch',
        'isTouching', 'removeObject', 'displayStat', 'showActorStatus',
        'registerEnemyRoutine', 'reloadAmmo', 'registerEnemyDefense', 'finishGame', 'loseGame',
        `"use strict"; let tcActor = null; let tcRunner = null; try {\n${code}\n} catch (error) { console.error('Error en los bloques:', error); }`
      );
      execute(
        registerEvent, registerKeyFor, runnerActive, waitSeconds, waitFrame, runForever,
        stopRunner, resetGame, broadcast, createClone, deleteClone,
        moveSteps, turnActor, goToActor, glideActor, pointDirection, pointTowards,
        changeCoordinate, setCoordinate, getCoordinate, getDirection, bounceAtEdge,
        setRotationStyle, say, sayFor, setCostume, nextCostume, setBackdrop,
        nextBackdrop, changeSize, setSize, setVisible, setLayer, playSound,
        stopSounds, isTouchingFor, distanceTo, isKeyPressed, timerSeconds,
        resetTimer, getVariableFor, setVariableFor, changeVariableFor,
        showVariable, hideVariable,
        registerKey, registerStart, registerTick, movePlayer, releaseKey, guardLoop,
        ifTouching, touching, respawnRandom, fireProjectile, changeVariable,
        setVariable, getVariable, randomInt, showMessage, showDialogue,
        createMenu, addMenuOption, onMenuChoice, startGame, endGame,
        () => {
          if (state.running) metrics.repeatExecuted = true;
          notifyObjectives();
        },
        registerCoinSpawner, setStat, changeStat, ifCurrencyAtLeast,
        cooldownReady, shootProjectile, buildWall, buildTemporaryWall,
        aimToward, advanceActor, setPatrol, setBounce, registerTouch,
        isTouching, removeObject, displayStat, showActorStatus,
        registerEnemyRoutine, reloadAmmo, registerEnemyDefense, finishGame, loseGame
      );
      return true;
    } catch (error) {
      console.error('No se pudo preparar el programa de bloques:', error);
      return false;
    }
  }

  function restoreEntityPositions() {
    const configurations = {
      player: initialWorld.player || {},
      coin: configuredCoin || {},
      wall: configuredWall || {},
      goal: configuredGoal || {},
      enemy: configuredEnemy || {}
    };
    const positions = {
      player: startPosition,
      coin: coinPoint,
      wall: wallPoint,
      goal: goalPoint,
      enemy: enemyPoint
    };
    for (const kind of ['player', 'coin', 'wall', 'goal', 'enemy']) {
      const shape = kind === 'wall'
        ? { radius: 8, width: 110, height: 22 }
        : { radius: kind === 'coin' ? 13 : (kind === 'goal' ? 18 : 17), width: 34, height: 34 };
      const restored = decorateActor(kind, {
        ...shape,
        ...configurations[kind],
        x: positions[kind].x,
        y: positions[kind].y
      }, false);
      entities[kind] = restored;
      worldObjects[kind].splice(0, worldObjects[kind].length, restored);
    }
    if (Array.isArray(initialWorld.coins)) initialWorld.coins.slice(1, 21).forEach((item) => addWorldActor('coin', item, false));
    if (Array.isArray(initialWorld.walls)) initialWorld.walls.slice(1, 21).forEach((item) => addWorldActor('wall', item, false));
    if (Array.isArray(initialWorld.enemies)) initialWorld.enemies.slice(1, 10).forEach((item) => addWorldActor('enemy', item, false));
    state.projectiles.length = 0;
    worldObjects.stage.splice(0, worldObjects.stage.length, stageActor);
    stageActor.visible = true;
    stageActor.size = 100;
    stageActor.image = 'fondo';
    stageActor.status = '';
    stageActor.statusUntil = 0;
    stageActor.localVariables = {};
    activeContacts.clear();
    currentActor = entities.player;
    currentTouched = null;
    frameWallContact = null;
    variables.vidas = entities.player.vidas;
    variables.monedas = entities.player.monedas;
    variables.municion = entities.player.municion;
    variables.municion_max = entities.player.municion_max;
  }

  function resetGame(restart = false) {
    const hadGameOver = metrics.gameOver;
    runGeneration += 1;
    runners.forEach((runner) => { runner.stopped = true; });
    runners.clear();
    timers.forEach((cancel, timeout) => {
      window.clearTimeout(timeout);
      cancel();
    });
    timers.clear();
    if (animationFrameId !== null) {
      window.cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    stopSounds();
    state.running = false;
    setRunButtonRunning(false);
    state.ended = false;
    state.x = startPosition.x;
    state.y = startPosition.y;
    state.points = 0;
    state.message = '';
    state.messageUntil = 0;
    state.dialogue = null;
    state.menu = null;
    state.currentEventKey = null;
    state.currentCollision = null;
    state.lastFrame = 0;
    state.projectiles.length = 0;
    menuHandlers.clear();
    pendingMenuOptions.length = 0;
    messageQueue.length = 0;
    coinSpawners.length = 0;
    enemyRoutines.length = 0;
    enemyDefenses.length = 0;
    tickHandlers.length = 0;
    hudWidgets.clear();
    variables.puntos = 0;
    Object.keys(variables).forEach((name) => {
      if (!['puntos', 'vidas', 'monedas', 'municion', 'municion_max'].includes(name)) delete variables[name];
    });
    Object.entries(initialGlobalVariables).forEach(([name, value]) => {
      if (Number.isFinite(Number(value))) variables[name] = Number(value);
    });
    restoreEntityPositions();
    stageBackdrop = 'fondo';
    pressedKeys.clear();
    heldDirections.clear();
    metrics.keyTriggered = false;
    metrics.directionsMoved.clear();
    metrics.moved = false;
    metrics.coinCollision = false;
    metrics.wallChecked = false;
    metrics.wallBlocked = false;
    metrics.wallContact = false;
    metrics.goalReached = false;
    metrics.goalMessage = false;
    metrics.repeatExecuted = false;
    metrics.randomRespawn = false;
    metrics.lostLife = false;
    metrics.projectileFired = false;
    metrics.anyCollision = false;
    metrics.gameOver = restart && hadGameOver;
    metrics.restarted = restart && hadGameOver;
    metrics.scoreAfterCoin = false;
    metrics.allDirections = false;
    resetTimer();
    loopIterations = 0;
    updateHud();
    notifyObjectives();
    draw();
    if (restart) {
      if (configure(codeToRun)) startGame();
    }
  }

  function reset() {
    resetGame(false);
  }

  function drawImageOrShape(name, x, y, width, height, shape) {
    const image = images[name] || images[assetAliases[name]];
    if (image && image.complete && image.naturalWidth) {
      context.drawImage(image, x - width / 2, y - height / 2, width, height);
      return;
    }
    shape();
  }

  function drawBackground() {
    const background = !stageActor.visible || stageBackdrop === 'default'
      ? null
      : (images[stageBackdrop] || images.fondo);
    if (background && background.complete && background.naturalWidth) {
      context.drawImage(background, 0, 0, canvas.width, canvas.height);
      return;
    }
    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#e8f4ff');
    gradient.addColorStop(1, '#f4efff');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = 'rgba(86, 104, 170, .08)';
    for (let x = 0; x < canvas.width; x += 32) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, canvas.height); context.stroke();
    }
    for (let y = 0; y < canvas.height; y += 32) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke();
    }
  }

  function drawPlayer() {
    const actor = entities.player;
    if (actor.visible === false) return;
    const image = images[actor.image] || images.jugador;
    const scale = (Number(actor.size) || 100) / 100;
    if (image && image.complete && image.naturalWidth) {
      context.save();
      context.translate(actor.x, actor.y);
      if (actor.rotationStyle !== 'none') context.rotate(Math.atan2(actor.directionY, actor.directionX) + Math.PI / 2);
      if (challenge.id === 1 && image.naturalWidth > canvas.width * 2) {
        context.drawImage(image, 820, 180, 1090, 1300, -36 * scale, -42 * scale, 72 * scale, 84 * scale);
      } else {
        context.drawImage(image, -22 * scale, -24 * scale, 44 * scale, 48 * scale);
      }
      context.restore();
      return;
    }
    context.fillStyle = '#6558e8';
    context.beginPath(); context.roundRect(actor.x - 17 * scale, actor.y - 17 * scale, 34 * scale, 34 * scale, 10); context.fill();
    context.fillStyle = '#fff';
    context.beginPath();
    context.arc(actor.x - 5 * scale, actor.y - 3 * scale, 2 * scale, 0, Math.PI * 2);
    context.arc(actor.x + 5 * scale, actor.y - 3 * scale, 2 * scale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#fff'; context.lineWidth = 2 * scale;
    context.beginPath(); context.arc(actor.x, actor.y + 3 * scale, 6 * scale, 0.15, Math.PI - 0.15); context.stroke();
  }

  function drawActorOverlay(entity) {
    if (!entity || entity.active === false || entity.visible === false) return;
    if (entity.status && (!entity.statusUntil || performance.now() < entity.statusUntil)) {
      context.font = '600 11px sans-serif';
      const width = Math.min(170, Math.max(70, context.measureText(entity.status).width + 18));
      context.fillStyle = 'rgba(255,255,255,.94)';
      context.beginPath();
      context.roundRect(entity.x - width / 2, entity.y - (entity.radius || 12) - 25, width, 22, 7);
      context.fill();
      context.fillStyle = '#30364a';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(entity.status, entity.x, entity.y - (entity.radius || 12) - 14, width - 10);
    }
    if (entity.kind === 'enemy' || entity.kind === 'player' || entity.kind === 'wall') {
      const current = entity.kind === 'wall' ? entity.vida : entity.vidas;
      const max = entity.kind === 'wall'
        ? Math.max(1, Number(entity.maxVida) || 3)
        : Math.max(1, Number(entity.maxVidas) || 3);
      const width = entity.kind === 'wall' ? 42 : 38;
      const y = entity.y + (entity.radius || 10) + 8;
      context.fillStyle = 'rgba(35,38,61,.6)';
      context.fillRect(entity.x - width / 2, y, width, 4);
      context.fillStyle = current <= 1 ? '#ef5962' : '#53c991';
      context.fillRect(entity.x - width / 2, y, width * Math.max(0, Math.min(1, current / max)), 4);
    }
  }

  function drawObject(name, entity = entities[name]) {
    if (!entity || entity.active === false || entity.visible === false) return;
    const imageName = entity.image || name;
    const scale = (Number(entity.size) || 100) / 100;
    if (name === 'coin') {
      drawImageOrShape(imageName, entity.x, entity.y, 30 * scale, 30 * scale, () => {
        context.fillStyle = '#f5bd35'; context.beginPath(); context.arc(entity.x, entity.y, entity.radius * scale, 0, Math.PI * 2); context.fill();
        context.fillStyle = '#fff4bd'; context.font = 'bold 15px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
        context.fillText('$', entity.x, entity.y);
      });
    } else if (name === 'wall') {
      drawImageOrShape(imageName, entity.x, entity.y, entity.width * scale, entity.height * scale, () => {
        context.fillStyle = '#59627e'; context.beginPath();
        context.roundRect(entity.x - entity.width * scale / 2, entity.y - entity.height * scale / 2, entity.width * scale, entity.height * scale, 7); context.fill();
      });
    } else if (name === 'goal') {
      drawImageOrShape(imageName, entity.x, entity.y, 38 * scale, 38 * scale, () => {
        context.fillStyle = '#56c99a'; context.beginPath(); context.arc(entity.x, entity.y, entity.radius * scale, 0, Math.PI * 2); context.fill();
        context.fillStyle = '#fff'; context.font = 'bold 12px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
        context.fillText('★', entity.x, entity.y);
      });
    } else if (name === 'enemy') {
      drawImageOrShape(imageName, entity.x, entity.y, 38 * scale, 38 * scale, () => {
        context.fillStyle = '#ee6b72'; context.beginPath(); context.arc(entity.x, entity.y, entity.radius * scale, 0, Math.PI * 2); context.fill();
        context.fillStyle = '#fff'; context.beginPath();
        context.arc(entity.x - 5, entity.y - 2, 2, 0, Math.PI * 2);
        context.arc(entity.x + 5, entity.y - 2, 2, 0, Math.PI * 2);
        context.fill();
      });
    }
    drawActorOverlay(entity);
  }

  function drawHud() {
    const freeMode = challenge.id === 0;
    const width = freeMode ? 255 : 150;
    context.fillStyle = 'rgba(255,255,255,.92)';
    context.beginPath(); context.roundRect(12, 12, width, 34, 9); context.fill();
    context.fillStyle = '#383b57'; context.font = '600 13px sans-serif'; context.textAlign = 'left'; context.textBaseline = 'middle';
    const hudText = freeMode
      ? `Puntos ${variables.puntos} · Vidas ${entities.player.vidas} · $${entities.player.monedas} · Mun. ${entities.player.municion}/${entities.player.municion_max}`
      : `Puntos: ${variables.puntos}   Vidas: ${variables.vidas}`;
    context.fillText(hudText, 22, 29, width - 18);
    let hudY = 58;
    for (const widget of hudWidgets.values()) {
      const actor = widget.actor || resolveActor(widget.actorName);
      const stat = widget.variable || widget.stat;
      const value = widget.variable
        ? getVariableFor(widget.variable, actor, widget.local)
        : readStat(widget.stat, actor || entities.player);
      const label = `${stat}: ${value}`;
      if (widget.position === 'above' && actor && actor.kind !== 'stage') {
        context.font = '600 12px sans-serif';
        context.fillStyle = '#272b3f';
        context.textAlign = 'center';
        context.fillText(label, actor.x, actor.y - 30);
      } else {
        const x = widget.position === 'corner' ? canvas.width - 128 : 22;
        context.font = '600 12px sans-serif';
        context.textAlign = 'left';
        context.fillStyle = '#30364a';
        context.fillText(label, x, hudY);
        hudY += 18;
      }
    }
    if (state.message && performance.now() < state.messageUntil) {
      context.fillStyle = 'rgba(35,38,61,.88)';
      context.beginPath(); context.roundRect(canvas.width / 2 - 150, 55, 300, 38, 10); context.fill();
      context.fillStyle = '#fff'; context.font = '600 14px sans-serif'; context.textAlign = 'center';
      context.fillText(state.message, canvas.width / 2, 74);
    }
  }

  function drawDialogue() {
    if (!state.dialogue || performance.now() > state.dialogue.expires) return;
    const actor = actorPosition(state.dialogue.actor);
    if (!actor) return;
    const text = state.dialogue.text;
    context.font = '12px sans-serif';
    const width = Math.min(210, Math.max(92, context.measureText(text).width + 24));
    const height = 37;
    const left = Math.max(6, Math.min(canvas.width - width - 6, actor.x - width / 2));
    const top = actor.y < 75 ? Math.min(canvas.height - height - 20, actor.y + 24) : Math.max(6, actor.y - height - 25);
    const belowActor = actor.y < 75;
    context.fillStyle = '#fff';
    context.strokeStyle = '#58536f';
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(left, top, width, height, 12);
    context.fill(); context.stroke();
    const tipX = Math.max(left + 15, Math.min(left + width - 15, actor.x));
    context.beginPath();
    if (belowActor) {
      context.moveTo(tipX - 7, top); context.lineTo(tipX, top - 10); context.lineTo(tipX + 7, top);
    } else {
      context.moveTo(tipX - 7, top + height); context.lineTo(tipX, top + height + 10); context.lineTo(tipX + 7, top + height);
    }
    context.closePath(); context.fill(); context.stroke();
    context.fillStyle = '#34334a'; context.font = '12px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
    context.fillText(text, left + width / 2, top + height / 2, width - 14);
  }

  function menuLayout() {
    const menu = state.menu;
    if (!menu) return null;
    const width = Math.min(340, canvas.width - 44);
    const height = 72 + menu.options.length * 42;
    const x = (canvas.width - width) / 2;
    const y = (canvas.height - height) / 2;
    return { x, y, width, height, optionX: x + 18, optionY: y + 55, optionWidth: width - 36, optionHeight: 34 };
  }

  function drawMenu() {
    const layout = menuLayout();
    if (!layout) return;
    context.fillStyle = 'rgba(25,27,45,.62)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#fff';
    context.beginPath(); context.roundRect(layout.x, layout.y, layout.width, layout.height, 16); context.fill();
    context.fillStyle = '#252944'; context.font = '700 17px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
    context.fillText(state.menu.title, canvas.width / 2, layout.y + 29, layout.width - 24);
    state.menu.options.forEach((option, index) => {
      const y = layout.optionY + index * 42;
      context.fillStyle = '#6658e8';
      context.beginPath(); context.roundRect(layout.optionX, y, layout.optionWidth, layout.optionHeight, 8); context.fill();
      context.fillStyle = '#fff'; context.font = '600 12px sans-serif';
      context.fillText(option, canvas.width / 2, y + layout.optionHeight / 2, layout.optionWidth - 14);
    });
  }

  function updateHud() {
    const text = challenge.id === 0
      ? `Puntos: ${variables.puntos} · Vidas: ${entities.player.vidas} · Monedas: ${entities.player.monedas} · Munición: ${entities.player.municion}/${entities.player.municion_max}`
      : `Puntos: ${variables.puntos} · Vidas: ${variables.vidas}`;
    document.getElementById('game-score').textContent = text;
  }

  function draw() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawBackground();
    if (challenge.id === 0 || challenge.id === 2 || challenge.id === 5) drawObject('coin');
    if (challenge.id === 0 || challenge.id === 3) { drawObject('wall'); drawObject('goal'); }
    if (challenge.id === 0 || challenge.id === 4 || challenge.id === 5) drawObject('enemy');
    for (const kind of ['coin', 'wall', 'goal', 'enemy']) {
      worldObjects[kind].slice(1).sort((a, b) => a.layer - b.layer).forEach((actor) => drawObject(kind, actor));
    }
    state.projectiles.filter((projectile) => projectile.active !== false).forEach((projectile) => {
      if (projectile.visible === false) return;
      drawImageOrShape(projectile.image || 'proyectil', projectile.x, projectile.y, 18, 18, () => {
        context.fillStyle = projectile.origen === 'enemigo' ? '#fa777d' : '#72d9ff';
        context.beginPath(); context.arc(projectile.x, projectile.y, 6, 0, Math.PI * 2); context.fill();
      });
    });
    drawPlayer();
    drawActorOverlay(entities.player);
    drawHud();
    drawDialogue();
    drawMenu();
  }

  function moveEntities(delta) {
    let dx = 0;
    let dy = 0;
    if (heldDirections.has('left')) dx -= 1;
    if (heldDirections.has('right')) dx += 1;
    if (heldDirections.has('up')) dy -= 1;
    if (heldDirections.has('down')) dy += 1;
    if (!dx && !dy) return;
    const directionLength = Math.hypot(dx, dy) || 1;
    entities.player.directionX = dx / directionLength;
    entities.player.directionY = dy / directionLength;
    const scale = state.speed * delta / Math.hypot(dx, dy);
    const nextX = Math.max(20, Math.min(canvas.width - 20, state.x + dx * scale));
    const nextY = Math.max(20, Math.min(canvas.height - 20, state.y + dy * scale));
    if ((challenge.id === 0 || challenge.id === 3) && collisionWith('wall', nextX, nextY)) {
      metrics.wallBlocked = true;
      metrics.wallContact = true;
      frameWallContact = currentTouched;
      notifyObjectives();
      return;
    }
    state.x = nextX;
    state.y = nextY;
    entities.player.x = state.x;
    entities.player.y = state.y;
    metrics.moved = true;
    heldDirections.forEach((_, direction) => metrics.directionsMoved.add(direction));
    metrics.allDirections = ['up', 'down', 'left', 'right'].every((direction) => metrics.directionsMoved.has(direction));
    notifyObjectives();
  }

  function frame(time) {
    const delta = Math.min((time - state.lastFrame) / 1000 || 0, 0.05);
    state.lastFrame = time;
    if (state.running) {
      loopIterations = 0;
      state.currentCollision = null;
      updateCoinSpawners(time);
      updateActorBehaviors(time, delta);
      moveEntities(delta);
      tickHandlers.forEach((callback) => executeSafely(callback));
      state.projectiles.forEach((projectile) => {
        if (projectile.active === false) return;
        projectile.x += projectile.dx * projectile.speed * delta;
        projectile.y += projectile.dy * projectile.speed * delta;
        if (
          projectile.x <= 0 || projectile.x >= canvas.width ||
          projectile.y <= 0 || projectile.y >= canvas.height
        ) projectile.active = false;
      });
      processContacts();
      worldObjects.wall.forEach((wall) => {
        if (wall.expiresAt && time >= wall.expiresAt) wall.active = false;
      });
      state.projectiles.splice(0, state.projectiles.length, ...state.projectiles.filter((projectile) => projectile.active !== false));
      for (const kind of ['coin', 'wall', 'enemy']) {
        const actors = worldObjects[kind];
        for (let index = actors.length - 1; index > 0; index--) {
          if (actors[index].active === false) actors.splice(index, 1);
        }
      }
    }
    updateHud();
    draw();
    if (state.running) animationFrameId = window.requestAnimationFrame(frame);
    else animationFrameId = null;
  }

  window.addEventListener('keydown', (event) => {
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (event.code === 'Space' && !event.repeat && !keys.has('Space') && !state.running) {
      event.preventDefault();
      document.getElementById('run-button').click();
      return;
    }
    const handlers = keys.get(event.code) || [];
    const alreadyPressed = pressedKeys.has(event.code);
    if (!event.repeat) pressedKeys.add(event.code);
    if (!handlers.length) return;
    event.preventDefault();
    if (event.repeat || alreadyPressed || !state.running) return;
    metrics.keyTriggered = true;
    const direction = keyDirection(event.code);
    if (direction) metrics.directionsMoved.add(direction);
    handlers.forEach((handler) => {
      if (handler.asynchronous) {
        if (handler.target === 'self') {
          launchRunner(handler.callback, currentActor || entities.player);
        } else {
          actorsForEventTarget(handler.target).forEach((actor) => launchRunner(handler.callback, actor));
        }
        return;
      }
      executeSafely(() => withActor(handler.actor, () => {
        state.currentEventKey = event.code;
        try {
          handler.callback();
        } finally {
          state.currentEventKey = null;
        }
      }));
    });
    notifyObjectives();
  });

  window.addEventListener('keyup', (event) => {
    if (pressedKeys.has(event.code)) {
      pressedKeys.delete(event.code);
      releaseKey(event.code);
    }
  });
  window.addEventListener('blur', () => {
    pressedKeys.forEach(releaseKey);
    pressedKeys.clear();
  });

  canvas.addEventListener('click', (event) => {
    const layout = menuLayout();
    if (!layout || !state.menu) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    state.menu.options.forEach((option, index) => {
      const optionY = layout.optionY + index * 42;
      if (x >= layout.optionX && x <= layout.optionX + layout.optionWidth &&
          y >= optionY && y <= optionY + layout.optionHeight) chooseMenuOption(option);
    });
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !state.running || state.menu) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    mousePosition = {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height
    };
    const handlers = keys.get('MouseLeft') || [];
    handlers.forEach((handler) => {
      metrics.keyTriggered = true;
      executeSafely(() => withActor(handler.actor, () => {
        state.currentEventKey = 'MouseLeft';
        try { handler.callback(); } finally { state.currentEventKey = null; }
      }));
    });
    const actors = ['projectile', 'enemy', 'goal', 'wall', 'coin', 'player']
      .flatMap((kind) => actorsForEventTarget(kind))
      .filter((actor) => actor.visible !== false && overlaps(actor, { ...mousePosition, radius: 8, active: true }))
      .sort((a, b) => b.layer - a.layer);
    const clicked = actors[0] || stageActor;
    (eventHandlers.get('click') || []).forEach((handler) => {
      if (handler.target === clicked.kind) launchRunner(handler.callback, clicked);
    });
    notifyObjectives();
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mousePosition = {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height
    };
  });

  document.getElementById('run-button').addEventListener('click', () => {
    if (state.running) {
      resetGame(false);
      return;
    }
    resetGame(false);
    if (!configure(codeToRun)) return;
    startGame();
  });

  window.TramaGame = {
    getVariable,
    registerObjectiveListener(listener) { objectiveListeners.add(listener); },
    registerRunListener(listener) { runListeners.add(listener); },
    getObjectiveChecks: goalValues,
    setCustomAssets(assets) {
      if (challenge.id !== 0 || !assets || typeof assets !== 'object') return;
      ['fondo', 'jugador', 'moneda', 'pared', 'enemigo', 'meta', 'proyectil'].forEach((name) => {
        loadImage(name, typeof assets[name] === 'string' ? assets[name] : '');
      });
      draw();
    },
    runCode(code) {
      codeToRun = code;
      if (state.running) {
        resetGame(false);
      }
    },
    movePlayer,
    releaseKey,
    ifTouching,
    touching,
    respawnRandom,
    fireProjectile,
    changeVariable,
    setVariable,
    randomInt,
    showMessage,
    showDialogue,
    createMenu,
    addMenuOption,
    onMenuChoice,
    startGame,
    endGame,
    markRepeat() {
      if (state.running) metrics.repeatExecuted = true;
      notifyObjectives();
    },
    restoreCompleted() {
      metrics.keyTriggered = true;
      metrics.directionsMoved = new Set(['up', 'down', 'left', 'right']);
      metrics.moved = true;
      metrics.coinCollision = true;
      metrics.wallChecked = true;
      metrics.wallBlocked = true;
      metrics.goalReached = true;
      metrics.goalMessage = true;
      metrics.wallContact = true;
      metrics.repeatExecuted = true;
      metrics.randomRespawn = true;
      metrics.lostLife = true;
      metrics.projectileFired = true;
      metrics.anyCollision = true;
      metrics.gameOver = true;
      metrics.scoreAfterCoin = true;
      metrics.allDirections = true;
      metrics.restarted = true;
      state.lastRun = performance.now() || 1;
      notifyObjectives();
    },
    reset,
    resetGame,
    timerSeconds,
    getVariableFor
  };

  document.getElementById('reset-button').addEventListener('click', () => {
    reset();
    codeToRun = '';
    setRunButtonRunning(false);
    sound(350);
  });

  updateHud();
  notifyObjectives();
  draw();
})();
