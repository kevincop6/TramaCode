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
    $pdo = db_connection();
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
        <div class="workspace-actions">
          <span class="shortcut-badge">Ctrl Z / Ctrl Y</span>
          <button id="duplicate-block-button" class="button button-quiet duplicate-button" type="button" title="Duplica el bloque seleccionado y su contenido">
            <span aria-hidden="true">▢</span> Duplicar seleccionado
          </button>
        </div>
      </div>
      <div id="blockly-workspace" aria-label="Área de bloques Blockly"></div>
      <div class="workspace-foot"><span class="online-dot"></span><span id="save-status">Listo para crear</span></div>
      <div id="editor-toast" class="editor-toast" role="status" aria-live="polite" hidden></div>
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
          <?php foreach ($reto['objetivos'] as $index => $objetivo): ?>
            <li data-objective="<?= (int) $index ?>">
              <span class="objective-check" role="img" aria-label="Pendiente">○</span>
              <span><?= escape_html((string) $objetivo) ?></span>
            </li>
          <?php endforeach; ?>
        </ul>
        <p id="game-score" class="game-score" aria-live="polite">Puntos: 0 · Vidas: 3</p>
        <div id="objective-feedback" class="objective-feedback" role="status" aria-live="polite">Completa los objetivos para desbloquear el siguiente reto.</div>
        <div class="mission-tip"><span aria-hidden="true">✦</span><p><strong>Pista</strong><br>Arrastra los bloques al espacio de trabajo y encájalos para dar instrucciones.</p></div>
      </div>
      <nav class="challenge-nav" aria-label="Navegar entre retos">
        <?php if ($retoId > 1): ?><a href="editor.php?reto=<?= $retoId - 1 ?>">← Reto anterior</a><?php endif; ?>
        <?php if ($retoId < 5): ?>
          <a id="next-challenge-link" href="editor.php?reto=<?= $retoId + 1 ?>" <?= $isCompleted ? '' : 'hidden' ?>>Reto siguiente →</a>
          <span id="next-challenge-locked" class="challenge-locked" <?= $isCompleted ? 'hidden' : '' ?>>Completa los objetivos para continuar</span>
        <?php endif; ?>
      </nav>
    </aside>
  </main>
</body>
</html>
