(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const context = canvas.getContext('2d');
  const root = document.querySelector('.editor-layout');
  const challenge = JSON.parse(root.dataset.reto);
  const keys = new Map();
  const heldDirections = new Set();
  const images = {};
  const state = { x: canvas.width / 2, y: canvas.height / 2, speed: 220, running: false, lastFrame: 0, points: 0 };
  const objects = {
    coin: { x: 150, y: 120, radius: 13 },
    goal: { x: 555, y: 325, radius: 18 },
    enemy: { x: 475, y: 140, radius: 17 },
    wall: { x: 320, y: 205, width: 110, height: 22 }
  };
  let audioContext;

  for (const [name, path] of Object.entries(challenge.imagenes || {})) {
    if (!path || !['fondo', 'jugador'].includes(name)) continue;
    const image = new Image();
    image.src = path;
    images[name] = image;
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

  function onKey(key, callback) {
    keys.set(key, callback);
  }

  function setMovement(direction, pressed) {
    if (pressed) heldDirections.add(direction);
    else heldDirections.delete(direction);
  }

  function registerKey(key, callback) {
    onKey(key, callback);
  }

  function loopGuard() {
    loopGuard.count = (loopGuard.count || 0) + 1;
    if (loopGuard.count > 1000) throw new Error('El programa superó el límite de iteraciones.');
  }

  function reset() {
    state.x = canvas.width / 2;
    state.y = canvas.height / 2;
    heldDirections.clear();
    loopGuard.count = 0;
    draw();
  }

  function draw() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (images.fondo && images.fondo.complete && images.fondo.naturalWidth) {
      context.drawImage(images.fondo, 0, 0, canvas.width, canvas.height);
    } else {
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

    if (images.jugador && images.jugador.complete && images.jugador.naturalWidth) {
      if (challenge.id === 1 && images.jugador.naturalWidth > canvas.width * 2) {
        context.drawImage(images.jugador, 820, 180, 1090, 1300, state.x - 36, state.y - 42, 72, 84);
      } else {
        context.drawImage(images.jugador, state.x - 22, state.y - 24, 44, 48);
      }
    } else {
      context.fillStyle = '#6558e8';
      context.beginPath(); context.roundRect(state.x - 17, state.y - 17, 34, 34, 10); context.fill();
      context.fillStyle = '#fff';
      context.beginPath(); context.arc(state.x - 5, state.y - 3, 2, 0, Math.PI * 2); context.arc(state.x + 5, state.y - 3, 2, 0, Math.PI * 2); context.fill();
      context.strokeStyle = '#fff'; context.lineWidth = 2;
      context.beginPath(); context.arc(state.x, state.y + 3, 6, 0.15, Math.PI - 0.15); context.stroke();
    }
    if (challenge.id === 2 || challenge.id === 5) {
      context.fillStyle = '#f5bd35';
      context.beginPath(); context.arc(objects.coin.x, objects.coin.y, objects.coin.radius, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#fff4bd';
      context.font = 'bold 15px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillText('$', objects.coin.x, objects.coin.y);
    }
    if (challenge.id === 3) {
      context.fillStyle = '#59627e';
      context.beginPath(); context.roundRect(objects.wall.x - objects.wall.width / 2, objects.wall.y - objects.wall.height / 2, objects.wall.width, objects.wall.height, 7); context.fill();
      context.fillStyle = '#56c99a';
      context.beginPath(); context.arc(objects.goal.x, objects.goal.y, objects.goal.radius, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#fff'; context.font = 'bold 12px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillText('★', objects.goal.x, objects.goal.y);
    }
    if (challenge.id === 4 || challenge.id === 5) {
      context.fillStyle = '#ee6b72';
      context.beginPath(); context.arc(objects.enemy.x, objects.enemy.y, objects.enemy.radius, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#fff';
      context.beginPath(); context.arc(objects.enemy.x - 5, objects.enemy.y - 2, 2, 0, Math.PI * 2); context.arc(objects.enemy.x + 5, objects.enemy.y - 2, 2, 0, Math.PI * 2); context.fill();
    }
    if (state.points > 0) {
      context.fillStyle = 'rgba(255,255,255,.92)';
      context.beginPath(); context.roundRect(12, 12, 95, 31, 9); context.fill();
      context.fillStyle = '#383b57'; context.font = '600 13px sans-serif'; context.textAlign = 'left'; context.textBaseline = 'middle';
      context.fillText(`Puntos: ${state.points}`, 22, 28);
    }
  }

  function collides(target) {
    const object = objects[target];
    if (!object) return false;
    if (target === 'wall') {
      return state.x + 17 > object.x - object.width / 2 &&
        state.x - 17 < object.x + object.width / 2 &&
        state.y + 17 > object.y - object.height / 2 &&
        state.y - 17 < object.y + object.height / 2;
    }
    return Math.hypot(state.x - object.x, state.y - object.y) < object.radius + 17;
  }

  function addPoints(amount) {
    state.points += amount;
    if (challenge.id === 2 || challenge.id === 5) {
      objects.coin.x = 35 + Math.random() * (canvas.width - 70);
      objects.coin.y = 35 + Math.random() * (canvas.height - 70);
    }
    sound(760, 0.09);
  }

  function update(time) {
    const delta = Math.min((time - state.lastFrame) / 1000 || 0, 0.05);
    state.lastFrame = time;
    if (state.running) {
      let dx = 0;
      let dy = 0;
      if (heldDirections.has('left')) dx -= 1;
      if (heldDirections.has('right')) dx += 1;
      if (heldDirections.has('up')) dy -= 1;
      if (heldDirections.has('down')) dy += 1;
      if (dx || dy) {
        const scale = state.speed * delta / Math.hypot(dx, dy);
        state.x = Math.max(20, Math.min(canvas.width - 20, state.x + dx * scale));
        state.y = Math.max(20, Math.min(canvas.height - 20, state.y + dy * scale));
      }
    }
    draw();
    window.requestAnimationFrame(update);
  }

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space' && !event.repeat && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      event.preventDefault();
      document.getElementById('run-button').click();
      return;
    }
    const callback = keys.get(event.code);
    if (callback && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) event.preventDefault();
    if (!event.repeat && callback) {
      try { callback(true); } catch (error) { console.error('Error en el programa de bloques:', error); }
    }
  });
  window.addEventListener('keyup', (event) => {
    const callback = keys.get(event.code);
    if (callback) {
      try { callback(false); } catch (error) { console.error('Error en el programa de bloques:', error); }
    }
  });
  window.addEventListener('blur', () => heldDirections.clear());

  document.getElementById('run-button').addEventListener('click', () => {
    state.running = !state.running;
    loopGuard.count = 0;
    document.getElementById('run-button').innerHTML = state.running
      ? '<span aria-hidden="true">Ⅱ</span> Pausar <kbd>Espacio</kbd>'
      : '<span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd>';
    sound(state.running ? 620 : 330);
  });
  document.getElementById('reset-button').addEventListener('click', () => {
    state.running = false;
    document.getElementById('run-button').innerHTML = '<span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd>';
    reset();
    sound(350);
  });

  window.TramaGame = {
    registerKey,
    movePlayer: setMovement,
    loopGuard,
    collides,
    addPoints,
    runCode(code) {
      keys.clear();
      heldDirections.clear();
      loopGuard.count = 0;
      try {
        const execute = new Function('registerKey', 'movePlayer', 'tcLoopGuard', `"use strict"; try {\n${code}\n} catch (error) { console.error('Error al ejecutar bloques:', error); }`);
        execute(registerKey, setMovement, loopGuard);
      } catch (error) {
        console.error('No se pudo ejecutar el programa de bloques:', error);
      }
    }
  };
  draw();
  window.requestAnimationFrame(update);
})();
