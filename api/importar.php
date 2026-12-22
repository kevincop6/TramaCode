<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['ok' => false, 'error' => 'Método no permitido.'], 405);
}

$csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? filter_input(INPUT_POST, 'csrf_token', FILTER_UNSAFE_RAW);
if (!is_string($csrf) || !hash_equals($_SESSION['tramacode_csrf'], $csrf)) {
    json_response(['ok' => false, 'error' => 'Token de seguridad inválido.'], 403);
}

$upload = $_FILES['archivo'] ?? null;
if (
    !is_array($upload) ||
    !isset($upload['error'], $upload['name'], $upload['tmp_name'], $upload['size']) ||
    !is_int($upload['error']) ||
    !is_string($upload['name']) ||
    !is_string($upload['tmp_name']) ||
    !is_int($upload['size'])
) {
    json_response(['ok' => false, 'error' => 'Selecciona un archivo JSON para importar.'], 400);
}
if ((int) $upload['error'] !== UPLOAD_ERR_OK) {
    $message = (int) $upload['error'] === UPLOAD_ERR_INI_SIZE || (int) $upload['error'] === UPLOAD_ERR_FORM_SIZE
        ? 'El archivo supera el tamaño máximo permitido.'
        : 'No se pudo recibir el archivo seleccionado.';
    json_response(['ok' => false, 'error' => $message], 400);
}
if (strtolower(pathinfo((string) $upload['name'], PATHINFO_EXTENSION)) !== 'json') {
    json_response(['ok' => false, 'error' => 'Solo se permiten archivos con extensión .json.'], 415);
}
if ((int) $upload['size'] < 1 || (int) $upload['size'] > 1200000 || !is_uploaded_file((string) $upload['tmp_name'])) {
    json_response(['ok' => false, 'error' => 'El archivo está vacío, supera el límite de 1.2 MB o no es una carga válida.'], 413);
}

$contents = file_get_contents((string) $upload['tmp_name']);
if ($contents === false) {
    json_response(['ok' => false, 'error' => 'No se pudo leer el archivo seleccionado.'], 400);
}
$backup = json_decode($contents);
if (json_last_error() !== JSON_ERROR_NONE || !($backup instanceof stdClass)) {
    json_response(['ok' => false, 'error' => 'El archivo no contiene JSON válido.'], 422);
}
if (
    ($backup->aplicacion ?? null) !== 'TramaCode' ||
    ($backup->version ?? null) !== 1 ||
    !is_string($backup->nombre_usuario ?? null) ||
    !is_string($backup->fecha_exportacion ?? null) ||
    !is_array($backup->retos ?? null) ||
    count($backup->retos) !== 5 ||
    !array_is_list($backup->retos)
) {
    json_response(['ok' => false, 'error' => 'El JSON no tiene la estructura de un respaldo TramaCode v1.'], 422);
}

$studentName = trim($backup->nombre_usuario);
if ($studentName === '' || !preg_match('/\A[^\x00-\x1F\x7F]{1,80}\z/u', $studentName)) {
    json_response(['ok' => false, 'error' => 'El nombre del estudiante del respaldo no es válido.'], 422);
}
try {
    new DateTimeImmutable($backup->fecha_exportacion);
} catch (Exception $exception) {
    json_response(['ok' => false, 'error' => 'La fecha de exportación del respaldo no es válida.'], 422);
}

