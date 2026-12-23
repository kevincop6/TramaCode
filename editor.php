<?php
declare(strict_types=1);
require_once __DIR__ . '/config/db.php';

$requestedReto = $_GET['reto'] ?? null;
$retoId = $requestedReto === 'libre'
    ? 0
    : filter_var($requestedReto, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 5]]);
if ($retoId === false || $retoId === null) {
    http_response_code(404);
    exit('Reto no encontrado.');
}

try {
    $pdo = db_connection();
    if ($retoId === 0) {
        ensure_free_project_challenge($pdo);
    }
    if ($retoId > 1) {
        $previousChallenge = $pdo->prepare(
            'SELECT p.estado FROM progreso_proyectos p
             INNER JOIN usuarios u ON u.id = p.usuario_id
             WHERE u.session_key = :session_key AND p.reto_id = :reto_id'
        );
        $previousChallenge->execute([
            'session_key' => $_SESSION['tramacode_session_key'],
            'reto_id' => $retoId - 1,
        ]);
        if ($previousChallenge->fetchColumn() !== 'completado') {
            http_response_code(403);
            echo '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="assets/css/style.css"><title>Reto bloqueado — TramaCode</title><body class="editor-page"><main class="locked-page"><p class="eyebrow">SIGUE PRACTICANDO</p><h1>Este reto aún está bloqueado</h1><p>Completa todos los objetivos del reto anterior para desbloquear el siguiente.</p><a class="button button-primary" href="editor.php?reto=' . ($retoId - 1) . '">Volver al reto anterior</a><a class="button button-quiet" href="index.php">Ver los retos</a></main></body></html>';
            exit;
        }
    }

    $query = $pdo->prepare(
        'SELECT id, titulo, descripcion, objetivos, dificultad, bloques_permitidos, imagenes
         FROM retos WHERE id = :id'
    );
    $query->execute(['id' => $retoId]);
    $reto = $query->fetch();
} catch (PDOException $exception) {
    error_log('TramaCode editor.php: ' . $exception->getMessage());
    render_database_setup_error();
}
$progressQuery = $pdo->prepare(
    'SELECT p.estado FROM progreso_proyectos p
     INNER JOIN usuarios u ON u.id = p.usuario_id
     WHERE u.session_key = :session_key AND p.reto_id = :reto_id'
);
$progressQuery->execute([
    'session_key' => $_SESSION['tramacode_session_key'],
    'reto_id' => $retoId,
]);
$isCompleted = $progressQuery->fetchColumn() === 'completado';
if (!$reto) {
    http_response_code(404);
    exit('Reto no encontrado.');
}
$reto['id'] = (int) $reto['id'];
$reto['objetivos'] = json_decode($reto['objetivos'], true) ?: [];
$reto['bloques_permitidos'] = json_decode($reto['bloques_permitidos'], true) ?: [];
$reto['imagenes'] = json_decode($reto['imagenes'], true) ?: [];
if ($retoId === 0) {
    $exampleContents = file_get_contents(__DIR__ . '/examples/reto-interacciones.json');
    if ($exampleContents === false) {
        http_response_code(500);
        exit('No se pudo leer la configuración del ejemplo de juego.');
    }
    try {
        $example = json_decode($exampleContents, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $exception) {
        error_log('TramaCode editor.php: ejemplo JSON inválido: ' . $exception->getMessage());
        http_response_code(500);
        exit('La configuración del ejemplo de juego no es válida.');
    }
    if (!is_array($example) || !is_array($example['mundo'] ?? null) || !is_array($example['workspace'] ?? null)) {
        http_response_code(500);
        exit('La configuración del ejemplo de juego está incompleta.');
    }
    $reto['gameplay'] = $example['mundo'];
    $reto['workspace_ejemplo'] = $example['workspace'];
}
$retoJson = json_encode($reto, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE);
?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf-token" content="<?= escape_html($_SESSION['tramacode_csrf']) ?>">
  <title><?= escape_html($reto['titulo']) ?> — TramaCode</title>
  <link rel="stylesheet" href="assets/css/style.css?v=<?= (int) filemtime(__DIR__ . '/assets/css/style.css') ?>">
  <script src="https://cdn.jsdelivr.net/npm/sweetalert2@11" defer></script>
  <script src="https://unpkg.com/blockly@10.4.3/blockly_compressed.js" defer></script>
  <script src="https://unpkg.com/blockly@10.4.3/blocks_compressed.js" defer></script>
  <script src="https://unpkg.com/blockly@10.4.3/javascript_compressed.js" defer></script>
  <script src="https://unpkg.com/blockly@10.4.3/msg/es.js" defer></script>
  <script src="assets/js/game-engine.js?v=<?= (int) filemtime(__DIR__ . '/assets/js/game-engine.js') ?>" defer></script>
  <script src="assets/js/blockly-init.js?v=<?= (int) filemtime(__DIR__ . '/assets/js/blockly-init.js') ?>" defer></script>
</head>
<body class="editor-page">
  <header class="editor-header">
    <a class="brand editor-brand" href="index.php" aria-label="Volver a TramaCode">
      <span class="brand-mark">T</span><span>Trama<span class="brand-accent">Code</span></span>
    </a>
    <div class="editor-title"><a href="index.php">Retos</a><span aria-hidden="true">/</span><span><?= escape_html($reto['titulo']) ?></span></div>
    <div class="editor-header-right"><span class="difficulty"><?= escape_html($reto['dificultad']) ?></span><span class="keyboard-hint"><?= $retoId === 0 ? 'Proyecto sin objetivos obligatorios' : 'Nivel ' . $retoId . ' de 5' ?></span></div>
  </header>
  <main class="editor-layout" data-reto='<?= $retoJson ?>'>
    <section class="editor-panel workspace-panel" aria-label="Editor de bloques">
      <div class="panel-heading">
        <div><p class="eyebrow">CONSTRUYE TU PROGRAMA</p><h1>Bloques</h1></div>
        <div class="workspace-actions">
          <span class="shortcut-badge">Ctrl Z / Ctrl Y</span>
          <?php if ($retoId === 0): ?>
            <button id="load-example-button" class="button button-quiet load-example-button" type="button" disabled title="Carga un minijuego de ejemplo para probar los bloques nuevos">Cargar ejemplo</button>
          <?php endif; ?>
          <button id="toggle-preview-button" class="button button-quiet preview-toggle-button" type="button" aria-controls="game-preview-panel" aria-expanded="true" title="Oculta la vista previa para tener más espacio al armar tus bloques">
            <span id="preview-toggle-icon" aria-hidden="true">▣</span>
            <span id="preview-toggle-label">Ocultar juego</span>
          </button>
          <button id="duplicate-block-button" class="button button-quiet duplicate-button" type="button" title="Duplica el bloque seleccionado y su contenido">
            <span aria-hidden="true">▢</span> Duplicar seleccionado
          </button>
        </div>
      </div>
      <div id="blockly-workspace" aria-label="Área de bloques Blockly"></div>
      <div class="workspace-foot"><span class="online-dot"></span><span id="save-status">Listo para crear</span></div>
      <div id="editor-toast" class="editor-toast" role="status" aria-live="polite" hidden></div>
    </section>

    <section id="game-preview-panel" class="editor-panel game-panel" aria-label="Vista previa del juego">
      <div class="game-panel-heading"><div><p class="eyebrow">VISTA PREVIA</p><h2>Tu minijuego</h2></div><span class="live-badge"><span></span> EN VIVO</span></div>
      <div class="canvas-wrap">
        <canvas id="game-canvas" width="640" height="400" aria-label="Escenario del minijuego"></canvas>
      </div>
      <div class="game-toolbar">
        <button id="run-button" class="button button-primary" type="button" title="Probar (Espacio)"><span aria-hidden="true">▶</span> Probar <kbd>Espacio</kbd></button>
        <button id="reset-button" class="button button-quiet" type="button"><span aria-hidden="true">↻</span> Reiniciar</button>
        <button id="save-button" class="button button-quiet" type="button"><span aria-hidden="true">▣</span> Guardar</button>
      </div>
      <p class="control-hint">Usa <strong>← ↑ → ↓</strong> o <strong>W A S D</strong> para jugar.</p>
      <details class="code-details">
        <summary><span aria-hidden="true">&lt;/&gt;</span> Ver código JavaScript</summary>
        <pre id="generated-code"><code>Conecta tus bloques para generar código.</code></pre>
      </details>
    </section>

    <aside class="editor-panel mission-panel" aria-label="Objetivos del reto">
      <div class="mission-image-wrap">
        <img src="<?= escape_html($reto['imagenes']['logo'] ?? '') ?>" alt="" class="mission-logo" onerror="this.hidden=true">
        <span class="mission-step"><?= $retoId === 0 ? 'MODO LIBRE' : 'MISIÓN ' . $retoId ?></span>
      </div>
      <div class="mission-content">
        <p class="eyebrow"><?= $retoId === 0 ? 'TU PROYECTO' : 'TU OBJETIVO' ?></p>
        <h2><?= escape_html($reto['titulo']) ?></h2>
        <p class="mission-description"><?= escape_html($reto['descripcion']) ?></p>
        <?php if ($retoId === 0): ?>
          <section class="custom-assets" aria-labelledby="custom-assets-title">
            <h3 id="custom-assets-title">Mis Recursos (Imágenes)</h3>
            <p>Personaliza el escenario y los elementos del juego. Máximo 1 MB por imagen.</p>
            <div id="custom-assets-summary" class="custom-assets-summary" aria-live="polite"></div>
            <button id="manage-assets-button" class="button button-primary custom-assets-open" type="button" aria-haspopup="dialog" aria-controls="custom-assets-modal">
              <span aria-hidden="true">▧</span> Subir / Gestionar Recursos
            </button>
          </section>
        <?php else: ?>
          <ul class="objective-list">
            <?php foreach ($reto['objetivos'] as $index => $objetivo): ?>
              <li data-objective="<?= (int) $index ?>">
                <span class="objective-check" role="img" aria-label="Pendiente">○</span>
                <span><?= escape_html((string) $objetivo) ?></span>
              </li>
            <?php endforeach; ?>
          </ul>
        <?php endif; ?>
        <p id="game-score" class="game-score" aria-live="polite">Puntos: 0 · Vidas: 3</p>
        <div id="objective-feedback" class="objective-feedback<?= $retoId === 0 ? ' is-success' : '' ?>" role="status" aria-live="polite"><?= $retoId === 0 ? 'No hay objetivos obligatorios: crea, prueba y guarda tu minijuego.' : 'Completa los objetivos para desbloquear el siguiente reto.' ?></div>
        <?php if ($retoId !== 0): ?>
          <div class="mission-tip"><span aria-hidden="true">✦</span><p><strong>Pista</strong><br>Arrastra los bloques al espacio de trabajo y encájalos para dar instrucciones.</p></div>
        <?php endif; ?>
      </div>
      <nav class="challenge-nav" aria-label="Navegar entre retos">
        <?php if ($retoId === 0): ?>
          <a href="index.php">← Volver a todos los retos</a>
        <?php else: ?>
          <?php if ($retoId > 1): ?><a href="editor.php?reto=<?= $retoId - 1 ?>">← Reto anterior</a><?php endif; ?>
          <?php if ($retoId < 5): ?>
            <a id="next-challenge-link" href="editor.php?reto=<?= $retoId + 1 ?>" <?= $isCompleted ? '' : 'hidden' ?>>Reto siguiente →</a>
            <span id="next-challenge-locked" class="challenge-locked" <?= $isCompleted ? 'hidden' : '' ?>>Completa los objetivos para continuar</span>
          <?php endif; ?>
        <?php endif; ?>
      </nav>
    </aside>
  </main>
  <?php if ($retoId === 0): ?>
    <div id="custom-assets-modal" class="asset-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="asset-modal-title" aria-hidden="true" hidden>
      <section class="asset-modal">
        <header class="asset-modal-header">
          <div>
            <p class="eyebrow">PERSONALIZA TU JUEGO</p>
            <h2 id="asset-modal-title">Mis Recursos (Imágenes)</h2>
          </div>
          <button id="close-assets-modal" class="asset-modal-close" type="button" aria-label="Cerrar ventana">×</button>
        </header>
        <div class="asset-modal-content">
          <section class="asset-upload-panel" aria-labelledby="asset-upload-title">
            <h3 id="asset-upload-title">Asignar una imagen</h3>
            <label for="asset-role">Tipo de recurso</label>
            <select id="asset-role">
              <option value="">Selecciona un tipo de recurso</option>
              <option value="fondo">Escenario / Fondo principal</option>
              <option value="jugador">Personaje principal (Jugador)</option>
              <option value="moneda">Moneda / Objeto recolectable</option>
              <option value="pared">Pared / Obstáculo</option>
              <option value="enemigo">Enemigo / Peligro</option>
              <option value="meta">Meta / Objetivo final</option>
              <option value="proyectil">Proyectil / Disparo</option>
            </select>
            <label for="asset-file">Imagen (máximo 1 MB)</label>
            <input id="asset-file" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif">
            <div class="asset-selected-preview" aria-live="polite">
              <img id="asset-selected-image" alt="Vista previa de la imagen seleccionada" hidden>
              <div id="asset-preview-placeholder" class="asset-preview-placeholder">
                <svg viewBox="0 0 80 64" aria-hidden="true">
                  <rect x="3" y="3" width="74" height="58" rx="12" fill="#eeecff"></rect>
                  <circle cx="27" cy="23" r="6" fill="#a99ff4"></circle>
                  <path d="M12 51 30 33l10 10 8-8 20 16H12Z" fill="#8174e9"></path>
                  <path d="M12 51 30 38l9 8 8-7 14 12H12Z" fill="#b3aaf7"></path>
                </svg>
                <strong>Tu imagen aparecerá aquí</strong>
                <span>Elige una imagen para ver la vista previa.</span>
              </div>
            </div>
            <button id="assign-asset-button" class="button button-primary" type="button">Asignar recurso</button>
          </section>
          <section class="asset-gallery-panel" aria-labelledby="asset-gallery-title">
            <div class="asset-gallery-heading">
              <h3 id="asset-gallery-title">Recursos asignados</h3>
              <span id="asset-modal-count" class="asset-count"></span>
            </div>
            <div id="asset-gallery" class="asset-gallery"></div>
          </section>
        </div>
      </section>
    </div>
  <?php endif; ?>
</body>
</html>
