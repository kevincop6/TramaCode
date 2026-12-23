<?php
declare(strict_types=1);
require_once __DIR__ . '/config/db.php';
tramacode_require_installed();

if (
    $_SERVER['REQUEST_METHOD'] === 'POST' &&
    filter_input(INPUT_POST, 'accion', FILTER_UNSAFE_RAW) === 'guardar_nombre'
) {
    $csrf = filter_input(INPUT_POST, 'csrf_token', FILTER_UNSAFE_RAW);
    if (!is_string($csrf) || !hash_equals($_SESSION['tramacode_csrf'], $csrf)) {
        http_response_code(403);
        exit('Token de seguridad inválido.');
    }

    $nombre = filter_input(INPUT_POST, 'nombre', FILTER_UNSAFE_RAW);
    $nombre = is_string($nombre) ? trim($nombre) : '';
    if ($nombre === '' || !preg_match('/\A[^\x00-\x1F\x7F]{1,80}\z/u', $nombre)) {
        $_SESSION['tramacode_flash'] = [
            'type' => 'error',
            'message' => 'Escribe un nombre de hasta 80 caracteres para tu respaldo.',
        ];
        header('Location: index.php');
        exit;
    }

    try {
        $pdo = db_connection();
        $studentId = current_student_id($pdo);
        $updateName = $pdo->prepare('UPDATE usuarios SET nombre = :nombre WHERE id = :id');
        $updateName->execute(['nombre' => $nombre, 'id' => $studentId]);
        $_SESSION['tramacode_flash'] = [
            'type' => 'success',
            'message' => 'Nombre guardado para tus respaldos.',
        ];
        header('Location: index.php');
        exit;
    } catch (PDOException $exception) {
        error_log('TramaCode index.php nombre: ' . $exception->getMessage());
        render_database_setup_error();
    }
}

$flash = $_SESSION['tramacode_flash'] ?? null;
unset($_SESSION['tramacode_flash']);

try {
    $pdo = db_connection();
    $studentId = current_student_id($pdo);
    $statement = $pdo->prepare(
        'SELECT r.id, r.titulo, r.descripcion, r.dificultad, r.objetivos,
                p.estado, p.puntuacion, p.progreso_porcentaje
         FROM retos r
         LEFT JOIN progreso_proyectos p ON p.reto_id = r.id AND p.usuario_id = :usuario_id
         WHERE r.id BETWEEN 1 AND 5
         ORDER BY r.orden'
    );
    $statement->execute(['usuario_id' => $studentId]);
    $retos = $statement->fetchAll();
    $freeProgress = $pdo->prepare(
        'SELECT estado FROM progreso_proyectos WHERE usuario_id = :usuario_id AND reto_id = 0'
    );
    $freeProgress->execute(['usuario_id' => $studentId]);
    $freeModeStarted = $freeProgress->fetchColumn() !== false;
    $nameQuery = $pdo->prepare('SELECT nombre FROM usuarios WHERE id = :id');
    $nameQuery->execute(['id' => $studentId]);
    $nombreEstudiante = (string) ($nameQuery->fetchColumn() ?: 'Estudiante');
} catch (PDOException $exception) {
    error_log('TramaCode index.php: ' . $exception->getMessage());
    render_database_setup_error();
}
$completados = count(array_filter($retos, static fn(array $reto): bool => $reto['estado'] === 'completado'));
$progreso = count($retos) > 0
    ? (int) round(array_sum(array_map(
        static fn(array $reto): int => (int) ($reto['progreso_porcentaje'] ?? 0),
        $retos
    )) / count($retos))
    : 0;
$iconos = ['⌨️', '🪙', '🧩', '⚡', '🚀'];
?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f5f7ff">
  <meta name="csrf-token" content="<?= escape_html($_SESSION['tramacode_csrf']) ?>">
  <title>TramaCode — aprende creando juegos</title>
  <link rel="stylesheet" href="assets/css/style.css">
  <script src="https://cdn.jsdelivr.net/npm/sweetalert2@11" defer></script>
