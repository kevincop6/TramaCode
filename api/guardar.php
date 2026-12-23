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
if ($raw === false || strlen($raw) > 12000000) {
    json_response(['ok' => false, 'error' => 'La solicitud supera el límite permitido.'], 413);
}
$decodedInput = json_decode($raw);
$input = json_decode($raw, true);
if (!$decodedInput instanceof stdClass || !is_array($input) || json_last_error() !== JSON_ERROR_NONE) {
    json_response(['ok' => false, 'error' => 'El cuerpo debe ser un objeto JSON válido.'], 400);
}

$retoId = filter_var($input['reto_id'] ?? null, FILTER_VALIDATE_INT, [
    'options' => ['min_range' => 0, 'max_range' => 5],
]);
$workspace = $input['workspace'] ?? null;
if ($retoId === false || !is_array($workspace) || !(($decodedInput->workspace ?? null) instanceof stdClass)) {
    json_response(['ok' => false, 'error' => 'El reto o el workspace no son válidos.'], 422);
}
if ($workspace === [] && get_object_vars($decodedInput->workspace) === []) {
    $workspace = ['blocks' => ['languageVersion' => 0, 'blocks' => []]];
}
$requestedCompletion = ($input['completado'] ?? false) === true;
$objectives = $input['objetivos'] ?? [];
if (!is_array($objectives) || array_filter($objectives, static fn($value): bool => !is_bool($value)) !== []) {
    json_response(['ok' => false, 'error' => 'El estado de los objetivos no es válido.'], 422);
}

$workspaceJson = json_encode($workspace, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if (
    $workspaceJson === false ||
    strlen($workspaceJson) > 200000 ||
    (!array_key_exists('blocks', $workspace) && !array_key_exists('variables', $workspace)) ||
    (array_key_exists('blocks', $workspace) && !is_array($workspace['blocks']))
) {
    json_response(['ok' => false, 'error' => 'La estructura del workspace no es válida.'], 422);
}
$assetsJson = null;
if ($retoId === 0) {
    $assetInput = property_exists($decodedInput, 'assets_base64')
        ? $decodedInput->assets_base64
        : (object) [];
    if (!($assetInput instanceof stdClass)) {
        json_response(['ok' => false, 'error' => 'El diccionario assets_base64 no es válido.'], 422);
    }
    $assets = validate_image_assets($assetInput);
    if ($assets === null) {
        json_response([
            'ok' => false,
            'error' => 'Una imagen personalizada tiene formato inválido o supera el límite de 1 MB por archivo.',
        ], 422);
    }
    $assetsJson = json_encode($assets, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($assetsJson === false) {
        json_response(['ok' => false, 'error' => 'No se pudieron procesar las imágenes personalizadas.'], 422);
    }
} elseif (!empty($input['assets_base64'])) {
    json_response(['ok' => false, 'error' => 'Las imágenes personalizadas solo se permiten en el Modo Libre.'], 422);
}

try {
    $pdo = db_connection();
    $check = $pdo->prepare('SELECT id, objetivos FROM retos WHERE id = :id');
    $check->execute(['id' => $retoId]);
    $reto = $check->fetch();
    if (!$reto) {
        json_response(['ok' => false, 'error' => 'El reto solicitado no existe.'], 404);
    }
    $requiredObjectives = json_decode($reto['objetivos'], true);
    if (!is_array($requiredObjectives) || count($objectives) !== count($requiredObjectives)) {
        json_response(['ok' => false, 'error' => 'Envía el estado de todos los objetivos antes de guardar.'], 422);
    }
    $percentage = $retoId === 0
        ? 0
        : (int) round(
            count(array_filter($objectives, static fn(bool $complete): bool => $complete))
            * 100 / max(1, count($requiredObjectives))
        );
    $verifiedCompletion = $retoId !== 0 && $requestedCompletion && !in_array(false, $objectives, true);
    if ($requestedCompletion && !$verifiedCompletion) {
        json_response(['ok' => false, 'error' => 'No se puede completar el reto si faltan objetivos.'], 422);
    }
    $studentId = current_student_id($pdo);
    $save = $pdo->prepare(
        "INSERT INTO progreso_proyectos
          (usuario_id, reto_id, workspace, assets_json, estado, progreso_porcentaje, completado_en, guardado_explicito)
         VALUES
          (:usuario_id, :reto_id, :workspace, :assets_json, :estado, :progreso_porcentaje,
           IF(:verified = 1, CURRENT_TIMESTAMP, NULL), :manual)
         ON DUPLICATE KEY UPDATE
          workspace = VALUES(workspace),
          assets_json = VALUES(assets_json),
          progreso_porcentaje = IF(estado = 'completado', 100, VALUES(progreso_porcentaje)),
          estado = IF(VALUES(estado) = 'completado', 'completado', estado),
          completado_en = IF(VALUES(estado) = 'completado', COALESCE(completado_en, CURRENT_TIMESTAMP), completado_en),
          guardado_explicito = GREATEST(guardado_explicito, VALUES(guardado_explicito)),
          actualizado_en = CURRENT_TIMESTAMP"
    );
    $save->execute([
        'usuario_id' => $studentId,
        'reto_id' => $retoId,
        'workspace' => $workspaceJson,
        'assets_json' => $assetsJson,
        'estado' => $verifiedCompletion ? 'completado' : 'en_progreso',
        'progreso_porcentaje' => $verifiedCompletion ? 100 : $percentage,
        'verified' => $verifiedCompletion ? 1 : 0,
        'manual' => (($input['manual'] ?? false) === true || $verifiedCompletion) ? 1 : 0,
    ]);
    $time = $pdo->prepare(
        'SELECT estado, DATE_FORMAT(actualizado_en, "%Y-%m-%d %H:%i:%s") AS actualizado_en
         FROM progreso_proyectos
         WHERE usuario_id = :usuario_id AND reto_id = :reto_id'
    );
    $time->execute(['usuario_id' => $studentId, 'reto_id' => $retoId]);
    $saved = $time->fetch();
    json_response([
        'ok' => true,
        'message' => 'Progreso guardado.',
        'updated_at' => $saved['actualizado_en'],
        'completado' => $saved['estado'] === 'completado',
    ]);
} catch (PDOException $exception) {
    error_log('TramaCode guardar.php: ' . $exception->getMessage());
    json_response(['ok' => false, 'error' => 'No se pudo guardar el progreso. Verifica la conexión con la base de datos.'], 500);
}
