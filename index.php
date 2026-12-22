<?php
declare(strict_types=1);
require_once __DIR__ . '/config/db.php';

try {
    $pdo = db_connection();
    $statement = $pdo->prepare(
        'SELECT r.id, r.titulo, r.descripcion, r.dificultad, r.objetivos,
                p.estado, p.puntuacion
         FROM retos r
         LEFT JOIN usuarios u ON u.session_key = :session_key
         LEFT JOIN progreso_proyectos p ON p.reto_id = r.id AND p.usuario_id = u.id
         ORDER BY r.orden'
    );
    $statement->execute(['session_key' => $_SESSION['tramacode_session_key']]);
    $retos = $statement->fetchAll();
} catch (PDOException $exception) {
    error_log('TramaCode index.php: ' . $exception->getMessage());
    render_database_setup_error();
}
$completados = count(array_filter($retos, static fn(array $reto): bool => $reto['estado'] === 'completado'));
$progreso = count($retos) > 0 ? (int) round($completados * 100 / count($retos)) : 0;
$iconos = ['⌨️', '🪙', '🧩', '⚡', '🚀'];
?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f5f7ff">
  <title>TramaCode — aprende creando juegos</title>
  <link rel="stylesheet" href="assets/css/style.css">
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
              <a class="challenge-link" href="editor.php?reto=<?= $id ?>" aria-label="Abrir reto <?= $id ?>: <?= escape_html($reto['titulo']) ?>">Abrir <span aria-hidden="true">→</span></a>
            </div>
          </article>
        <?php endforeach; ?>
      </div>
    </section>
  </main>
  <footer class="site-footer"><span>TramaCode</span><span>Hecho para aprender haciendo.</span></footer>
</body>
</html>
