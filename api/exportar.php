<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    json_response(['ok' => false, 'error' => 'Método no permitido.'], 405);
}

try {
    $pdo = db_connection();
    $studentId = current_student_id($pdo);
    $studentQuery = $pdo->prepare('SELECT nombre FROM usuarios WHERE id = :id');
    $studentQuery->execute(['id' => $studentId]);
    $studentName = (string) ($studentQuery->fetchColumn() ?: 'Estudiante');

    $query = $pdo->prepare(
        'SELECT r.id, r.titulo, p.workspace, p.estado, p.progreso_porcentaje
         FROM retos r
         LEFT JOIN progreso_proyectos p
           ON p.reto_id = r.id AND p.usuario_id = :usuario_id
         WHERE r.id BETWEEN 1 AND 5
         ORDER BY r.orden'
    );
    $query->execute(['usuario_id' => $studentId]);
    $rows = $query->fetchAll();
    if (count($rows) !== 5) {
        json_response(['ok' => false, 'error' => 'La base de datos no contiene los cinco retos requeridos.'], 503);
    }

    $emptyWorkspace = (object) [
        'blocks' => (object) ['languageVersion' => 0, 'blocks' => []],
        'variables' => [],
    ];
    $challenges = [];
    foreach ($rows as $row) {
        $state = $row['estado'] ?? 'por_empezar';
        $percentage = $state === 'completado'
            ? 100
            : max(0, min(100, (int) ($row['progreso_porcentaje'] ?? 0)));
        $workspace = $emptyWorkspace;
        if (is_string($row['workspace'] ?? null)) {
            $decodedWorkspace = json_decode($row['workspace']);
            if (json_last_error() !== JSON_ERROR_NONE || !$decodedWorkspace instanceof stdClass) {
                throw new RuntimeException('Hay un workspace inválido en la base de datos.');
            }
            $workspace = $decodedWorkspace;
        }

        $challenges[] = [
            'reto_id' => (int) $row['id'],
            'titulo' => (string) $row['titulo'],
            'estado' => $state,
            'progreso_porcentaje' => $percentage,
            'workspace' => $workspace,
        ];
    }

    $freeQuery = $pdo->prepare(
        'SELECT workspace, assets_json, estado, progreso_porcentaje
         FROM progreso_proyectos WHERE usuario_id = :usuario_id AND reto_id = 0'
    );
    $freeQuery->execute(['usuario_id' => $studentId]);
    $freeRow = $freeQuery->fetch();
    $freeWorkspace = $emptyWorkspace;
    $freeAssets = [];
    $freeState = 'por_empezar';
    if ($freeRow) {
        $freeState = (string) $freeRow['estado'];
        $decodedWorkspace = json_decode((string) $freeRow['workspace']);
        if (json_last_error() !== JSON_ERROR_NONE || !$decodedWorkspace instanceof stdClass) {
            throw new RuntimeException('Hay un workspace inválido en el proyecto propio.');
        }
        $freeWorkspace = $decodedWorkspace;
        if (is_string($freeRow['assets_json'] ?? null)) {
            $decodedAssets = json_decode($freeRow['assets_json'], true);
            $freeAssets = validate_image_assets($decodedAssets);
            if ($freeAssets === null) {
                throw new RuntimeException('Hay imágenes inválidas en el proyecto propio.');
            }
        }
    }

    $exportedAt = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format(DATE_ATOM);
    $backup = [
        'aplicacion' => 'TramaCode',
        'version' => 1,
        'nombre_usuario' => $studentName,
        'fecha_exportacion' => $exportedAt,
        'progreso_general' => (int) round(
            array_sum(array_column($challenges, 'progreso_porcentaje')) / count($challenges)
        ),
        'retos' => $challenges,
        'modo_libre' => [
            'estado' => $freeState,
            'progreso_porcentaje' => 0,
            'workspace' => $freeWorkspace,
            'assets_base64' => (object) $freeAssets,
        ],
    ];

    $asciiName = function_exists('iconv')
        ? iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $studentName)
        : $studentName;
    $safeName = preg_replace('/[^A-Za-z0-9_-]+/', '_', is_string($asciiName) ? $asciiName : '');
    $safeName = trim((string) $safeName, '_-');
    if ($safeName === '') {
        $safeName = 'estudiante';
    }
    $filename = 'tramacode_avance_' . $safeName . '_' . gmdate('Ymd_His') . '.json';
    $json = json_encode(
        $backup,
        JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
    );

    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    echo $json;
} catch (PDOException $exception) {
    error_log('TramaCode api/exportar.php: ' . $exception->getMessage());
    json_response(['ok' => false, 'error' => 'No se pudo exportar el avance. Verifica la conexión con la base de datos.'], 500);
} catch (JsonException | RuntimeException $exception) {
    error_log('TramaCode api/exportar.php: ' . $exception->getMessage());
    json_response(['ok' => false, 'error' => 'No se pudo generar un respaldo JSON válido.'], 500);
}
