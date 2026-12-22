(() => {
  'use strict';

  const root = document.querySelector('.editor-layout');
  if (!root) return;
  const challenge = JSON.parse(root.dataset.reto);
  const status = document.getElementById('save-status');
  const codeOutput = document.querySelector('#generated-code code');
  let workspace;
  let saveTimer;
  let restoringWorkspace = true;

  function waitForBlockly() {
    if (!window.Blockly || !window.TramaGame) {
      window.setTimeout(waitForBlockly, 40);
      return;
    }
    initialize();
  }

  function initialize() {
    const Blockly = window.Blockly;
    Blockly.defineBlocksWithJsonArray([
      {
        type: 'tc_when_key',
        message0: 'al presionar %1',
        args0: [{ type: 'field_dropdown', name: 'KEY', options: [
          ['↑ Flecha arriba', 'ArrowUp'], ['↓ Flecha abajo', 'ArrowDown'],
          ['← Flecha izquierda', 'ArrowLeft'], ['→ Flecha derecha', 'ArrowRight'],
          ['W', 'KeyW'], ['A', 'KeyA'], ['S', 'KeyS'], ['D', 'KeyD']
        ] }],
        message1: 'hacer %1',
        args1: [{ type: 'input_statement', name: 'DO' }],
        colour: 280,
        tooltip: 'Ejecuta estos bloques mientras la tecla está presionada.',
        helpUrl: ''
      },
      {
        type: 'tc_move',
        message0: 'mover hacia %1',
        args0: [{ type: 'field_dropdown', name: 'DIRECTION', options: [
          ['arriba', 'up'], ['abajo', 'down'], ['izquierda', 'left'], ['derecha', 'right']
        ] }],
        previousStatement: null,
        nextStatement: null,
        colour: 205,
        tooltip: 'Mantiene al personaje en movimiento mientras la tecla siga presionada.',
        helpUrl: ''
      },
      {
        type: 'tc_repeat',
        message0: 'repetir %1 veces %2',
        args0: [
          { type: 'field_number', name: 'TIMES', value: 3, min: 1, max: 100, precision: 1 },
          { type: 'input_statement', name: 'DO' }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 120,
        tooltip: 'Repite las acciones hasta un máximo seguro de 100 veces.',
        helpUrl: ''
      },
      {
        type: 'tc_if',
        message0: 'si el jugador toca %1',
        args0: [{ type: 'field_dropdown', name: 'TARGET', options: [
          ['una moneda', 'coin'], ['una pared', 'wall'], ['un enemigo', 'enemy'], ['la meta', 'goal']
        ] }],
        message1: 'hacer %1',
        args1: [{ type: 'input_statement', name: 'DO' }],
        previousStatement: null,
        nextStatement: null,
        colour: 65,
        tooltip: 'Bloque de condición para los retos de colisiones.',
        helpUrl: ''
      },
      {
        type: 'tc_add_points',
        message0: 'sumar %1 punto(s)',
        args0: [{ type: 'field_number', name: 'POINTS', value: 1, min: 1, max: 99, precision: 1 }],
        previousStatement: null,
        nextStatement: null,
        colour: 20,
        helpUrl: ''
      }
    ]);

    const generator = Blockly.JavaScript ||
      Blockly.javascriptGenerator ||
      (window.javascript && window.javascript.javascriptGenerator) ||
      window.javascriptGenerator;
    if (!generator || typeof generator.workspaceToCode !== 'function') {
      throw new Error('No se pudo cargar el generador JavaScript de Blockly.');
    }
    generator.forBlock = generator.forBlock || {};
    generator.forBlock.tc_when_key = (block, gen) => {
      const body = gen.statementToCode(block, 'DO');
      return `registerKey(${JSON.stringify(block.getFieldValue('KEY'))}, function(pressed) {\n${body}});\n`;
    };
    generator.forBlock.tc_move = (block) =>
      `movePlayer(${JSON.stringify(block.getFieldValue('DIRECTION'))}, pressed);\n`;
    generator.forBlock.tc_repeat = (block, gen) => {
      const times = Math.min(100, Math.max(1, Number(block.getFieldValue('TIMES')) || 1));
      return `for (let tc_i = 0; tc_i < ${times}; tc_i++) {\n  tcLoopGuard();\n${gen.statementToCode(block, 'DO')}}\n`;
    };
    generator.forBlock.tc_if = (block, gen) => {
      const body = gen.statementToCode(block, 'DO');
      return `if (window.TramaGame && window.TramaGame.collides(${JSON.stringify(block.getFieldValue('TARGET'))})) {\n${body}}\n`;
    };
    generator.forBlock.tc_add_points = (block) =>
      `if (window.TramaGame) window.TramaGame.addPoints(${Math.max(1, Number(block.getFieldValue('POINTS')) || 1)});\n`;

    const allowed = new Set(challenge.bloques_permitidos);
    const category = (name, colour, types) => ({
      kind: 'category', name, colour,
      contents: types.filter((type) => allowed.has(type)).map((type) => ({ kind: 'block', type }))
    });
    const toolbox = {
      kind: 'categoryToolbox',
      contents: [
        category('Eventos', '#8b5cf6', ['tc_when_key']),
        category('Movimiento', '#3b82f6', ['tc_move']),
        category('Control', '#22a06b', ['tc_repeat', 'tc_if']),
        category('Puntuación', '#f59e0b', ['tc_add_points'])
      ].filter((item) => item.contents.length)
    };

    workspace = Blockly.inject('blockly-workspace', {
      toolbox,
      renderer: 'zelos',
      media: 'https://unpkg.com/blockly@10.4.3/media/',
      trashcan: true,
      sounds: false,
      grid: { spacing: 24, length: 3, colour: '#dce1ec', snap: true },
      zoom: { controls: true, wheel: true, startScale: 0.9, maxScale: 1.4, minScale: 0.55 },
      move: { scrollbars: true, drag: true, wheel: true }
    });

    workspace.addChangeListener((event) => {
      if (event.isUiEvent || restoringWorkspace) return;
      updateProgram();
      status.textContent = 'Cambios sin guardar';
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(saveProgress, 1200);
    });
    document.getElementById('save-button').addEventListener('click', saveProgress);
    restoreProgress();
  }

  function updateProgram() {
    if (!workspace) return;
    try {
      const code = BlocklyCode();
      codeOutput.textContent = code || 'Conecta tus bloques para generar código.';
      window.TramaGame.runCode(code);
    } catch (error) {
      console.error('No se pudo generar el código de Blockly:', error);
      status.textContent = 'Error al generar el programa';
    }
  }

  function BlocklyCode() {
    const generator = window.Blockly.JavaScript ||
      window.Blockly.javascriptGenerator ||
      (window.javascript && window.javascript.javascriptGenerator) ||
      window.javascriptGenerator;
    return generator.workspaceToCode(workspace);
  }

  function makeStarterWorkspace() {
    for (const [key, direction] of [
      ['ArrowUp', 'up'], ['ArrowDown', 'down'], ['ArrowLeft', 'left'], ['ArrowRight', 'right']
    ]) {
      const event = workspace.newBlock('tc_when_key');
      const move = workspace.newBlock('tc_move');
      event.setFieldValue(key, 'KEY');
      move.setFieldValue(direction, 'DIRECTION');
      event.getInput('DO').connection.connect(move.previousConnection);
      event.initSvg(); move.initSvg();
      event.render(); move.render();
      event.moveBy(36 + (direction === 'right' || direction === 'left' ? 320 : 0), 30 + (direction === 'down' || direction === 'right' ? 170 : 0));
    }
    updateProgram();
  }

  async function restoreProgress() {
    try {
      const response = await fetch(`api/cargar.php?reto_id=${challenge.id}`, { credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'No se pudo cargar el progreso.');
      if (data.workspace) {
        window.Blockly.serialization.workspaces.load(data.workspace, workspace);
        status.textContent = 'Progreso cargado';
      } else {
        makeStarterWorkspace();
      }
      updateProgram();
    } catch (error) {
      console.error('Error cargando el progreso:', error);
      status.textContent = error.message || 'No se pudo cargar el progreso';
      makeStarterWorkspace();
    } finally {
      restoringWorkspace = false;
    }
  }

  async function saveProgress() {
    if (!workspace) return;
    status.textContent = 'Guardando…';
    try {
      const response = await fetch('api/guardar.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content
        },
        body: JSON.stringify({
          reto_id: challenge.id,
          workspace: window.Blockly.serialization.workspaces.save(workspace)
        })
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'No se pudo guardar.');
      status.textContent = 'Progreso guardado';
    } catch (error) {
      console.error('Error guardando el progreso:', error);
      status.textContent = error.message || 'Error al guardar';
    }
  }

  waitForBlockly();
})();
