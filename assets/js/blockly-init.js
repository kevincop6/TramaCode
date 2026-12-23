(() => {
  'use strict';

  const root = document.querySelector('.editor-layout');
  if (!root) return;

  const challenge = JSON.parse(root.dataset.reto);
  const status = document.getElementById('save-status');
  const codeOutput = document.querySelector('#generated-code code');
  const feedback = document.getElementById('objective-feedback');
  const customAssetLabels = {
    fondo: 'Escenario',
    jugador: 'Jugador',
    moneda: 'Moneda',
    pared: 'Pared',
    enemigo: 'Enemigo',
    meta: 'Meta',
    proyectil: 'Proyectil'
  };
  const actionKeyOptions = [
    ['Espacio', 'Space'], ['E', 'KeyE'], ['Q', 'KeyQ'], ['F', 'KeyF'],
    ['Enter', 'Enter'], ['Shift', 'ShiftLeft'],
    ['Flecha arriba', 'ArrowUp'], ['Flecha abajo', 'ArrowDown'],
    ['Flecha izquierda', 'ArrowLeft'], ['Flecha derecha', 'ArrowRight'],
    ['W', 'KeyW'], ['A', 'KeyA'], ['S', 'KeyS'], ['D', 'KeyD'],
    ['Clic izquierdo', 'MouseLeft']
  ];
  const actorOptions = [
    ['este objeto', 'self'], ['Jugador', 'player'], ['Enemigo', 'enemy']
  ];
  const targetOptions = [
    ['Jugador', 'player'], ['Enemigo', 'enemy'], ['Moneda', 'coin'],
    ['Pared', 'wall'], ['Meta', 'goal']
  ];
  const contactOptions = [
    ['Jugador', 'player'], ['Enemigo', 'enemy'], ['Moneda', 'coin'],
    ['Pared', 'wall'], ['Meta', 'goal'],
    ['Proyectil del jugador', 'projectile-player'],
    ['Proyectil del enemigo', 'projectile-enemy']
  ];
  const currencyOptions = [['monedas', 'monedas']];
  const statOptions = [
    ['vidas', 'vidas'], ['munición', 'municion'], ['munición máxima', 'municion_max']
  ];
  let workspace;
  let saveTimer;
  let restoringWorkspace = true;
  let hasRun = false;
  let completionSaved = false;
  let completionSaving = false;
  let latestChecks = challenge.objetivos.map(() => false);
  let customAssets = {};
  let lastWorkspaceSnapshot = null;
  let lastObjectiveSnapshot = null;
  let toastTimer;
  let previewObjectUrl = null;
  let previewVisible = true;
  const previewPreferenceKey = 'tramacode.preview-visible';

  function readPreviewPreference() {
    try {
      return window.localStorage.getItem(previewPreferenceKey) !== 'false';
    } catch (error) {
      console.warn('No se pudo leer la preferencia de vista previa:', error);
      return true;
    }
  }

  function resizeBlockly(Blockly) {
    window.requestAnimationFrame(() => {
      Blockly.svgResize(workspace);
      window.dispatchEvent(new Event('resize'));
    });
  }

  function setPreviewVisible(visible, Blockly, persist) {
    const toggleButton = document.getElementById('toggle-preview-button');
    const toggleIcon = document.getElementById('preview-toggle-icon');
    const toggleLabel = document.getElementById('preview-toggle-label');
    const previewPanel = document.getElementById('game-preview-panel');

    previewVisible = visible;
    root.classList.toggle('layout-preview-oculta', !visible);
    previewPanel.setAttribute('aria-hidden', String(!visible));
    toggleButton.setAttribute('aria-expanded', String(visible));
    toggleButton.title = visible
      ? 'Oculta la vista previa para tener más espacio al armar tus bloques'
      : 'Muestra tu juego y sigue creando tus bloques';
    toggleIcon.textContent = visible ? '▣' : '◉';
    toggleLabel.textContent = visible ? 'Ocultar juego' : 'Ver juego';

    if (persist) {
      try {
        window.localStorage.setItem(previewPreferenceKey, String(visible));
      } catch (error) {
        console.warn('No se pudo guardar la preferencia de vista previa:', error);
      }
    }
    resizeBlockly(Blockly);
  }

  function waitForBlockly() {
    if (!window.Blockly || !window.TramaGame) {
      window.setTimeout(waitForBlockly, 40);
      return;
    }
    initialize();
  }

  function defineBlocks(Blockly) {
    Blockly.Msg.DUPLICATE_BLOCK = 'Duplicar bloque';
    Blockly.defineBlocksWithJsonArray([
      {
        type: 'tc_on_start',
        message0: 'al iniciar el juego %1',
        args0: [{ type: 'input_statement', name: 'DO' }],
        colour: 280,
        tooltip: 'Ejecuta estos bloques al comenzar la partida.',
        helpUrl: ''
      },
      {
        type: 'tc_end_game',
        message0: 'terminar juego: %1',
        args0: [{ type: 'field_dropdown', name: 'RESULT', options: [['Victoria', 'victoria'], ['Game Over', 'game_over']] }],
        previousStatement: null,
        nextStatement: null,
        colour: 0,
        helpUrl: ''
      },
      {
        type: 'tc_start_game',
        message0: 'iniciar juego',
        previousStatement: null,
        nextStatement: null,
        colour: 280,
        helpUrl: ''
      },
      {
        type: 'tc_when_key',
        message0: 'al presionar %1',
        args0: [{ type: 'field_dropdown', name: 'KEY', options: actionKeyOptions }],
        message1: 'hacer %1',
        args1: [{ type: 'input_statement', name: 'DO' }],
        colour: 260,
        tooltip: 'Ejecuta los bloques cuando el jugador pulsa esta tecla.',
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
        helpUrl: ''
      },
      {
        type: 'tc_if_touch',
        message0: 'si toca %1 entonces %2',
        args0: [
          { type: 'field_dropdown', name: 'TARGET', options: [
            ['una moneda', 'coin'], ['una pared', 'wall'], ['un enemigo', 'enemy'], ['la meta', 'goal']
          ] },
          { type: 'input_statement', name: 'DO' }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 65,
        helpUrl: ''
      },
      {
        type: 'tc_touching',
        message0: 'el jugador toca %1',
        args0: [{ type: 'field_dropdown', name: 'TARGET', options: [
          ['una moneda', 'coin'], ['una pared', 'wall'], ['un enemigo', 'enemy'], ['la meta', 'goal']
        ] }],
        output: 'Boolean',
        colour: 65,
        helpUrl: ''
      },
      {
        type: 'tc_respawn',
        message0: 'reaparecer %1 en posición aleatoria',
        args0: [{ type: 'field_dropdown', name: 'TARGET', options: [
          ['la moneda', 'coin'], ['el enemigo', 'enemy'], ['la meta', 'goal']
        ] }],
        previousStatement: null,
        nextStatement: null,
        colour: 180,
        helpUrl: ''
      },
      {
        type: 'tc_projectile',
        message0: 'disparar proyectil',
        previousStatement: null,
        nextStatement: null,
        colour: 20,
        helpUrl: ''
      },
      {
        type: 'tc_forever',
        message0: 'por siempre %1',
        args0: [{ type: 'input_statement', name: 'DO' }],
        previousStatement: null,
        nextStatement: null,
        colour: 120,
        tooltip: 'Repite cada fotograma sin bloquear el navegador.',
        helpUrl: ''
      },
      {
        type: 'tc_repeat',
        message0: 'repetir %1 veces hacer %2',
        args0: [
          { type: 'field_number', name: 'TIMES', value: 10, min: 0, max: 100, precision: 1 },
          { type: 'input_statement', name: 'DO' }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 120,
        helpUrl: ''
      },
      {
        type: 'tc_change_variable',
        message0: 'cambiar %1 por %2',
        args0: [
          { type: 'field_dropdown', name: 'VAR', options: [['puntos', 'puntos'], ['vidas', 'vidas']] },
          { type: 'field_number', name: 'AMOUNT', value: 1, min: -99, max: 99, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 330,
        helpUrl: ''
      },
      {
        type: 'tc_add_points',
        message0: 'sumar %1 punto(s)',
        args0: [{ type: 'field_number', name: 'POINTS', value: 1, min: 1, max: 99, precision: 1 }],
        previousStatement: null,
        nextStatement: null,
        colour: 35,
        helpUrl: ''
      },
      {
        type: 'tc_show',
        message0: 'mostrar en pantalla %1',
        args0: [{ type: 'input_value', name: 'VALUE' }],
        previousStatement: null,
        nextStatement: null,
        colour: 195,
        helpUrl: ''
      },
      {
        type: 'tc_dialogue',
        message0: 'diálogo de %1 %2 durante %3 segundo(s)',
        args0: [
          { type: 'field_dropdown', name: 'ACTOR', options: [
            ['personaje', 'player'], ['moneda', 'coin'], ['enemigo', 'enemy'], ['meta', 'goal']
          ] },
          { type: 'field_input', name: 'TEXT', text: '¡Hola!' },
          { type: 'field_number', name: 'SECONDS', value: 2, min: 1, max: 20, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 195,
        tooltip: 'El globo sigue al objeto y se ajusta al borde superior del lienzo.',
        helpUrl: ''
      },
      {
        type: 'tc_create_menu',
        message0: 'crear menú con título %1',
        args0: [{ type: 'field_input', name: 'TITLE', text: 'Elige una opción' }],
        message1: 'agregar opciones %1',
        args1: [{ type: 'input_statement', name: 'OPTIONS' }],
        previousStatement: null,
        nextStatement: null,
        colour: 30,
        helpUrl: ''
      },
      {
        type: 'tc_menu_option',
        message0: 'agregar opción al menú %1',
        args0: [{ type: 'field_input', name: 'LABEL', text: 'Jugar' }],
        previousStatement: null,
        nextStatement: null,
        colour: 30,
        helpUrl: ''
      },
      {
        type: 'tc_menu_choice',
        message0: 'al elegir opción %1 hacer %2',
        args0: [
          { type: 'field_input', name: 'LABEL', text: 'Jugar' },
          { type: 'input_statement', name: 'DO' }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 30,
        helpUrl: ''
      },
      {
        type: 'tc_coin_spawner',
        message0: 'cada %1 segundos, crear %2 en %3 X: %4 Y: %5',
        args0: [
          { type: 'field_number', name: 'SECONDS', value: 3, min: 0.2, max: 120, precision: 0.1 },
          { type: 'field_dropdown', name: 'KIND', options: [['Moneda', 'coin']] },
          { type: 'field_dropdown', name: 'POSITION', options: [['posición aleatoria', 'random'], ['coordenadas', 'fixed']] },
          { type: 'field_number', name: 'X', value: 320, min: 0, max: 640, precision: 1 },
          { type: 'field_number', name: 'Y', value: 200, min: 0, max: 400, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 35,
        tooltip: 'Genera monedas periódicamente sin superar el límite de objetos del juego.',
        helpUrl: ''
      },
      {
        type: 'tc_set_resource',
        message0: 'fijar %1 en %2',
        args0: [
          { type: 'field_dropdown', name: 'RESOURCE', options: currencyOptions },
          { type: 'field_number', name: 'VALUE', value: 0, min: 0, max: 9999, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 330,
        helpUrl: ''
      },
      {
        type: 'tc_change_resource',
        message0: 'cambiar %1 en %2',
        args0: [
          { type: 'field_dropdown', name: 'RESOURCE', options: currencyOptions },
          { type: 'field_number', name: 'AMOUNT', value: 1, min: -9999, max: 9999, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 330,
        helpUrl: ''
      },
      {
        type: 'tc_if_currency',
        message0: 'si monedas ≥ %1 entonces %2',
        args0: [
          { type: 'field_number', name: 'COST', value: 1, min: 0, max: 9999, precision: 1 },
          { type: 'input_statement', name: 'DO' }
        ],
        message1: 'si no %1',
        args1: [{ type: 'input_statement', name: 'ELSE' }],
        previousStatement: null,
        nextStatement: null,
        colour: 65,
        helpUrl: ''
      },
      {
        type: 'tc_key_shoot',
        message0: 'al presionar tecla %1 → lanzar %2 (costo: %3 monedas) hacia %4 a velocidad %5',
        args0: [
          { type: 'field_dropdown', name: 'KEY', options: actionKeyOptions },
          { type: 'field_dropdown', name: 'PROJECTILE', options: [['Proyectil', 'proyectil']] },
          { type: 'field_number', name: 'COST', value: 0, min: 0, max: 9999, precision: 1 },
          { type: 'field_dropdown', name: 'DIRECTION', options: [
            ['derecha', 'right'], ['izquierda', 'left'], ['arriba', 'up'],
            ['abajo', 'down'], ['objetivo cercano', 'target']
          ] },
          { type: 'field_number', name: 'SPEED', value: 360, min: 20, max: 1200, precision: 10 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 20,
        helpUrl: ''
      },
      {
        type: 'tc_key_build_wall',
        message0: 'al presionar %1 → crear %2 (costo: %3 monedas) a %4 px frente a %5 con vida %6',
        args0: [
          { type: 'field_dropdown', name: 'KEY', options: actionKeyOptions },
          { type: 'field_dropdown', name: 'WALL', options: [['Pared', 'wall']] },
          { type: 'field_number', name: 'COST', value: 1, min: 0, max: 9999, precision: 1 },
          { type: 'field_number', name: 'DISTANCE', value: 40, min: 10, max: 300, precision: 5 },
          { type: 'field_dropdown', name: 'ACTOR', options: actorOptions },
          { type: 'field_number', name: 'HEALTH', value: 3, min: 1, max: 99, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 205,
        helpUrl: ''
      },
      {
        type: 'tc_key_temp_wall',
        message0: 'al presionar %1 → crear %2 a %3 px frente a %4 que dure %5 segundos',
        args0: [
          { type: 'field_dropdown', name: 'KEY', options: actionKeyOptions },
          { type: 'field_dropdown', name: 'WALL', options: [['Pared', 'wall']] },
          { type: 'field_number', name: 'DISTANCE', value: 40, min: 10, max: 300, precision: 5 },
          { type: 'field_dropdown', name: 'ACTOR', options: actorOptions },
          { type: 'field_number', name: 'SECONDS', value: 5, min: 0.2, max: 120, precision: 0.1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 205,
        helpUrl: ''
      },
      {
        type: 'tc_aim_at',
        message0: 'apuntar hacia %1',
        args0: [{ type: 'field_dropdown', name: 'TARGET', options: targetOptions }],
        previousStatement: null,
        nextStatement: null,
        colour: 205,
        helpUrl: ''
      },
      {
        type: 'tc_advance',
        message0: 'avanzar %1 pasos',
        args0: [{ type: 'field_number', name: 'STEPS', value: 10, min: 0, max: 500, precision: 1 }],
        previousStatement: null,
        nextStatement: null,
        colour: 205,
        helpUrl: ''
      },
      {
        type: 'tc_patrol_x',
        message0: 'patrullar entre X: %1 y X: %2',
        args0: [
          { type: 'field_number', name: 'MIN_X', value: 100, min: 0, max: 640, precision: 1 },
          { type: 'field_number', name: 'MAX_X', value: 540, min: 0, max: 640, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 120,
        helpUrl: ''
      },
      {
        type: 'tc_bounce',
        message0: 'rebotar si toca %1',
        args0: [{ type: 'field_dropdown', name: 'SURFACE', options: [
          ['Pared', 'wall'], ['Borde', 'edge'], ['Pared o borde', 'both']
        ] }],
        previousStatement: null,
        nextStatement: null,
        colour: 120,
        helpUrl: ''
      },
      {
        type: 'tc_on_touch',
        message0: 'al tocar a %1 hacer %2',
        args0: [
          { type: 'field_dropdown', name: 'TARGET', options: contactOptions },
          { type: 'input_statement', name: 'DO' }
        ],
        colour: 65,
        tooltip: 'Ejecuta estos bloques una vez cuando el jugador o un proyectil entra en contacto con el objeto.',
        helpUrl: ''
      },
      {
        type: 'tc_touching_entity',
        message0: '¿está tocando a %1?',
        args0: [{ type: 'field_dropdown', name: 'TARGET', options: contactOptions }],
        output: 'Boolean',
        colour: 65,
        helpUrl: ''
      },
      {
        type: 'tc_remove_entity',
        message0: 'eliminar %1',
        args0: [{ type: 'field_dropdown', name: 'WHICH', options: [
          ['este objeto', 'self'], ['el objeto tocado', 'touched']
        ] }],
        previousStatement: null,
        nextStatement: null,
        colour: 0,
        helpUrl: ''
      },
      {
        type: 'tc_set_stat',
        message0: 'fijar %1 en %2',
        args0: [
          { type: 'field_dropdown', name: 'STAT', options: statOptions },
          { type: 'field_number', name: 'VALUE', value: 3, min: 0, max: 9999, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 330,
        helpUrl: ''
      },
      {
        type: 'tc_change_stat',
        message0: 'cambiar %1 en %2',
        args0: [
          { type: 'field_dropdown', name: 'STAT', options: statOptions },
          { type: 'field_number', name: 'AMOUNT', value: -1, min: -9999, max: 9999, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 330,
        helpUrl: ''
      },
      {
        type: 'tc_show_stat',
        message0: 'mostrar %1 de %2 en %3',
        args0: [
          { type: 'field_dropdown', name: 'STAT', options: currencyOptions.concat(statOptions) },
          { type: 'field_dropdown', name: 'ACTOR', options: actorOptions },
          { type: 'field_dropdown', name: 'POSITION', options: [
            ['barra superior', 'top'], ['esquina superior', 'corner'], ['sobre el personaje', 'above']
          ] }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 195,
        helpUrl: ''
      },
      {
        type: 'tc_actor_status',
        message0: 'mostrar estado %1 sobre %2 durante %3 segundos',
        args0: [
          { type: 'field_input', name: 'TEXT', text: 'Recargando...' },
          { type: 'field_dropdown', name: 'ACTOR', options: actorOptions },
          { type: 'field_number', name: 'SECONDS', value: 2, min: 0.2, max: 60, precision: 0.1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 195,
        helpUrl: ''
      },
      {
        type: 'tc_enemy_routine',
        message0: 'cada %1 segundos, el enemigo %2',
        args0: [
          { type: 'field_number', name: 'SECONDS', value: 2, min: 0.2, max: 120, precision: 0.1 },
          { type: 'field_dropdown', name: 'ACTION', options: [
            ['atacar', 'attack'], ['cubrirse (crear pared)', 'cover'],
            ['avanzar hacia Jugador', 'approach'], ['retroceder', 'retreat'],
            ['patrullar', 'patrol'], ['acción al azar', 'random']
          ] }
        ],
        message1: 'y hacer %1',
        args1: [{ type: 'input_statement', name: 'DO' }],
        previousStatement: null,
        nextStatement: null,
        colour: 0,
        helpUrl: ''
      },
      {
        type: 'tc_reload_ammo',
        message0: 'recargar munición a %1 esperando %2 segundos',
        args0: [
          { type: 'field_number', name: 'MAX', value: 6, min: 1, max: 99, precision: 1 },
          { type: 'field_number', name: 'SECONDS', value: 2, min: 0.2, max: 60, precision: 0.1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 0,
        helpUrl: ''
      },
      {
        type: 'tc_defend_from_projectile',
        message0: 'si proyectil del jugador está a menos de %1 px → crear pared a %2 px frente al enemigo con vida %3',
        args0: [
          { type: 'field_number', name: 'RANGE', value: 120, min: 20, max: 500, precision: 5 },
          { type: 'field_number', name: 'DISTANCE', value: 45, min: 10, max: 300, precision: 5 },
          { type: 'field_number', name: 'HEALTH', value: 2, min: 1, max: 99, precision: 1 }
        ],
        previousStatement: null,
        nextStatement: null,
        colour: 0,
        helpUrl: ''
      },
      {
        type: 'tc_win_action',
        message0: '%1',
        args0: [{ type: 'field_dropdown', name: 'ACTION', options: [
          ['Ganar juego', 'win'], ['Ir al siguiente reto', 'next']
        ] }],
        previousStatement: null,
        nextStatement: null,
        colour: 140,
        helpUrl: ''
      },
      {
        type: 'tc_lose_action',
        message0: '%1',
        args0: [{ type: 'field_dropdown', name: 'ACTION', options: [
          ['Perder juego', 'lose'], ['Reiniciar nivel', 'restart']
        ] }],
        previousStatement: null,
        nextStatement: null,
        colour: 0,
        helpUrl: ''
      }
    ]);
  }

  function generatorFor(Blockly) {
    const generator = Blockly.JavaScript ||
      Blockly.javascriptGenerator ||
      (window.javascript && window.javascript.javascriptGenerator) ||
      window.javascriptGenerator;
    if (!generator || typeof generator.workspaceToCode !== 'function') {
      throw new Error('No se pudo cargar el generador JavaScript de Blockly.');
    }
    generator.forBlock = generator.forBlock || {};
    const blockCode = (block, name) => generator.statementToCode(block, name);
    const textCode = (block, name) => generator.valueToCode(block, name, generator.ORDER_NONE) || "''";
    generator.forBlock.tc_on_start = (block) =>
      `onStart(function() {\n${blockCode(block, 'DO')}});\n`;
    generator.forBlock.tc_end_game = (block) =>
      `endGame(${JSON.stringify(block.getFieldValue('RESULT'))});\n`;
    generator.forBlock.tc_start_game = () => 'startGame();\n';
    generator.forBlock.tc_when_key = (block) =>
      `registerKey(${JSON.stringify(block.getFieldValue('KEY'))}, function() {\n${blockCode(block, 'DO')}});\n`;
    generator.forBlock.tc_move = (block) =>
      `movePlayer(${JSON.stringify(block.getFieldValue('DIRECTION'))});\n`;
    generator.forBlock.tc_if_touch = (block) =>
      `ifTouching(${JSON.stringify(block.getFieldValue('TARGET'))}, function() {\n${blockCode(block, 'DO')}});\n`;
    generator.forBlock.tc_touching = (block) =>
      [`touching(${JSON.stringify(block.getFieldValue('TARGET'))})`, generator.ORDER_FUNCTION_CALL];
    generator.forBlock.tc_respawn = (block) =>
      `respawnRandom(${JSON.stringify(block.getFieldValue('TARGET'))});\n`;
    generator.forBlock.tc_projectile = () => 'fireProjectile();\n';
    generator.forBlock.tc_forever = (block) =>
      `onTick(function() {\n${blockCode(block, 'DO')}});\n`;
    generator.forBlock.tc_change_variable = (block) =>
      `changeVariable(${JSON.stringify(block.getFieldValue('VAR'))}, ${Number(block.getFieldValue('AMOUNT')) || 0});\n`;
    generator.forBlock.tc_add_points = (block) =>
      `changeVariable('puntos', ${Math.max(1, Number(block.getFieldValue('POINTS')) || 1)});\n`;
    generator.forBlock.tc_show = (block) =>
      `showMessage(${textCode(block, 'VALUE')});\n`;
    generator.forBlock.tc_dialogue = (block) =>
      `showDialogue(${JSON.stringify(block.getFieldValue('ACTOR'))}, ${JSON.stringify(block.getFieldValue('TEXT'))}, ${Number(block.getFieldValue('SECONDS')) || 2});\n`;
    generator.forBlock.tc_create_menu = (block) =>
      `createMenu(${JSON.stringify(block.getFieldValue('TITLE'))});\n${blockCode(block, 'OPTIONS')}`;
    generator.forBlock.tc_menu_option = (block) =>
      `addMenuOption(${JSON.stringify(block.getFieldValue('LABEL'))});\n`;
    generator.forBlock.tc_menu_choice = (block) =>
      `onMenuChoice(${JSON.stringify(block.getFieldValue('LABEL'))}, function() {\n${blockCode(block, 'DO')}});\n`;
    generator.forBlock.tc_coin_spawner = (block) =>
      `registerCoinSpawner(${Number(block.getFieldValue('SECONDS')) || 3}, ${JSON.stringify(block.getFieldValue('POSITION'))}, ${Number(block.getFieldValue('X')) || 0}, ${Number(block.getFieldValue('Y')) || 0});\n`;
    generator.forBlock.tc_set_resource = (block) =>
      `setStat(${JSON.stringify(block.getFieldValue('RESOURCE'))}, ${Number(block.getFieldValue('VALUE')) || 0});\n`;
    generator.forBlock.tc_change_resource = (block) =>
      `changeStat(${JSON.stringify(block.getFieldValue('RESOURCE'))}, ${Number(block.getFieldValue('AMOUNT')) || 0});\n`;
    generator.forBlock.tc_if_currency = (block) =>
      `ifCurrencyAtLeast(${Number(block.getFieldValue('COST')) || 0}, function() {\n${blockCode(block, 'DO')}}, function() {\n${blockCode(block, 'ELSE')}});\n`;
    generator.forBlock.tc_key_shoot = (block) => {
      const key = block.getFieldValue('KEY');
      return `registerKey(${JSON.stringify(key)}, function() { if (cooldownReady(${JSON.stringify(`shoot:${key}`)}, 350)) shootProjectile(${JSON.stringify(block.getFieldValue('PROJECTILE'))}, ${JSON.stringify(block.getFieldValue('DIRECTION'))}, ${Number(block.getFieldValue('SPEED')) || 360}, ${Number(block.getFieldValue('COST')) || 0}); });\n`;
    };
    generator.forBlock.tc_key_build_wall = (block) => {
      const key = block.getFieldValue('KEY');
      return `registerKey(${JSON.stringify(key)}, function() { if (cooldownReady(${JSON.stringify(`wall:${key}`)}, 500)) buildWall(${JSON.stringify(block.getFieldValue('WALL'))}, ${Number(block.getFieldValue('COST')) || 0}, ${Number(block.getFieldValue('DISTANCE')) || 40}, ${JSON.stringify(block.getFieldValue('ACTOR'))}, ${Number(block.getFieldValue('HEALTH')) || 1}); });\n`;
    };
    generator.forBlock.tc_key_temp_wall = (block) => {
      const key = block.getFieldValue('KEY');
      return `registerKey(${JSON.stringify(key)}, function() { if (cooldownReady(${JSON.stringify(`temp-wall:${key}`)}, 500)) buildTemporaryWall(${JSON.stringify(block.getFieldValue('WALL'))}, ${Number(block.getFieldValue('DISTANCE')) || 40}, ${JSON.stringify(block.getFieldValue('ACTOR'))}, ${Number(block.getFieldValue('SECONDS')) || 5}); });\n`;
    };
    generator.forBlock.tc_aim_at = (block) =>
      `aimToward(${JSON.stringify(block.getFieldValue('TARGET'))});\n`;
    generator.forBlock.tc_advance = (block) =>
      `advanceActor(${Number(block.getFieldValue('STEPS')) || 0});\n`;
    generator.forBlock.tc_patrol_x = (block) =>
      `setPatrol(${Number(block.getFieldValue('MIN_X')) || 0}, ${Number(block.getFieldValue('MAX_X')) || 640});\n`;
    generator.forBlock.tc_bounce = (block) =>
      `setBounce(${JSON.stringify(block.getFieldValue('SURFACE'))});\n`;
    generator.forBlock.tc_on_touch = (block) =>
      `registerTouch(${JSON.stringify(block.getFieldValue('TARGET'))}, function() {\n${blockCode(block, 'DO')}});\n`;
    generator.forBlock.tc_touching_entity = (block) =>
      [`isTouching(${JSON.stringify(block.getFieldValue('TARGET'))})`, generator.ORDER_FUNCTION_CALL];
    generator.forBlock.tc_remove_entity = (block) =>
      `removeObject(${JSON.stringify(block.getFieldValue('WHICH'))});\n`;
    generator.forBlock.tc_set_stat = (block) =>
      `setStat(${JSON.stringify(block.getFieldValue('STAT'))}, ${Number(block.getFieldValue('VALUE')) || 0});\n`;
    generator.forBlock.tc_change_stat = (block) =>
      `changeStat(${JSON.stringify(block.getFieldValue('STAT'))}, ${Number(block.getFieldValue('AMOUNT')) || 0});\n`;
    generator.forBlock.tc_show_stat = (block) =>
      `displayStat(${JSON.stringify(block.getFieldValue('STAT'))}, ${JSON.stringify(block.getFieldValue('ACTOR'))}, ${JSON.stringify(block.getFieldValue('POSITION'))});\n`;
    generator.forBlock.tc_actor_status = (block) =>
      `showActorStatus(${JSON.stringify(block.getFieldValue('TEXT'))}, ${JSON.stringify(block.getFieldValue('ACTOR'))}, ${Number(block.getFieldValue('SECONDS')) || 2});\n`;
    generator.forBlock.tc_enemy_routine = (block) =>
      `registerEnemyRoutine(${Number(block.getFieldValue('SECONDS')) || 2}, ${JSON.stringify(block.getFieldValue('ACTION'))}, function() {\n${blockCode(block, 'DO')}});\n`;
    generator.forBlock.tc_reload_ammo = (block) =>
      `reloadAmmo(${Number(block.getFieldValue('MAX')) || 1}, ${Number(block.getFieldValue('SECONDS')) || 2});\n`;
    generator.forBlock.tc_defend_from_projectile = (block) =>
      `registerEnemyDefense(${Number(block.getFieldValue('RANGE')) || 120}, ${Number(block.getFieldValue('DISTANCE')) || 45}, ${Number(block.getFieldValue('HEALTH')) || 2});\n`;
    generator.forBlock.tc_win_action = (block) =>
      `finishGame(${JSON.stringify(block.getFieldValue('ACTION'))});\n`;
    generator.forBlock.tc_lose_action = (block) =>
      `loseGame(${JSON.stringify(block.getFieldValue('ACTION'))});\n`;
    generator.forBlock.controls_repeat_ext = (block) => {
      const repeats = generator.valueToCode(block, 'TIMES', generator.ORDER_NONE) || '0';
      return `for (let tc_repeat_i = 0; tc_repeat_i < Math.min(100, Math.max(0, Number(${repeats}) || 0)); tc_repeat_i++) {\n  tcLoopGuard();\n  markRepeat();\n${blockCode(block, 'DO')}}\n`;
    };
    generator.forBlock.tc_repeat = (block) => {
      const repeats = Math.max(0, Math.min(100, Number(block.getFieldValue('TIMES')) || 0));
      return `for (let tc_repeat_i = 0; tc_repeat_i < ${repeats}; tc_repeat_i++) {\n  tcLoopGuard();\n  markRepeat();\n${blockCode(block, 'DO')}}\n`;
    };
    generator.forBlock.math_arithmetic = (block) => {
      const left = generator.valueToCode(block, 'A', generator.ORDER_ADDITION) || '0';
      const right = generator.valueToCode(block, 'B', generator.ORDER_ADDITION) || '0';
      const operation = block.getFieldValue('OP');
      if (operation === 'DIVIDE') {
        return [`(Number(${right}) === 0 ? 0 : (Number(${left}) / Number(${right})))`, generator.ORDER_CONDITIONAL];
      }
      const symbols = { ADD: '+', MINUS: '-', MULTIPLY: '*' };
      return [`(Number(${left}) ${symbols[operation] || '+'} Number(${right}))`, generator.ORDER_ADDITION];
    };
    generator.forBlock.math_random_int = (block) => {
      const from = generator.valueToCode(block, 'FROM', generator.ORDER_NONE) || '0';
      const to = generator.valueToCode(block, 'TO', generator.ORDER_NONE) || '0';
      return [`randomInt(${from}, ${to})`, generator.ORDER_FUNCTION_CALL];
    };
    generator.forBlock.variables_get = (block) => {
      const model = block.workspace.getVariableById(block.getFieldValue('VAR'));
      return [`getVariable(${JSON.stringify(model ? model.name : 'puntos')})`, generator.ORDER_FUNCTION_CALL];
    };
    generator.forBlock.variables_set = (block) => {
      const model = block.workspace.getVariableById(block.getFieldValue('VAR'));
      const value = generator.valueToCode(block, 'VALUE', generator.ORDER_NONE) || '0';
      return `setVariable(${JSON.stringify(model ? model.name : 'puntos')}, ${value});\n`;
    };
    return generator;
  }

  function createToolbox() {
    const category = (name, colour, blocks) => ({
      kind: 'category', name, colour,
      contents: blocks.map((type) => ({ kind: 'block', type }))
    });
    return {
      kind: 'categoryToolbox',
      contents: [
        category('Inicio / Fin', '#8b5cf6', ['tc_on_start', 'tc_start_game', 'tc_end_game', 'tc_win_action', 'tc_lose_action']),
        category('Eventos', '#a855f7', ['tc_when_key', 'tc_on_touch']),
        category('Movimiento y acciones', '#3b82f6', [
          'tc_move', 'tc_if_touch', 'tc_touching', 'tc_respawn', 'tc_projectile',
          'tc_aim_at', 'tc_advance', 'tc_patrol_x', 'tc_bounce',
          'tc_touching_entity', 'tc_remove_entity'
        ]),
        category('Economía y recursos', '#d97706', [
          'tc_coin_spawner', 'tc_set_resource', 'tc_change_resource', 'tc_if_currency'
        ]),
        category('Condicionales y lógica', '#22a06b', [
          'controls_if', 'logic_compare', 'logic_operation', 'logic_negate', 'logic_boolean'
        ]),
        { kind: 'category', name: 'Variables', colour: '#d34a91', custom: 'VARIABLE' },
        category('Matemáticas', '#f59e0b', [
          'math_number', 'math_arithmetic', 'math_random_int'
        ]),
        category('Bucles y comportamiento enemigo', '#60a5fa', [
          'tc_forever', 'tc_repeat', 'tc_enemy_routine', 'tc_reload_ammo', 'tc_defend_from_projectile'
        ]),
        category('Acciones con teclas', '#c2415d', ['tc_key_shoot', 'tc_key_build_wall', 'tc_key_temp_wall']),
        category('Vidas, munición y HUD', '#d34a91', [
          'tc_set_stat', 'tc_change_stat', 'tc_show_stat', 'tc_actor_status'
        ]),
        category('Mensajes y diálogos', '#14b8a6', ['tc_show', 'tc_dialogue', 'text']),
        category('Menús interactivos', '#f97316', [
          'tc_create_menu', 'tc_menu_option', 'tc_menu_choice'
        ])
      ]
    };
  }

  function initialize() {
    const Blockly = window.Blockly;
    defineBlocks(Blockly);
    const generator = generatorFor(Blockly);
    workspace = Blockly.inject('blockly-workspace', {
      toolbox: createToolbox(),
      renderer: 'zelos',
      media: 'https://unpkg.com/blockly@10.4.3/media/',
      trashcan: true,
      sounds: false,
      grid: { spacing: 24, length: 3, colour: '#dce1ec', snap: true },
      zoom: { controls: true, wheel: true, startScale: 0.9, maxScale: 1.4, minScale: 0.55 },
      move: { scrollbars: true, drag: true, wheel: true }
    });

    const previewPanel = document.getElementById('game-preview-panel');
    const previewToggleButton = document.getElementById('toggle-preview-button');
    previewToggleButton.addEventListener('click', () => {
      setPreviewVisible(!previewVisible, Blockly, true);
    });
    previewToggleButton.addEventListener('keydown', (event) => {
      if (previewVisible || event.code !== 'Space' || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      document.getElementById('run-button').click();
    });
    document.getElementById('run-button').addEventListener('click', () => {
      if (!previewVisible) setPreviewVisible(true, Blockly, true);
    });
    root.addEventListener('transitionend', (event) => {
      if ((event.target === root && event.propertyName === 'grid-template-columns')
        || (event.target === previewPanel && event.propertyName === 'max-height')) {
        resizeBlockly(Blockly);
      }
    });
    setPreviewVisible(readPreviewPreference(), Blockly, false);

    workspace.addChangeListener((event) => {
      if (event.isUiEvent || restoringWorkspace) return;
      const currentSnapshot = JSON.stringify(BlocklySerialization().save(workspace));
      if (currentSnapshot === lastWorkspaceSnapshot) return;
      lastWorkspaceSnapshot = currentSnapshot;
      updateProgram(generator);
      status.textContent = 'Cambios sin guardar';
      scheduleProgressSave();
    });
    document.getElementById('save-button').addEventListener('click', () => saveProgress(true));
    document.getElementById('reset-button').addEventListener('click', resetWorkspace);
    document.getElementById('duplicate-block-button').addEventListener('click', () => duplicateSelectedBlock(Blockly));
    attachExampleLoader(Blockly, generator);

    window.TramaGame.registerObjectiveListener((checks, completed) => {
      latestChecks = completionSaved ? challenge.objetivos.map(() => true) : checks;
      if (hasRun && !completionSaved && JSON.stringify(latestChecks) !== lastObjectiveSnapshot) {
        lastObjectiveSnapshot = JSON.stringify(latestChecks);
        scheduleProgressSave();
      }
      if (completionSaved) {
        latestChecks.forEach((_, index) => {
          const indicator = document.querySelector(`[data-objective="${index}"] .objective-check`);
          if (indicator) {
            indicator.textContent = '✓';
            indicator.classList.add('is-complete');
            indicator.setAttribute('aria-label', 'Cumplido');
          }
        });
      }
      if (completionSaved) {
        feedback.textContent = '¡Reto superado! Completaste todos los objetivos. El siguiente reto ya está desbloqueado.';
        feedback.classList.add('is-success');
      } else if (completed && hasRun && !completionSaving) {
        window.clearTimeout(saveTimer);
        completionSaving = true;
        feedback.textContent = '¡Objetivos cumplidos! Guardando la finalización…';
        feedback.classList.add('is-success');
        saveProgress(true, true);
      } else if (completed) {
        feedback.textContent = 'Todos los objetivos están cumplidos. Inicia el juego para guardar el reto.';
        feedback.classList.add('is-success');
      } else {
        updateIncompleteMessage();
      }
      updateNextChallenge(completionSaved);
    });
    window.TramaGame.registerRunListener(() => {
      hasRun = true;
      const { completed } = window.TramaGame.getObjectiveChecks().length
        ? { completed: window.TramaGame.getObjectiveChecks().every(Boolean) }
        : { completed: false };
      if (!completed) updateIncompleteMessage();
    });
    restoreProgress(generator);
  }

  function updateProgram(generator) {
    if (!workspace) return;
    try {
      const code = generator.workspaceToCode(workspace);
      codeOutput.textContent = code || 'Tu programa está vacío. Elige bloques para empezar.';
      window.TramaGame.runCode(code);
    } catch (error) {
      console.error('No se pudo generar el código de Blockly:', error);
      status.textContent = 'Error al generar el programa';
    }
  }

  function updateIncompleteMessage() {
    if (challenge.id === 0) {
      feedback.textContent = 'No hay objetivos obligatorios: crea, prueba y guarda tu minijuego.';
      feedback.classList.add('is-success');
      return;
    }
    const pending = challenge.objetivos.filter((_, index) => !latestChecks[index]);
    feedback.textContent = hasRun && pending.length
      ? `Todavía falta: ${pending.join(' · ')}. Puedes seguir editando y probando.`
      : 'Completa todos los objetivos para desbloquear el siguiente reto.';
    feedback.classList.remove('is-success');
  }

  function updateNextChallenge(completed) {
    const link = document.getElementById('next-challenge-link');
    const locked = document.getElementById('next-challenge-locked');
    if (!link || !locked) return;
    link.hidden = !completed;
    locked.hidden = completed;
  }

  function scheduleProgressSave() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => saveProgress(false), 1200);
  }

  async function restoreProgress(generator) {
    try {
      const response = await fetch(`api/cargar.php?reto_id=${challenge.id}`, { credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'No se pudo cargar el progreso.');
      if (data.workspace) {
        BlocklySerialization().load(data.workspace, workspace);
        status.textContent = 'Proyecto guardado cargado';
      } else {
        status.textContent = 'Espacio de trabajo vacío';
      }
      if (challenge.id === 0) {
        customAssets = data.assets_base64 || {};
        window.TramaGame.setCustomAssets(customAssets);
        renderCustomAssetGallery();
      }
      ensureDefaultVariables();
      lastWorkspaceSnapshot = JSON.stringify(BlocklySerialization().save(workspace));
      completionSaved = data.completado === true;
      if (data.completado) {
        latestChecks = challenge.objetivos.map(() => true);
        latestChecks.forEach((_, index) => {
          const indicator = document.querySelector(`[data-objective="${index}"] .objective-check`);
          if (indicator) {
            indicator.textContent = '✓';
            indicator.classList.add('is-complete');
            indicator.setAttribute('aria-label', 'Cumplido');
          }
        });
        feedback.textContent = 'Reto superado. El siguiente reto está desbloqueado.';
        feedback.classList.add('is-success');
        updateNextChallenge(true);
        window.TramaGame.restoreCompleted();
      }
      updateProgram(generator);
    } catch (error) {
      console.error('Error cargando el progreso:', error);
      status.textContent = error.message || 'No se pudo cargar el progreso';
      ensureDefaultVariables();
      lastWorkspaceSnapshot = JSON.stringify(BlocklySerialization().save(workspace));
      updateProgram(generator);
    } finally {
      restoringWorkspace = false;
      const exampleButton = document.getElementById('load-example-button');
      if (exampleButton) exampleButton.disabled = false;
    }
  }

  function attachExampleLoader(Blockly, generator) {
    const button = document.getElementById('load-example-button');
    if (!button || !challenge.workspace_ejemplo) return;
    button.addEventListener('click', async () => {
      const confirmation = await window.Swal.fire({
        icon: 'question',
        title: '¿Cargar el ejemplo?',
        text: 'Se reemplazarán los bloques de este proyecto por un juego de ejemplo. Puedes deshacerlo o reiniciar después.',
        showCancelButton: true,
        confirmButtonText: 'Cargar ejemplo',
        cancelButtonText: 'Seguir con mi juego',
        focusCancel: true
      });
      if (!confirmation.isConfirmed) return;
      try {
        Blockly.serialization.workspaces.load(challenge.workspace_ejemplo, workspace);
        ensureDefaultVariables();
        updateProgram(generator);
        if (await saveProgress(true)) showToast('Ejemplo cargado y guardado');
      } catch (error) {
        console.error('No se pudo cargar el ejemplo de juego:', error);
        window.Swal.fire({
          icon: 'error',
          title: 'No se pudo cargar el ejemplo',
          text: 'El ejemplo no contiene un workspace de Blockly válido.'
        });
      }
    });
  }

  function BlocklySerialization() {
    return window.Blockly.serialization.workspaces;
  }

  function showToast(message) {
    const toast = document.getElementById('editor-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
      toast.hidden = true;
    }, 2400);
  }

  function duplicateSelectedBlock(Blockly) {
    const selected = Blockly.common && typeof Blockly.common.getSelected === 'function'
      ? Blockly.common.getSelected()
      : (typeof Blockly.getSelected === 'function' ? Blockly.getSelected() : null);
    if (!selected || selected.workspace !== workspace || typeof selected.getRelativeToSurfaceXY !== 'function') {
      showToast('Selecciona un bloque primero para duplicarlo');
      return;
    }

    try {
      const state = JSON.parse(JSON.stringify(Blockly.serialization.blocks.save(selected)));
      const position = selected.getRelativeToSurfaceXY();
      const existingTopBlocks = new Set(workspace.getTopBlocks(false).map((block) => block.id));
      const stripBlockIds = (value) => {
        if (Array.isArray(value)) {
          value.forEach(stripBlockIds);
        } else if (value && typeof value === 'object') {
          delete value.id;
          Object.values(value).forEach(stripBlockIds);
        }
      };
      stripBlockIds(state);
      state.x = position.x + 30;
      state.y = position.y + 30;

      Blockly.Events.setGroup(true);
      try {
        Blockly.serialization.blocks.append(state, workspace);
      } finally {
        Blockly.Events.setGroup(false);
      }

      const duplicate = workspace.getTopBlocks(false).find((block) => !existingTopBlocks.has(block.id));
      if (duplicate && typeof duplicate.select === 'function') duplicate.select();
      status.textContent = 'Bloque duplicado';
      showToast('Bloque duplicado. Puedes editar sus valores.');
    } catch (error) {
      console.error('No se pudo duplicar el bloque seleccionado:', error);
      showToast('No se pudo duplicar el bloque seleccionado.');
    }
  }

  function ensureDefaultVariables() {
    ['puntos', 'vidas', 'monedas', 'municion', 'municion_max'].forEach((name) => {
      if (!workspace.getVariable(name)) workspace.createVariable(name);
    });
  }

  function attachCustomAssetHandlers() {
    const allowed = {
      'image/png': ['png'],
      'image/jpeg': ['jpg', 'jpeg'],
      'image/webp': ['webp'],
      'image/svg+xml': ['svg'],
      'image/gif': ['gif']
    };
    const modal = document.getElementById('custom-assets-modal');
    const openButton = document.getElementById('manage-assets-button');
    const closeButton = document.getElementById('close-assets-modal');
    const roleSelect = document.getElementById('asset-role');
    const fileInput = document.getElementById('asset-file');
    const assignButton = document.getElementById('assign-asset-button');
    const selectedPreview = document.getElementById('asset-selected-image');
    const previewPlaceholder = document.getElementById('asset-preview-placeholder');

    function clearSelectedPreview() {
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
      selectedPreview.removeAttribute('src');
      selectedPreview.hidden = true;
      previewPlaceholder.hidden = false;
    }

    selectedPreview.addEventListener('error', () => {
      if (selectedPreview.hidden) return;
      clearSelectedPreview();
      fileInput.value = '';
      window.Swal.fire({
        icon: 'warning',
        title: 'No se pudo mostrar la imagen',
        text: 'El archivo seleccionado no contiene una imagen válida.'
      });
    });

    function validateFile(file) {
      if (file.size > 1048576) {
        const actualSize = `${(file.size / 1048576).toFixed(2)} MB (${(file.size / 1024).toFixed(1)} KB)`;
        window.Swal.fire({
          icon: 'warning',
          title: 'Imagen demasiado grande',
          text: `El límite permitido es 1 MB (1048576 bytes). El archivo seleccionado pesa ${actualSize}.`
        });
        return false;
      }
      const extension = file.name.split('.').pop().toLowerCase();
      if (!allowed[file.type] || !allowed[file.type].includes(extension)) {
        window.Swal.fire({
          icon: 'warning',
          title: 'Formato de imagen no permitido',
          text: 'Selecciona una imagen PNG, JPEG, WEBP, SVG o GIF válida.'
        });
        return false;
      }
      return true;
    }

    function openModal() {
      modal.hidden = false;
      modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('asset-modal-open');
      closeButton.focus();
    }

    function closeModal() {
      modal.hidden = true;
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('asset-modal-open');
      openButton.focus();
    }

    openButton.addEventListener('click', openModal);
    closeButton.addEventListener('click', closeModal);
    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeModal();
    });
    document.addEventListener('keydown', (event) => {
      if (modal.hidden) return;
      if (event.key === 'Escape') {
        closeModal();
        return;
      }
      if (event.key === 'Tab') {
        const focusable = modal.querySelectorAll('button:not(:disabled), select, input');
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
    fileInput.addEventListener('change', () => {
      clearSelectedPreview();
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (!validateFile(file)) {
        fileInput.value = '';
        return;
      }
      previewObjectUrl = URL.createObjectURL(file);
      selectedPreview.src = previewObjectUrl;
      selectedPreview.hidden = false;
      previewPlaceholder.hidden = true;
    });
    assignButton.addEventListener('click', async () => {
      const role = roleSelect.value;
      const file = fileInput.files && fileInput.files[0];
      if (!role) {
        await window.Swal.fire({ icon: 'warning', title: 'Selecciona el tipo de recurso', text: 'Elige el rol que tendrá la imagen en tu juego.' });
        roleSelect.focus();
        return;
      }
      if (!file) {
        await window.Swal.fire({ icon: 'warning', title: 'Selecciona una imagen', text: 'Elige un archivo de imagen antes de asignar el recurso.' });
        fileInput.focus();
        return;
      }
      if (!validateFile(file)) return;

      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
          reader.readAsDataURL(file);
        });
        if (typeof dataUrl !== 'string') throw new Error('El archivo no produjo una Data URL válida.');
        await new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve();
          image.onerror = () => reject(new Error('El archivo seleccionado no contiene una imagen válida.'));
          image.src = dataUrl;
        });
        customAssets[role] = dataUrl;
        window.TramaGame.setCustomAssets(customAssets);
        renderCustomAssetGallery();
        if (await saveProgress(true)) {
          showCustomAssetToast('success', `${customAssetLabels[role]} asignado al juego`);
          fileInput.value = '';
          clearSelectedPreview();
        }
      } catch (error) {
        await window.Swal.fire({
          icon: 'warning',
          title: 'No se pudo asignar la imagen',
          text: error.message || 'El archivo seleccionado no es una imagen válida.'
        });
      }
    });

    renderCustomAssetGallery();
  }

  function showCustomAssetToast(icon, title) {
    window.Swal.fire({
      toast: true,
      position: 'top-end',
      icon,
      title,
      showConfirmButton: false,
      timer: 1800,
      timerProgressBar: true
    });
  }

  function renderCustomAssetGallery() {
    const gallery = document.getElementById('asset-gallery');
    const summary = document.getElementById('custom-assets-summary');
    const count = document.getElementById('asset-modal-count');
    const loadedAssets = Object.entries(customAssets).filter(([, value]) => typeof value === 'string');
    const countText = `${loadedAssets.length} / 7 cargados`;
    count.textContent = countText;
    summary.replaceChildren();
    const summaryCount = document.createElement('span');
    summaryCount.className = 'custom-assets-count';
    summaryCount.textContent = countText;
    summary.append(summaryCount);
    loadedAssets.slice(0, 4).forEach(([key, imageData]) => {
      const thumbnail = document.createElement('img');
      thumbnail.className = 'custom-assets-thumbnail';
      thumbnail.src = imageData;
      thumbnail.alt = customAssetLabels[key];
      summary.append(thumbnail);
    });

    gallery.replaceChildren();
    if (loadedAssets.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'asset-gallery-empty';
      empty.textContent = 'Aún no has asignado imágenes. Las figuras predeterminadas seguirán disponibles.';
      gallery.append(empty);
      return;
    }
    loadedAssets.forEach(([key, imageData]) => {
      const item = document.createElement('article');
      item.className = 'asset-gallery-item';
      const thumbnail = document.createElement('img');
      thumbnail.className = 'asset-gallery-thumbnail';
      thumbnail.src = imageData;
      thumbnail.alt = `Recurso ${customAssetLabels[key]}`;
      const name = document.createElement('strong');
      name.textContent = customAssetLabels[key];
      const removeButton = document.createElement('button');
      removeButton.className = 'button button-quiet asset-remove-button';
      removeButton.type = 'button';
      removeButton.textContent = 'Quitar / Restaurar por defecto';
      removeButton.addEventListener('click', async () => {
        delete customAssets[key];
        window.TramaGame.setCustomAssets(customAssets);
        renderCustomAssetGallery();
        if (await saveProgress(true)) showCustomAssetToast('success', `${customAssetLabels[key]} restaurado por defecto`);
      });
      item.append(thumbnail, name, removeButton);
      gallery.append(item);
    });
  }

  async function saveProgress(manual = false, completed = false) {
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
          workspace: BlocklySerialization().save(workspace),
          objetivos: latestChecks,
          completado: completed,
          ...(challenge.id === 0 ? { assets_base64: customAssets } : {}),
          manual
        })
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'No se pudo guardar.');
      if (completed && !data.completado) {
        throw new Error('El servidor no confirmó la finalización del reto.');
      }
      lastWorkspaceSnapshot = JSON.stringify(BlocklySerialization().save(workspace));
      if (data.completado) {
        completionSaved = true;
        feedback.textContent = '¡Reto superado! Completaste todos los objetivos. El siguiente reto ya está desbloqueado.';
        feedback.classList.add('is-success');
        updateNextChallenge(true);
      }
      status.textContent = data.completado ? 'Reto completado y progreso guardado' : 'Progreso guardado';
      return true;
    } catch (error) {
      console.error('Error guardando el progreso:', error);
      status.textContent = error.message || 'Error al guardar';
      if (challenge.id === 0 && manual) {
        window.Swal.fire({
          icon: 'warning',
          title: 'No se pudo guardar el proyecto',
          text: error.message || 'Revisa que las imágenes sean válidas y no superen 1 MB cada una.'
        });
      }
      if (completed) {
        completionSaved = false;
        feedback.textContent = 'Se cumplieron los objetivos, pero no se pudo guardar la finalización. Pulsa Guardar o vuelve a probar.';
        feedback.classList.remove('is-success');
        updateNextChallenge(false);
      }
      return false;
    } finally {
      if (completed) completionSaving = false;
    }
  }

  function resetWorkspace() {
    if (!workspace) return;
    workspace.clear();
    ensureDefaultVariables();
    window.TramaGame.reset();
    hasRun = false;
    codeOutput.textContent = 'Tu programa está vacío. Elige bloques para empezar.';
    if (!completionSaved) {
      feedback.textContent = 'Reto reiniciado. Construye tu programa para volver a intentarlo.';
      feedback.classList.remove('is-success');
    }
    updateNextChallenge(completionSaved);
    status.textContent = 'Lienzo y bloques reiniciados';
    saveProgress(true);
  }

  if (challenge.id === 0) attachCustomAssetHandlers();
  waitForBlockly();
})();
