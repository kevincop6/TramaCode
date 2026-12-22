<?php
declare(strict_types=1);
require_once __DIR__ . '/config/db.php';

$retoId = filter_input(INPUT_GET, 'reto', FILTER_VALIDATE_INT, [
    'options' => ['min_range' => 1, 'max_range' => 5],
]);
if ($retoId === false || $retoId === null) {
    http_response_code(404);
    exit('Reto no encontrado.');
}

try {
    $query = db_connection()->prepare(
        'SELECT id, titulo, descripcion, objetivos, dificultad, bloques_permitidos, imagenes
         FROM retos WHERE id = :id'
    );
    $query->execute(['id' => $retoId]);
    $reto = $query->fetch();
} catch (PDOException $exception) {
    error_log('TramaCode editor.php: ' . $exception->getMessage());
    render_database_setup_error();
}
if (!$reto) {
    http_response_code(404);
    exit('Reto no encontrado.');
}
$reto['id'] = (int) $reto['id'];
$reto['objetivos'] = json_decode($reto['objetivos'], true) ?: [];
$reto['bloques_permitidos'] = json_decode($reto['bloques_permitidos'], true) ?: [];
$reto['imagenes'] = json_decode($reto['imagenes'], true) ?: [];
$retoJson = json_encode($reto, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE);
?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf-token" content="<?= escape_html($_SESSION['tramacode_csrf']) ?>">
  <title><?= escape_html($reto['titulo']) ?> — TramaCode</title>
  <link rel="stylesheet" href="assets/css/style.css">
  <script src="https://unpkg.com/blockly@10.4.3/blockly_compressed.js" defer></script>
  <script src="https://unpkg.com/blockly@10.4.3/blocks_compressed.js" defer></script>
  <script src="https://unpkg.com/blockly@10.4.3/javascript_compressed.js" defer></script>
  <script src="https://unpkg.com/blockly@10.4.3/msg/es.js" defer></script>
  <script src="assets/js/game-engine.js" defer></script>
  <script src="assets/js/blockly-init.js" defer></script>
</head>
<body class="editor-page">
  <header class="editor-header">
    <a class="brand editor-brand" href="index.php" aria-label="Volver a TramaCode">
      <span class="brand-mark">T</span><span>Trama<span class="brand-accent">Code</span></span>
    </a>
    <div class="editor-title"><a href="index.php">Retos</a><span aria-hidden="true">/</span><span><?= escape_html($reto['titulo']) ?></span></div>
    <div class="editor-header-right"><span class="difficulty"><?= escape_html($reto['dificultad']) ?></span><span class="keyboard-hint">Nivel <?= $retoId ?> de 5</span></div>
  </header>
  <main class="editor-layout" data-reto='<?= $retoJson ?>'>
    <section class="editor-panel workspace-panel" aria-label="Editor de bloques">
      <div class="panel-heading">
        <div><p class="eyebrow">CONSTRUYE TU PROGRAMA</p><h1>Bloques</h1></div>
        <span class="shortcut-badge">Ctrl Z / Ctrl Y</span>
      </div>
      <div id="blockly-workspace" aria-label="Área de bloques Blockly"></div>
      <div class="workspace-foot"><span class="online-dot"></span><span id="save-status">Listo para crear</span></div>
    </section>

    <section class="editor-panel game-panel" aria-label="Vista previa del juego">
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
        <span class="mission-step">MISIÓN <?= $retoId ?></span>
      </div>
      <div class="mission-content">
        <p class="eyebrow">TU OBJETIVO</p>
        <h2><?= escape_html($reto['titulo']) ?></h2>
        <p class="mission-description"><?= escape_html($reto['descripcion']) ?></p>
        <ul class="objective-list">
          <?php foreach ($reto['objetivos'] as $objetivo): ?>
            <li><span class="objective-check" aria-hidden="true">✓</span><?= escape_html((string) $objetivo) ?></li>
          <?php endforeach; ?>
        </ul>
        <div class="mission-tip"><span aria-hidden="true">✦</span><p><strong>Pista</strong><br>Arrastra los bloques al espacio de trabajo y encájalos para dar instrucciones.</p></div>
      </div>
      <nav class="challenge-nav" aria-label="Navegar entre retos">
        <?php if ($retoId > 1): ?><a href="editor.php?reto=<?= $retoId - 1 ?>">← Reto anterior</a><?php endif; ?>
        <?php if ($retoId < 5): ?><a href="editor.php?reto=<?= $retoId + 1 ?>">Reto siguiente →</a><?php endif; ?>
      </nav>
    </aside>
  </main>
</body>
</html>
