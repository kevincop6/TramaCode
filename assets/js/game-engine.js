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
  const startPosition = challenge.id === 0 || challenge.id === 3
    ? { x: 70, y: 70 }
    : { x: 320, y: 200 };
  const entities = {
    player: { x: startPosition.x, y: startPosition.y, radius: 17 },
    coin: { x: 145, y: 110, radius: 13 },
    wall: { x: 320, y: 205, width: 110, height: 22 },
    goal: { x: 555, y: 325, radius: 18 },
    enemy: { x: 475, y: 140, radius: 17 }
  };
  const variables = { puntos: 0, vidas: 3 };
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
  const startHandlers = [];
  const tickHandlers = [];
  const menuHandlers = new Map();
  const pendingMenuOptions = [];
  const objectiveListeners = new Set();
  const runListeners = new Set();
  let audioContext;
  let codeToRun = '';
  let loopIterations = 0;
  let nextMenuOptionY = 0;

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
    handlers.push(callback);
    keys.set(key, handlers);
  }

  function registerStart(callback) {
    startHandlers.push(callback);
  }

  function registerTick(callback) {
    tickHandlers.push(callback);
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

  function collisionWith(target, x = state.x, y = state.y) {
    const entity = entities[target];
    if (!entity) return false;
    if (target === 'wall') {
      const hit = x + 17 > entity.x - entity.width / 2 &&
        x - 17 < entity.x + entity.width / 2 &&
        y + 17 > entity.y - entity.height / 2 &&
        y - 17 < entity.y + entity.height / 2;
      if (hit && state.running) metrics.anyCollision = true;
      return hit;
    }
    const hit = Math.hypot(x - entity.x, y - entity.y) < entity.radius + 17;
    if (hit && state.running) {
      state.currentCollision = target;
      metrics.anyCollision = true;
      if (target === 'coin') metrics.coinCollision = true;
      if (target === 'goal') metrics.goalReached = true;
    }
    return hit;
  }

  function touching(target) {
    const hit = target === 'wall' ? collisionWith(target) || metrics.wallContact : collisionWith(target);
    if (target === 'wall' && hit && state.running) metrics.wallChecked = true;
    return hit;
  }

  function ifTouching(target, callback) {
    if (touching(target)) callback();
  }

  function setVariable(name, value) {
    if (!Object.prototype.hasOwnProperty.call(variables, name)) return;
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) return;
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
    const entity = entities[target];
    if (!entity) return;
    const padding = target === 'wall' ? entity.width : 30;
    entity.x = padding + Math.random() * (canvas.width - padding * 2);
    entity.y = 30 + Math.random() * (canvas.height - 60);
    if (state.running) metrics.randomRespawn = true;
    notifyObjectives();
  }

  function fireProjectile() {
    const direction = keyDirection(state.currentEventKey) || 'right';
    const vectors = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const [dx, dy] = vectors[direction];
    state.projectiles.push({ x: state.x, y: state.y, dx, dy });
    if (state.running) metrics.projectileFired = true;
    sound(540, 0.05);
    notifyObjectives();
  }

  function showMessage(value) {
    state.message = String(value);
    state.messageUntil = performance.now() + 4500;
    if (state.running && metrics.goalReached) metrics.goalMessage = true;
    notifyObjectives();
  }

  function actorPosition(actor) {
    return actor === 'player' ? { x: state.x, y: state.y } : entities[actor];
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

  function startGame() {
    state.ended = false;
    state.running = true;
    state.lastRun = performance.now();
    for (const callback of startHandlers) executeSafely(callback);
    runListeners.forEach((listener) => listener());
    notifyObjectives();
    sound(620);
  }

  function endGame(result) {
    if (result === 'victoria' && metrics.goalReached) metrics.goalMessage = true;
    state.running = false;
    state.ended = true;
    document.getElementById('run-button').innerHTML = '<span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd>';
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
    }
  }

  function configure(code) {
    codeToRun = code;
    keys.clear();
    startHandlers.length = 0;
    tickHandlers.length = 0;
    heldDirections.clear();
    pressedKeys.clear();
    state.menu = null;
    menuHandlers.clear();
    pendingMenuOptions.length = 0;
    loopIterations = 0;
    try {
      const execute = new Function(
        'registerKey', 'onStart', 'onTick', 'movePlayer', 'releaseKey', 'tcLoopGuard',
        'ifTouching', 'touching', 'respawnRandom', 'fireProjectile', 'changeVariable',
        'setVariable', 'getVariable', 'randomInt', 'showMessage', 'showDialogue',
        'createMenu', 'addMenuOption', 'onMenuChoice', 'startGame', 'endGame', 'markRepeat',
        `"use strict"; try {\n${code}\n} catch (error) { console.error('Error en los bloques:', error); }`
      );
      execute(
        registerKey, registerStart, registerTick, movePlayer, releaseKey, guardLoop,
        ifTouching, touching, respawnRandom, fireProjectile, changeVariable,
        setVariable, getVariable, randomInt, showMessage, showDialogue,
        createMenu, addMenuOption, onMenuChoice, startGame, endGame,
        () => {
          if (state.running) metrics.repeatExecuted = true;
          notifyObjectives();
        }
      );
      return true;
    } catch (error) {
      console.error('No se pudo preparar el programa de bloques:', error);
      return false;
    }
  }

  function restoreEntityPositions() {
    entities.player.x = startPosition.x;
    entities.player.y = startPosition.y;
    entities.coin.x = 145; entities.coin.y = 110;
    entities.wall.x = 320; entities.wall.y = 205;
    entities.goal.x = 555; entities.goal.y = 325;
    entities.enemy.x = 475; entities.enemy.y = 140;
  }

  function reset() {
    const hadGameOver = metrics.gameOver;
    state.running = false;
    state.ended = false;
    state.x = startPosition.x;
    state.y = startPosition.y;
    state.points = 0;
    state.message = '';
    state.messageUntil = 0;
    state.dialogue = null;
    state.menu = null;
    state.projectiles = [];
    menuHandlers.clear();
    pendingMenuOptions.length = 0;
    variables.puntos = 0;
    variables.vidas = 3;
    restoreEntityPositions();
    pressedKeys.clear();
    heldDirections.clear();
    metrics.gameOver = hadGameOver;
    metrics.restarted = hadGameOver;
    loopIterations = 0;
    updateHud();
    notifyObjectives();
    draw();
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
    if (images.fondo && images.fondo.complete && images.fondo.naturalWidth) {
      context.drawImage(images.fondo, 0, 0, canvas.width, canvas.height);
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
    const image = images.jugador;
    if (image && image.complete && image.naturalWidth) {
      if (challenge.id === 1 && image.naturalWidth > canvas.width * 2) {
        context.drawImage(image, 820, 180, 1090, 1300, state.x - 36, state.y - 42, 72, 84);
      } else {
        context.drawImage(image, state.x - 22, state.y - 24, 44, 48);
      }
      return;
    }
    context.fillStyle = '#6558e8';
    context.beginPath(); context.roundRect(state.x - 17, state.y - 17, 34, 34, 10); context.fill();
    context.fillStyle = '#fff';
    context.beginPath();
    context.arc(state.x - 5, state.y - 3, 2, 0, Math.PI * 2);
    context.arc(state.x + 5, state.y - 3, 2, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#fff'; context.lineWidth = 2;
    context.beginPath(); context.arc(state.x, state.y + 3, 6, 0.15, Math.PI - 0.15); context.stroke();
  }

  function drawObject(name) {
    const entity = entities[name];
    if (name === 'coin') {
      drawImageOrShape(name, entity.x, entity.y, 30, 30, () => {
        context.fillStyle = '#f5bd35'; context.beginPath(); context.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2); context.fill();
        context.fillStyle = '#fff4bd'; context.font = 'bold 15px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
        context.fillText('$', entity.x, entity.y);
      });
    } else if (name === 'wall') {
      drawImageOrShape(name, entity.x, entity.y, entity.width, entity.height, () => {
        context.fillStyle = '#59627e'; context.beginPath();
        context.roundRect(entity.x - entity.width / 2, entity.y - entity.height / 2, entity.width, entity.height, 7); context.fill();
      });
    } else if (name === 'goal') {
      drawImageOrShape(name, entity.x, entity.y, 38, 38, () => {
        context.fillStyle = '#56c99a'; context.beginPath(); context.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2); context.fill();
        context.fillStyle = '#fff'; context.font = 'bold 12px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
        context.fillText('★', entity.x, entity.y);
      });
    } else if (name === 'enemy') {
      drawImageOrShape(name, entity.x, entity.y, 38, 38, () => {
        context.fillStyle = '#ee6b72'; context.beginPath(); context.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2); context.fill();
        context.fillStyle = '#fff'; context.beginPath();
        context.arc(entity.x - 5, entity.y - 2, 2, 0, Math.PI * 2);
        context.arc(entity.x + 5, entity.y - 2, 2, 0, Math.PI * 2);
        context.fill();
      });
    }
  }

  function drawHud() {
    context.fillStyle = 'rgba(255,255,255,.92)';
    context.beginPath(); context.roundRect(12, 12, 150, 34, 9); context.fill();
    context.fillStyle = '#383b57'; context.font = '600 13px sans-serif'; context.textAlign = 'left'; context.textBaseline = 'middle';
    context.fillText(`Puntos: ${variables.puntos}   Vidas: ${variables.vidas}`, 22, 29);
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
    document.getElementById('game-score').textContent = `Puntos: ${variables.puntos} · Vidas: ${variables.vidas}`;
  }

  function draw() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawBackground();
    if (challenge.id === 0 || challenge.id === 2 || challenge.id === 5) drawObject('coin');
    if (challenge.id === 0 || challenge.id === 3) { drawObject('wall'); drawObject('goal'); }
    if (challenge.id === 0 || challenge.id === 4 || challenge.id === 5) drawObject('enemy');
    state.projectiles.forEach((projectile) => {
      drawImageOrShape('proyectil', projectile.x, projectile.y, 18, 18, () => {
        context.fillStyle = '#72d9ff';
        context.beginPath(); context.arc(projectile.x, projectile.y, 6, 0, Math.PI * 2); context.fill();
      });
    });
    drawPlayer();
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
    const scale = state.speed * delta / Math.hypot(dx, dy);
    const nextX = Math.max(20, Math.min(canvas.width - 20, state.x + dx * scale));
    const nextY = Math.max(20, Math.min(canvas.height - 20, state.y + dy * scale));
    if ((challenge.id === 0 || challenge.id === 3) && collisionWith('wall', nextX, nextY)) {
      metrics.wallBlocked = true;
      metrics.wallContact = true;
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
      moveEntities(delta);
      tickHandlers.forEach((callback) => executeSafely(callback));
      state.projectiles = state.projectiles.filter((projectile) => {
        projectile.x += projectile.dx * 340 * delta;
        projectile.y += projectile.dy * 340 * delta;
        if ((challenge.id === 0 || challenge.id === 5) && Math.hypot(projectile.x - entities.enemy.x, projectile.y - entities.enemy.y) < entities.enemy.radius + 6) {
          state.currentCollision = 'enemy';
          metrics.anyCollision = true;
          changeVariable('puntos', 1);
          respawnRandom('enemy');
          sound(760, 0.08);
          return false;
        }
        return projectile.x > 0 && projectile.x < canvas.width && projectile.y > 0 && projectile.y < canvas.height;
      });
    }
    updateHud();
    draw();
    window.requestAnimationFrame(frame);
  }

  window.addEventListener('keydown', (event) => {
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (event.code === 'Space' && !event.repeat && !keys.has('Space')) {
      event.preventDefault();
      document.getElementById('run-button').click();
      return;
    }
    const handlers = keys.get(event.code) || [];
    if (!handlers.length) return;
    event.preventDefault();
    if (event.repeat || pressedKeys.has(event.code) || !state.running) return;
    pressedKeys.add(event.code);
    metrics.keyTriggered = true;
    const direction = keyDirection(event.code);
    if (direction) metrics.directionsMoved.add(direction);
    handlers.forEach((callback) => executeSafely(() => {
      state.currentEventKey = event.code;
      callback();
      state.currentEventKey = null;
    }));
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

  document.getElementById('run-button').addEventListener('click', () => {
    if (state.running) {
      state.running = false;
      document.getElementById('run-button').innerHTML = '<span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd>';
      sound(330);
      return;
    }
    if (!state.lastRun) reset();
    if (!configure(codeToRun)) return;
    startGame();
    document.getElementById('run-button').innerHTML = '<span aria-hidden="true">Ⅱ</span> Pausar <kbd>Espacio</kbd>';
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
        state.running = false;
        document.getElementById('run-button').innerHTML = '<span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd>';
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
    reset
  };

  document.getElementById('reset-button').addEventListener('click', () => {
    reset();
    codeToRun = '';
    document.getElementById('run-button').innerHTML = '<span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd>';
    sound(350);
  });

  updateHud();
  notifyObjectives();
  draw();
  window.requestAnimationFrame(frame);
})();
