<?php
declare(strict_types=1);

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_start();
}

if (!isset($_SESSION['tramacode_session_key'])) {
    $_SESSION['tramacode_session_key'] = bin2hex(random_bytes(32));
}
if (!isset($_SESSION['tramacode_csrf'])) {
    $_SESSION['tramacode_csrf'] = bin2hex(random_bytes(32));
}

function db_connection(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $settings = tramacode_database_settings();
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $settings['host'],
        $settings['port'],
        $settings['database']
    );

    $pdo = new PDO($dsn, $settings['username'], $settings['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    return $pdo;
}

function tramacode_installation_config_path(): string
{
    return __DIR__ . '/installation.php';
}

function tramacode_database_settings(): array
{
    $path = tramacode_installation_config_path();
    if (is_file($path) && is_readable($path)) {
        $settings = require $path;
        if (is_array($settings)) {
            return [
                'host' => (string) ($settings['host'] ?? 'localhost'),
                'port' => (int) ($settings['port'] ?? 3306),
                'database' => (string) ($settings['database'] ?? 'tramacode_db'),
                'username' => (string) ($settings['username'] ?? 'root'),
                'password' => (string) ($settings['password'] ?? ''),
            ];
        }
    }

    $port = filter_var(getenv('TRAMACODE_DB_PORT') ?: '3306', FILTER_VALIDATE_INT);
    return [
        'host' => getenv('TRAMACODE_DB_HOST') ?: 'localhost',
        'port' => $port !== false && $port >= 1 && $port <= 65535 ? $port : 3306,
        'database' => getenv('TRAMACODE_DB_NAME') ?: 'tramacode_db',
        'username' => getenv('TRAMACODE_DB_USER') ?: 'root',
        'password' => getenv('TRAMACODE_DB_PASS') ?: '',
    ];
}

function tramacode_database_has_tables(PDO $pdo): bool
{
    $statement = $pdo->query(
        "SELECT COUNT(*) FROM information_schema.tables
         WHERE table_schema = DATABASE()
           AND table_name IN ('usuarios', 'retos', 'progreso_proyectos')"
    );
    $count = (int) $statement->fetchColumn();
    $statement->closeCursor();

    return $count === 3;
}

function tramacode_database_is_ready(PDO $pdo): bool
{
    if (!tramacode_database_has_tables($pdo)) {
        return false;
    }

    $columns = $pdo->query(
        "SELECT COUNT(*) FROM information_schema.columns
         WHERE table_schema = DATABASE()
           AND (
             (table_name = 'usuarios' AND column_name = 'nombre') OR
             (table_name = 'progreso_proyectos' AND column_name IN
               ('assets_json', 'guardado_explicito', 'progreso_porcentaje'))
           )"
    );
    $columnCount = (int) $columns->fetchColumn();
    $columns->closeCursor();
    if ($columnCount !== 4) {
        return false;
    }

    $challenges = $pdo->query('SELECT COUNT(DISTINCT id) FROM retos WHERE id BETWEEN 0 AND 5');
    $challengeCount = (int) $challenges->fetchColumn();
    $challenges->closeCursor();
    return $challengeCount === 6;
}

function tramacode_is_installed(): bool
{
    static $result = null;
    if ($result !== null) {
        return $result;
    }

    try {
        return $result = tramacode_database_is_ready(db_connection());
    } catch (PDOException) {
        return $result = false;
    }
}

function tramacode_require_installed(): void
{
    if (defined('TRAMACODE_INSTALLER_REQUEST') || tramacode_is_installed() || PHP_SAPI === 'cli') {
        return;
    }

    $scriptDirectory = str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php')));
    if (in_array(basename($scriptDirectory), ['api', 'config'], true)) {
        $scriptDirectory = dirname($scriptDirectory);
    }
    $basePath = $scriptDirectory === '/' || $scriptDirectory === '.' ? '' : rtrim($scriptDirectory, '/');
    header('Location: ' . $basePath . '/install.php', true, 302);
    exit;
}

function json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function current_student_id(PDO $pdo): int
{
    $statement = $pdo->prepare(
        'INSERT INTO usuarios (session_key) VALUES (:session_key)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)'
    );
    $statement->execute(['session_key' => $_SESSION['tramacode_session_key']]);
    return (int) $pdo->lastInsertId();
}

function ensure_free_project_challenge(PDO $pdo): void
{
    $statement = $pdo->prepare(
        "INSERT INTO retos
          (id, titulo, descripcion, objetivos, dificultad, bloques_permitidos, imagenes, orden)
         VALUES
          (0, 'Proyecto Propio',
           'Crea el minijuego que imagines con todos los bloques disponibles y tus propios recursos.',
           JSON_ARRAY(), 'Principiante', JSON_ARRAY(), JSON_OBJECT(), 0)
         ON DUPLICATE KEY UPDATE id = 0"
    );
    $statement->execute();
}

function escape_html(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function validate_image_assets(mixed $assets): ?array
{
    $allowed = [
        'fondo' => true,
        'jugador' => true,
        'moneda' => true,
        'pared' => true,
        'enemigo' => true,
        'meta' => true,
        'proyectil' => true,
    ];
    if ($assets instanceof stdClass) {
        $assets = get_object_vars($assets);
    }
    if (!is_array($assets) || count($assets) > count($allowed)) {
        return null;
    }

    $validated = [];
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    if ($finfo === false) {
        return null;
    }

    foreach ($assets as $name => $dataUrl) {
        if (!is_string($name) || !isset($allowed[$name]) || !is_string($dataUrl)) {
            finfo_close($finfo);
            return null;
        }
        if (!preg_match(
            '/\Adata:(image\/(?:png|jpeg|webp|svg\+xml|gif));base64,([A-Za-z0-9+\/]*={0,2})\z/',
            $dataUrl,
            $matches
        )) {
            finfo_close($finfo);
            return null;
        }
        $binary = base64_decode($matches[2], true);
        if ($binary === false || strlen($binary) < 1 || strlen($binary) > 1048576) {
            finfo_close($finfo);
            return null;
        }
        $actualMime = finfo_buffer($finfo, $binary);
        if (!is_string($actualMime) || $actualMime !== $matches[1]) {
            finfo_close($finfo);
            return null;
        }
        $validated[$name] = $dataUrl;
    }

    finfo_close($finfo);
    return $validated;
}

function render_database_setup_error(): never
{
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
    echo '<title>Conexión no disponible</title><body style="font:16px system-ui,sans-serif;max-width:680px;margin:12vh auto;padding:24px;color:#252944;background:#f7f8fc">';
    echo '<h1>No se pudo conectar con la base de datos</h1><p>Inicia MySQL y revisa la conexión guardada por el instalador en <code>config/installation.php</code>.</p>';
    echo '</body></html>';
    exit;
}

if (
    !defined('TRAMACODE_INSTALLER_REQUEST') &&
    basename((string) ($_SERVER['SCRIPT_NAME'] ?? '')) !== 'index.php'
) {
    tramacode_require_installed();
}
