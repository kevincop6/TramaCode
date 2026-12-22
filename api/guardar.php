<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['ok' => false, 'error' => 'Método no permitido.'], 405);
}

$csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
if (!is_string($csrf) || !hash_equals($_SESSION['tramacode_csrf'], $csrf)) {
    json_response(['ok' => false, 'error' => 'Token de seguridad inválido.'], 403);
}

$raw = file_get_contents('php://input');
if ($raw === false || strlen($raw) > 262144) {
    json_response(['ok' => false, 'error' => 'La solicitud supera el límite permitido.'], 413);
}
$input = json_decode($raw, true);
if (!is_array($input) || json_last_error() !== JSON_ERROR_NONE) {
    json_response(['ok' => false, 'error' => 'El cuerpo debe ser un objeto JSON válido.'], 400);
}

$retoId = filter_var($input['reto_id'] ?? null, FILTER_VALIDATE_INT, [
    'options' => ['min_range' => 1, 'max_range' => 5],
]);
$workspace = $input['workspace'] ?? null;
if ($retoId === false || !is_array($workspace)) {
    json_response(['ok' => false, 'error' => 'El reto o el workspace no son válidos.'], 422);
}

$workspaceJson = json_encode($workspace, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($workspaceJson === false || strlen($workspaceJson) > 200000 || !isset($workspace['blocks'])) {
    json_response(['ok' => false, 'error' => 'La estructura del workspace no es válida.'], 422);
}

try {
    $pdo = db_connection();
    $check = $pdo->prepare('SELECT id FROM retos WHERE id = :id');
    $check->execute(['id' => $retoId]);
    if (!$check->fetch()) {
        json_response(['ok' => false, 'error' => 'El reto solicitado no existe.'], 404);
    }
    $studentId = current_student_id($pdo);
    $save = $pdo->prepare(
        "INSERT INTO progreso_proyectos (usuario_id, reto_id, workspace)
         VALUES (:usuario_id, :reto_id, :workspace)
         ON DUPLICATE KEY UPDATE workspace = VALUES(workspace), actualizado_en = CURRENT_TIMESTAMP"
    );
    $save->execute([
        'usuario_id' => $studentId,
        'reto_id' => $retoId,
        'workspace' => $workspaceJson,
    ]);
    $time = $pdo->prepare(
        'SELECT DATE_FORMAT(actualizado_en, "%Y-%m-%d %H:%i:%s") FROM progreso_proyectos
         WHERE usuario_id = :usuario_id AND reto_id = :reto_id'
    );
    $time->execute(['usuario_id' => $studentId, 'reto_id' => $retoId]);
    json_response(['ok' => true, 'message' => 'Progreso guardado.', 'updated_at' => $time->fetchColumn()]);
} catch (PDOException $exception) {
    error_log('TramaCode guardar.php: ' . $exception->getMessage());
    json_response(['ok' => false, 'error' => 'No se pudo guardar el progreso. Verifica la conexión con la base de datos.'], 500);
}
