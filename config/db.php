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

    $host = getenv('TRAMACODE_DB_HOST') ?: '127.0.0.1';
    $database = getenv('TRAMACODE_DB_NAME') ?: 'tramacode_db';
    $username = getenv('TRAMACODE_DB_USER') ?: 'root';
    $password = getenv('TRAMACODE_DB_PASS') ?: '';
    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $host, $database);

    $pdo = new PDO($dsn, $username, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    return $pdo;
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

function escape_html(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function render_database_setup_error(): never
{
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
    echo '<title>Configura TramaCode</title><body style="font:16px system-ui,sans-serif;max-width:680px;margin:12vh auto;padding:24px;color:#252944;background:#f7f8fc">';
    echo '<h1>Falta configurar la base de datos</h1><p>TramaCode no puede conectarse a <strong>tramacode_db</strong>. Inicia MySQL en XAMPP y ejecuta el script <code>database/schema.sql</code> desde phpMyAdmin.</p>';
    echo '<p>La conexión usa por defecto <code>root</code> sin contraseña. Si tus credenciales son diferentes, configura las variables <code>TRAMACODE_DB_HOST</code>, <code>TRAMACODE_DB_NAME</code>, <code>TRAMACODE_DB_USER</code> y <code>TRAMACODE_DB_PASS</code>.</p>';
    echo '</body></html>';
    exit;
}