$itemsById = [];
$percentageTotal = 0;
$allowedBlockTypes = [
    'tc_on_start', 'tc_end_game', 'tc_start_game', 'tc_when_key', 'tc_move',
    'tc_if_touch', 'tc_touching', 'tc_respawn', 'tc_projectile', 'tc_forever',
    'tc_repeat', 'tc_change_variable', 'tc_add_points', 'tc_show', 'tc_dialogue',
    'tc_create_menu', 'tc_menu_option', 'tc_menu_choice', 'controls_if',
    'logic_compare', 'logic_operation', 'logic_negate', 'logic_boolean',
    'math_number', 'math_arithmetic', 'math_random_int', 'variables_get',
    'variables_set', 'text',
];
$blockCount = 0;
$seenBlockIds = [];
$validateBlock = static function (mixed $block, int $depth = 0) use (
    &$validateBlock,
    &$blockCount,
    &$seenBlockIds,
    $allowedBlockTypes
): bool {
    if (
        !($block instanceof stdClass) ||
        !is_string($block->type ?? null) ||
        !in_array($block->type, $allowedBlockTypes, true) ||
        $depth > 80 ||
        ++$blockCount > 3000
    ) {
        return false;
    }
    if (isset($block->id)) {
        if (!is_string($block->id) || $block->id === '' || isset($seenBlockIds[$block->id])) {
            return false;
        }
        $seenBlockIds[$block->id] = true;
    }
    if (property_exists($block, 'fields') && !($block->fields instanceof stdClass)) {
        return false;
    }
    if (property_exists($block, 'inputs')) {
        if (!($block->inputs instanceof stdClass)) {
            return false;
        }
        foreach ($block->inputs as $input) {
            if (!($input instanceof stdClass)) {
                return false;
            }
            foreach (['block', 'shadow'] as $childKey) {
                if (isset($input->{$childKey}) && !$validateBlock($input->{$childKey}, $depth + 1)) {
                    return false;
                }
            }
        }
    }
    if (property_exists($block, 'next')) {
        if (
            !($block->next instanceof stdClass) ||
            !isset($block->next->block) ||
            !$validateBlock($block->next->block, $depth + 1)
        ) {
            return false;
        }
    }
    return true;
};
foreach ($backup->retos as $item) {
    if (!($item instanceof stdClass) || !is_int($item->reto_id ?? null)) {
        json_response(['ok' => false, 'error' => 'Cada reto debe incluir un identificador entero.'], 422);
    }
    $id = $item->reto_id;
    if (
        $id < 1 || $id > 5 || isset($itemsById[$id]) ||
        !is_string($item->titulo ?? null) ||
        !in_array($item->estado ?? null, ['por_empezar', 'en_progreso', 'completado'], true) ||
        !is_int($item->progreso_porcentaje ?? null) ||
        $item->progreso_porcentaje < 0 || $item->progreso_porcentaje > 100 ||
        !isset($item->workspace) || !($item->workspace instanceof stdClass)
    ) {
        json_response(['ok' => false, 'error' => 'Un reto contiene datos inválidos o duplicados.'], 422);
    }
    if ($item->estado === 'completado' && $item->progreso_porcentaje !== 100) {
        json_response(['ok' => false, 'error' => 'Un reto completado debe tener 100% de progreso.'], 422);
    }
    if ($item->estado === 'por_empezar' && $item->progreso_porcentaje !== 0) {
        json_response(['ok' => false, 'error' => 'Un reto por empezar debe tener 0% de progreso.'], 422);
    }

    $blocksValid = isset($item->workspace->blocks)
        && $item->workspace->blocks instanceof stdClass
        && is_array($item->workspace->blocks->blocks ?? null);
    $variablesValid = is_array($item->workspace->variables ?? null);
    $invalidBlocks = property_exists($item->workspace, 'blocks') && !$blocksValid;
    $invalidVariables = property_exists($item->workspace, 'variables') && !$variablesValid;
    if ($invalidBlocks || $invalidVariables) {
        json_response(['ok' => false, 'error' => 'El workspace de Blockly contiene una sección inválida.'], 422);
    }
    if (!$blocksValid && !$variablesValid) {
        json_response(['ok' => false, 'error' => 'El workspace de Blockly de un reto no es válido.'], 422);
    }
    if ($blocksValid) {
        $blockCount = 0;
        $seenBlockIds = [];
        if (
            !is_int($item->workspace->blocks->languageVersion ?? null) ||
            !is_array($item->workspace->blocks->blocks)
        ) {
            json_response(['ok' => false, 'error' => 'La estructura de bloques de un reto no es válida.'], 422);
        }
        foreach ($item->workspace->blocks->blocks as $block) {
            if (!$validateBlock($block)) {
                json_response(['ok' => false, 'error' => 'El workspace contiene un bloque desconocido o mal formado.'], 422);
            }
        }
    }
    if ($variablesValid) {
        $seenVariableIds = [];
        foreach ($item->workspace->variables as $variable) {
            if (
                !($variable instanceof stdClass) ||
                !is_string($variable->name ?? null) ||
                !is_string($variable->id ?? null) ||
                $variable->name === '' || $variable->id === '' ||
                isset($seenVariableIds[$variable->id])
            ) {
                json_response(['ok' => false, 'error' => 'El workspace contiene una variable mal formada.'], 422);
            }
            $seenVariableIds[$variable->id] = true;
        }
    }
    try {
        $workspaceJson = json_encode(
            $item->workspace,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
        );
    } catch (JsonException $exception) {
        json_response(['ok' => false, 'error' => 'No se pudo validar el workspace JSON de un reto.'], 422);
    }
    if (strlen($workspaceJson) > 200000) {
        json_response(['ok' => false, 'error' => 'El workspace de un reto supera el límite de 200 KB.'], 413);
    }
    if (
        $item->estado === 'por_empezar' &&
        $blocksValid &&
        count($item->workspace->blocks->blocks) > 0
    ) {
        json_response(['ok' => false, 'error' => 'Un reto por empezar no puede incluir bloques guardados.'], 422);
    }

    $itemsById[$id] = [
        'reto_id' => $id,
        'titulo' => $item->titulo,
        'estado' => $item->estado,
        'progreso_porcentaje' => $item->progreso_porcentaje,
        'workspace' => $workspaceJson,
    ];
    $percentageTotal += $item->progreso_porcentaje;
}