</head>
<body class="home-page">
  <header class="site-header">
    <a class="brand" href="index.php" aria-label="TramaCode, inicio">
      <img src="assets/retos/reto1/logo.png" alt="" class="brand-logo">
      <span>Trama<span class="brand-accent">Code</span></span>
    </a>
    <div class="header-note"><span class="online-dot"></span> Tu laboratorio de programación</div>
  </header>
  <main class="home-main">
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">APRENDE · CREA · JUEGA</p>
        <h1>Tu próxima aventura<br>empieza con un bloque.</h1>
        <p>Aprende lógica de programación creando minijuegos. Arrastra bloques, prueba tus ideas y descubre lo que puedes construir.</p>
      </div>
      <div class="progress-card">
        <div class="progress-top"><span>Tu progreso</span><strong><?= $progreso ?>%</strong></div>
        <div class="progress-track" role="progressbar" aria-valuenow="<?= $progreso ?>" aria-valuemin="0" aria-valuemax="100">
          <span style="width: <?= $progreso ?>%"></span>
        </div>
        <small><?= $completados ?> de <?= count($retos) ?> retos completados</small>
      </div>
    </section>

    <section class="challenge-section" aria-labelledby="challenges-title">
      <div class="section-heading">
        <div><p class="eyebrow">ELIGE TU MISIÓN</p><h2 id="challenges-title">Retos de programación</h2></div>
        <span class="keyboard-hint">Diseñado para teclado y mouse</span>
      </div>
      <div class="challenge-grid">
        <?php foreach ($retos as $reto): ?>
          <?php
          $id = (int) $reto['id'];
          $estado = $reto['estado'] ?? null;
          $statusText = $estado === 'completado' ? 'Completado' : ($estado === 'en_progreso' ? 'En progreso' : 'Por empezar');
          ?>
          <article class="challenge-card challenge-card-<?= $id ?>">
            <div class="challenge-card-top">
              <span class="challenge-icon" aria-hidden="true"><?= $iconos[$id - 1] ?></span>
              <span class="difficulty"><?= escape_html($reto['dificultad']) ?></span>
            </div>
            <p class="challenge-number">RETO <?= $id ?></p>
            <h3><?= escape_html($reto['titulo']) ?></h3>
            <p class="challenge-description"><?= escape_html($reto['descripcion']) ?></p>
            <div class="challenge-card-bottom">
              <span class="challenge-status"><span class="status-dot status-<?= $estado === 'completado' ? 'done' : ($estado ? 'active' : 'new') ?>"></span><?= escape_html($statusText) ?></span>
              <span class="challenge-percent"><?= (int) ($reto['progreso_porcentaje'] ?? 0) ?>%</span>
              <a class="challenge-link" href="editor.php?reto=<?= $id ?>" aria-label="Abrir reto <?= $id ?>: <?= escape_html($reto['titulo']) ?>">Abrir <span aria-hidden="true">→</span></a>
            </div>
          </article>
        <?php endforeach; ?>
        <article class="challenge-card free-mode-card">
          <div class="challenge-card-top">
            <span class="challenge-icon" aria-hidden="true">🎮</span>
            <span class="difficulty">SIN LÍMITES</span>
          </div>
          <p class="challenge-number">PROYECTO PERSONAL</p>
          <h3>Modo Libre: Tu Propio Juego</h3>
          <p class="challenge-description">Crea el minijuego que imagines con todos los bloques, sin objetivos obligatorios, y personaliza sus imágenes.</p>
          <div class="challenge-card-bottom">
            <span class="challenge-status"><span class="status-dot status-<?= $freeModeStarted ? 'active' : 'new' ?>"></span><?= $freeModeStarted ? 'En progreso' : 'Espacio libre' ?></span>
            <span class="challenge-percent">Opcional</span>
            <a class="challenge-link" href="editor.php?reto=libre" aria-label="Abrir Modo Libre: Tu Propio Juego">Crear <span aria-hidden="true">→</span></a>
          </div>
        </article>
      </div>
    </section>

    <section class="backup-section" aria-labelledby="backup-title">
      <div class="backup-copy">
        <p class="eyebrow">RESPALDO Y ENTREGA DE AVANCE</p>
        <h2 id="backup-title">Lleva tu aprendizaje contigo</h2>
        <p>Exporta tus cinco retos en un archivo JSON o importa una entrega para revisar su progreso.</p>
      </div>
      <form class="backup-name-form" method="post" action="index.php">
        <label for="student-name">Nombre del estudiante</label>
        <div class="backup-inline">
          <input id="student-name" name="nombre" type="text" maxlength="80" value="<?= escape_html($nombreEstudiante) ?>" required>
          <input type="hidden" name="accion" value="guardar_nombre">
          <input type="hidden" name="csrf_token" value="<?= escape_html($_SESSION['tramacode_csrf']) ?>">
          <button class="button button-quiet" type="submit">Guardar nombre</button>
        </div>
      </form>
      <div class="backup-actions">
        <a class="button button-primary" href="api/exportar.php"><span aria-hidden="true">↓</span> Exportar avance (.json)</a>
        <form id="backup-import-form" action="api/importar.php" method="post" enctype="multipart/form-data">
          <input type="hidden" name="csrf_token" value="<?= escape_html($_SESSION['tramacode_csrf']) ?>">
          <label class="backup-file-label" for="backup-file">Archivo del estudiante</label>
          <div class="backup-inline">
            <input id="backup-file" name="archivo" type="file" accept=".json,application/json" required>
            <button class="button button-quiet" type="submit">Importar avance (.json)</button>
          </div>
        </form>
      </div>
      <p id="backup-feedback" class="backup-feedback<?= is_array($flash) && ($flash['type'] ?? '') === 'error' ? ' is-error' : (is_array($flash) ? ' is-success' : '') ?>" role="status" aria-live="polite"><?= is_array($flash) ? escape_html((string) ($flash['message'] ?? '')) : '' ?></p>
    </section>
  </main>
  <footer class="site-footer"><span>TramaCode</span><span>Hecho para aprender haciendo.</span></footer>
  <script>
    (() => {
      const form = document.getElementById('backup-import-form');
      const feedback = document.getElementById('backup-feedback');
      const fileInput = document.getElementById('backup-file');
      if (!form || !feedback || !fileInput) return;

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!fileInput.files.length) {
          feedback.textContent = 'Selecciona un archivo .json para importar.';
          feedback.className = 'backup-feedback is-error';
          window.Swal.fire({ icon: 'warning', title: 'Selecciona un archivo', text: 'Elige un respaldo .json para importar.' });
          return;
        }
        if (fileInput.files[0].size > 12000000) {
          feedback.textContent = 'El archivo supera el límite de importación de 12 MB.';
          feedback.className = 'backup-feedback is-error';
          window.Swal.fire({ icon: 'warning', title: 'Archivo demasiado grande', text: 'El respaldo no puede superar 12 MB.' });
          return;
        }

        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        feedback.textContent = 'Validando e importando el avance…';
        feedback.className = 'backup-feedback';
        try {
          const response = await fetch(form.action, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Accept': 'application/json',
              'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content
            },
            body: new FormData(form)
          });
          const result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'No se pudo importar el archivo.');
          await window.Swal.fire({ icon: 'success', title: 'Avance importado', text: result.message || 'Se restauraron tus retos y el Modo Libre.' });
          window.location.assign('index.php');
        } catch (error) {
          feedback.textContent = error.message || 'No se pudo importar el archivo.';
          feedback.className = 'backup-feedback is-error';
          window.Swal.fire({ icon: 'warning', title: 'No se pudo importar', text: error.message || 'El JSON está dañado o no es un respaldo válido.' });
        } finally {
          button.disabled = false;
        }
      });
    })();
  </script>
</body>
</html>
