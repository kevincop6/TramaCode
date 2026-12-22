<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    json_response(['ok' => false, 'error' => 'Método no permitido.'], 405);
}

$retoId = filter_input(INPUT_GET, 'reto_id', FILTER_VALIDATE_INT, [
    'options' => ['min_range' => 1, 'max_range' => 5],
]);
if ($retoId === false || $retoId === null) {
    json_response(['ok' => false, 'error' => 'El identificador del reto no es válido.'], 422);
}

try {
    $pdo = db_connection();
    $reto = $pdo->prepare('SELECT id FROM retos WHERE id = :id');
    $reto->execute(['id' => $retoId]);
    if (!$reto->fetch()) {
        json_response(['ok' => false, 'error' => 'El reto solicitado no existe.'], 404);
    }

    $student = $pdo->prepare('SELECT id FROM usuarios WHERE session_key = :session_key');
    $student->execute(['session_key' => $_SESSION['tramacode_session_key']]);
    $studentId = $student->fetchColumn();
    if ($studentId === false) {
        json_response([
            'ok' => true,
            'reto_id' => $retoId,
            'workspace' => null,
            'estado' => 'en_progreso',
            'completado' => false,
        ]);
    }

    $query = $pdo->prepare(
        'SELECT workspace, estado FROM progreso_proyectos
         WHERE usuario_id = :usuario_id AND reto_id = :reto_id'
    );
    $query->execute(['usuario_id' => $studentId, 'reto_id' => $retoId]);
    $progress = $query->fetch();
    json_response([
        'ok' => true,
        'reto_id' => $retoId,
        'workspace' => $progress ? json_decode($progress['workspace'], true) : null,
        'estado' => $progress['estado'] ?? 'en_progreso',
        'completado' => ($progress['estado'] ?? '') === 'completado',
    ]);
} catch (PDOException $exception) {
    error_log('TramaCode cargar.php: ' . $exception->getMessage());
    json_response(['ok' => false, 'error' => 'No se pudo cargar el progreso. Verifica la conexión con la base de datos.'], 500);
}