for ($id = 1; $id <= 5; $id++) {
    if (!isset($itemsById[$id])) {
        json_response(['ok' => false, 'error' => 'El respaldo debe incluir exactamente los retos 1 al 5.'], 422);
    }
    if ($itemsById[$id]['estado'] === 'completado') {
        for ($previousId = 1; $previousId < $id; $previousId++) {
            if ($itemsById[$previousId]['estado'] !== 'completado') {
                json_response(['ok' => false, 'error' => 'El estado importado no respeta el orden de desbloqueo de los retos.'], 422);
            }
        }
    }
}
if (
    !is_int($backup->progreso_general ?? null) ||
    $backup->progreso_general !== (int) round($percentageTotal / 5)
) {
    json_response(['ok' => false, 'error' => 'El porcentaje general del respaldo no coincide con sus retos.'], 422);
}

try {
    $pdo = db_connection();
    $challengeQuery = $pdo->query('SELECT id, titulo FROM retos WHERE id BETWEEN 1 AND 5');
    $knownChallenges = [];
    foreach ($challengeQuery->fetchAll() as $challenge) {
        $knownChallenges[(int) $challenge['id']] = (string) $challenge['titulo'];
    }
    if (count($knownChallenges) !== 5) {
        json_response(['ok' => false, 'error' => 'La base de datos no contiene los cinco retos requeridos.'], 503);
    }
    foreach ($itemsById as $id => $item) {
        if ($item['titulo'] !== $knownChallenges[$id]) {
            json_response(['ok' => false, 'error' => 'El título de un reto no coincide con esta versión de TramaCode.'], 422);
        }
    }

    $pdo->beginTransaction();
    $studentId = current_student_id($pdo);
    $updateName = $pdo->prepare('UPDATE usuarios SET nombre = :nombre WHERE id = :id');
    $updateName->execute(['nombre' => $studentName, 'id' => $studentId]);
    $save = $pdo->prepare(
        "INSERT INTO progreso_proyectos
          (usuario_id, reto_id, workspace, estado, progreso_porcentaje, completado_en, guardado_explicito)
         VALUES
          (:usuario_id, :reto_id, :workspace, :estado, :progreso_porcentaje,
           IF(:completado = 1, CURRENT_TIMESTAMP, NULL), 1)
         ON DUPLICATE KEY UPDATE
          workspace = VALUES(workspace),
          estado = VALUES(estado),
          progreso_porcentaje = VALUES(progreso_porcentaje),
          completado_en = IF(VALUES(estado) = 'completado', COALESCE(completado_en, CURRENT_TIMESTAMP), NULL),
          guardado_explicito = 1,
          actualizado_en = CURRENT_TIMESTAMP"
    );
    $remove = $pdo->prepare(
        'DELETE FROM progreso_proyectos WHERE usuario_id = :usuario_id AND reto_id = :reto_id'
    );
    foreach ($itemsById as $item) {
        if ($item['estado'] === 'por_empezar') {
            $remove->execute([
                'usuario_id' => $studentId,
                'reto_id' => $item['reto_id'],
            ]);
            continue;
        }
        $completed = $item['estado'] === 'completado';
        $save->execute([
            'usuario_id' => $studentId,
            'reto_id' => $item['reto_id'],
            'workspace' => $item['workspace'],
            'estado' => $item['estado'],
            'progreso_porcentaje' => $item['progreso_porcentaje'],
            'completado' => $completed ? 1 : 0,
        ]);
    }
    $pdo->commit();
    $_SESSION['tramacode_flash'] = [
        'type' => 'success',
        'message' => 'Avance de ' . $studentName . ' importado correctamente. Se actualizaron los cinco retos.',
    ];
    json_response(['ok' => true, 'message' => 'Avance importado correctamente.']);
} catch (PDOException $exception) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('TramaCode api/importar.php: ' . $exception->getMessage());
    json_response(['ok' => false, 'error' => 'No se pudo guardar el respaldo importado en la base de datos.'], 500);
}
