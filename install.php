<?php
declare(strict_types=1);

define('TRAMACODE_INSTALLER_REQUEST', true);
require_once __DIR__ . '/config/db.php';

function installer_split_sql(string $sql): array
{
    $statements = [];
    $statement = '';
    $quote = null;
    $lineComment = false;
    $blockComment = false;
    $length = strlen($sql);

    for ($index = 0; $index < $length; $index++) {
        $character = $sql[$index];
        $next = $sql[$index + 1] ?? '';

        if ($lineComment) {
            if ($character === "\n") {
                $statement .= "\n";
                $lineComment = false;
            }
            continue;
        }
        if ($blockComment) {
            if ($character === '*' && $next === '/') {
                $statement .= ' ';
                $blockComment = false;
                $index++;
            }
            continue;
        }
        if ($quote !== null) {
            $statement .= $character;
            if ($character === '\\' && $quote !== '`' && $index + 1 < $length) {
                $statement .= $sql[++$index];
            } elseif ($character === $quote) {
                if ($next === $quote) {
                    $statement .= $sql[++$index];
                } else {
                    $quote = null;
                }
            }
            continue;
        }
        if (
            $character === '-' &&
            $next === '-' &&
            (($sql[$index + 2] ?? '') === '' || ctype_space($sql[$index + 2]))
        ) {
            $lineComment = true;
            $index++;
            continue;
        }
        if ($character === '#') {
            $lineComment = true;
            continue;
        }
        if ($character === '/' && $next === '*') {
            $statement .= ' ';
            $blockComment = true;
            $index++;
            continue;
        }
        if ($character === "'" || $character === '"' || $character === '`') {
            $quote = $character;
            $statement .= $character;
            continue;
        }
        if ($character === ';') {
            if (trim($statement) !== '') {
                $statements[] = trim($statement);
            }
            $statement = '';
            continue;
        }
        $statement .= $character;
    }

    if ($quote !== null || $blockComment) {
        throw new RuntimeException('El archivo schema.sql contiene una instrucción incompleta.');
    }
    if (trim($statement) !== '') {
        $statements[] = trim($statement);
    }

    return $statements;
}

function installer_execute_sql(PDO $pdo, string $sql): void
{
    $statement = $pdo->query($sql);
    if (!$statement instanceof PDOStatement) {
        throw new RuntimeException('MySQL no devolvió un resultado al ejecutar el esquema.');
    }

    try {
        do {
            if ($statement->columnCount() > 0) {
                while ($statement->fetch(PDO::FETCH_NUM) !== false) {
                }
            }
        } while ($statement->nextRowset());
    } finally {
        $statement->closeCursor();
    }
}

function installer_save_connection(array $settings): void
{
    $directory = __DIR__ . '/config';
    if (!is_dir($directory) || !is_writable($directory)) {
        throw new RuntimeException('No se puede guardar la configuración. Habilita escritura para la carpeta config y vuelve a intentarlo.');
    }

    $path = tramacode_installation_config_path();
    $temporaryPath = $directory . '/.installation-' . bin2hex(random_bytes(8)) . '.php';
    $contents = "<?php\ndeclare(strict_types=1);\nreturn " . var_export($settings, true) . ";\n";
    if (file_put_contents($temporaryPath, $contents, LOCK_EX) !== strlen($contents)) {
        if (is_file($temporaryPath)) {
            unlink($temporaryPath);
        }
        throw new RuntimeException('No se pudo escribir la configuración de conexión.');
    }
    chmod($temporaryPath, 0600);

    $backupPath = null;
    if (is_file($path)) {
        $backupPath = $directory . '/.installation-backup-' . bin2hex(random_bytes(8)) . '.php';
        if (!rename($path, $backupPath)) {
            unlink($temporaryPath);
            throw new RuntimeException('No se pudo actualizar la configuración anterior.');
        }
    }
    if (!rename($temporaryPath, $path)) {
        unlink($temporaryPath);
        if ($backupPath !== null && !rename($backupPath, $path)) {
            throw new RuntimeException('No se pudo activar la configuración nueva ni restaurar la anterior.');
        }
        throw new RuntimeException('No se pudo activar la configuración de conexión.');
    }
    if ($backupPath !== null && is_file($backupPath) && !unlink($backupPath)) {
        error_log('TramaCode installer: no se pudo quitar el respaldo temporal de configuración.');
    }
}

function installer_pdo_error(PDOException $exception, string $stage): string
{
    $nativeCode = $exception->errorInfo[1] ?? null;
    $sqlState = (string) $exception->getCode();
    $message = strtolower($exception->getMessage());

    if ($nativeCode === 1045 || $nativeCode === 1698 || str_starts_with($sqlState, '28')) {
        return 'MySQL rechazó el usuario o la contraseña. Verifica tus credenciales y vuelve a intentarlo.';
    }
    if (str_contains($message, 'could not find driver')) {
        return 'A PHP le falta el controlador PDO MySQL. Habilita la extensión pdo_mysql y reinicia Apache.';
    }
    if ($stage === 'conectar al servidor MySQL') {
        return 'No se pudo conectar con MySQL. Comprueba que el servicio esté encendido y que el servidor y puerto sean correctos.';
    }
    if ($stage === 'crear la base de datos') {
        return 'Las credenciales funcionan, pero no permiten crear la base de datos. Créala o solicita el permiso CREATE.';
    }

    return 'MySQL no pudo completar database/schema.sql. Verifica que el usuario tenga permisos para crear y modificar tablas.';
}

$savedSettings = tramacode_database_settings();
$form = [
    'host' => $savedSettings['host'],
    'port' => (string) $savedSettings['port'],
    'username' => $savedSettings['username'],
    'database' => $savedSettings['database'],
];
$alert = null;
$alreadyInstalled = tramacode_is_installed();
$recoveringInstallation = is_file(tramacode_installation_config_path()) && !$alreadyInstalled;
$savedPasswordExists = $recoveringInstallation && $savedSettings['password'] !== '';
$csrfToken = $_SESSION['tramacode_csrf'];
$requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($requestMethod === 'POST' && !$alreadyInstalled) {
    foreach (array_keys($form) as $field) {
        $value = $_POST[$field] ?? null;
        if (is_string($value)) {
            $form[$field] = trim($value);
        }
    }
    $password = $_POST['password'] ?? '';
    $password = is_string($password) ? $password : '';
    $csrf = $_POST['csrf_token'] ?? '';

    if (!is_string($csrf) || !hash_equals($csrfToken, $csrf)) {
        http_response_code(403);
        $alert = [
            'icon' => 'warning',
            'title' => 'No se pudo validar el formulario',
            'text' => 'Recarga esta página e inténtalo de nuevo.',
        ];
    } elseif (
        !preg_match('/\A[a-zA-Z0-9._:-]{1,253}\z/', $form['host']) ||
        $form['username'] === '' || strlen($form['username']) > 128 ||
        preg_match('/[\x00-\x1F\x7F]/', $form['username']) ||
        !preg_match('/\A[a-zA-Z0-9_]{1,64}\z/', $form['database'])
    ) {
        $alert = [
            'icon' => 'warning',
            'title' => 'Revisa los datos',
            'text' => 'El servidor, usuario o nombre de base de datos tiene un formato no válido.',
        ];
    } else {
        $port = $form['port'] === '' ? 3306 : filter_var($form['port'], FILTER_VALIDATE_INT);
        if ($port === false || $port < 1 || $port > 65535) {
            $alert = [
                'icon' => 'warning',
                'title' => 'Puerto no válido',
                'text' => 'Escribe un puerto entre 1 y 65535, o deja 3306.',
            ];
        } else {
            $settings = [
                'host' => $form['host'],
                'port' => $port,
                'database' => $form['database'],
                'username' => $form['username'],
                'password' => $password,
            ];
            $stage = 'conectar al servidor MySQL';

            try {
                if (!is_writable(__DIR__ . '/config')) {
                    throw new RuntimeException('No se puede guardar la configuración. Habilita escritura para la carpeta config y vuelve a intentarlo.');
                }

                $serverDsn = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $settings['host'], $settings['port']);
                $server = new PDO($serverDsn, $settings['username'], $settings['password'], [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => false,
                ]);

                $stage = 'crear la base de datos';
                $databaseExists = $server->prepare(
                    'SELECT 1 FROM information_schema.schemata WHERE schema_name = :database LIMIT 1'
                );
                $databaseExists->execute(['database' => $settings['database']]);
                $databaseFound = $databaseExists->fetchColumn() !== false;
                $databaseExists->closeCursor();
                if (!$databaseFound) {
                    $server->exec(
                        'CREATE DATABASE IF NOT EXISTS `' . $settings['database'] . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
                    );
                }

                $databaseDsn = sprintf(
                    'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
                    $settings['host'],
                    $settings['port'],
                    $settings['database']
                );
                $database = new PDO($databaseDsn, $settings['username'], $settings['password'], [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => false,
                ]);

                if (tramacode_database_is_ready($database)) {
                    installer_save_connection($settings);
                    $alreadyInstalled = true;
                    $alert = [
                        'icon' => 'success',
                        'title' => 'TramaCode ya estaba instalado',
                        'text' => 'Encontramos sus tablas y guardamos esta conexión. No volvimos a ejecutar el esquema.',
                    ];
                } else {
                    $stage = 'leer database/schema.sql';
                    $schemaPath = __DIR__ . '/database/schema.sql';
                    $schema = is_readable($schemaPath) ? file_get_contents($schemaPath) : false;
                    if (!is_string($schema)) {
                        throw new RuntimeException('No se pudo leer database/schema.sql.');
                    }

                    $headerPattern = '/\ACREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS\s+`?tramacode_db`?\s+CHARACTER\s+SET\s+utf8mb4\s+COLLATE\s+utf8mb4_unicode_ci\s*;\s*USE\s+`?tramacode_db`?\s*;\s*/i';
                    $schema = preg_replace($headerPattern, '', $schema, 1, $headerMatches);
                    if (!is_string($schema) || $headerMatches !== 1) {
                        throw new RuntimeException('La cabecera de database/schema.sql no coincide con el formato esperado.');
                    }

                    $stage = 'importar database/schema.sql';
                    foreach (installer_split_sql($schema) as $statement) {
                        installer_execute_sql($database, $statement);
                    }
                    if (!tramacode_database_is_ready($database)) {
                        throw new RuntimeException('El esquema terminó, pero faltan tablas, columnas o retos iniciales de TramaCode.');
                    }

                    installer_save_connection($settings);
                    $alreadyInstalled = true;
                    $alert = [
                        'icon' => 'success',
                        'title' => '¡Instalación completada!',
                        'text' => 'La base de datos y los retos ya están listos. Pulsa el botón para comenzar.',
                    ];
                }
                session_regenerate_id(true);
            } catch (PDOException $exception) {
                error_log('TramaCode installer [' . $stage . ']: ' . $exception->getMessage());
                $alert = [
                    'icon' => 'error',
                    'title' => 'No se pudo conectar o instalar',
                    'text' => installer_pdo_error($exception, $stage),
                ];
            } catch (RuntimeException $exception) {
                error_log('TramaCode installer: ' . $exception->getMessage());
                $alert = [
                    'icon' => 'error',
                    'title' => 'No se pudo completar la instalación',
                    'text' => $exception->getMessage(),
                ];
            }
        }
    }
} elseif ($requestMethod === 'POST') {
    $alert = [
        'icon' => 'warning',
        'title' => 'TramaCode ya está instalado',
        'text' => 'Por seguridad, el formulario de instalación está deshabilitado.',
    ];
}
?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f7f8fc">
  <title>Instalar TramaCode</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/sweetalert2@11"></script>
  <style>
    :root { color-scheme: light; --ink: #1d2340; --muted: #737991; --line: #e8eaf2; --purple: #6658e8; font-family: 'DM Sans', system-ui, sans-serif; }
    * { box-sizing: border-box; }
    body { min-height: 100vh; display: grid; place-items: center; margin: 0; padding: 28px 16px; background: radial-gradient(ellipse at 15% 5%, #e9e5ff 0, transparent 38%), #f7f8fc; color: var(--ink); }
    .install-card { width: min(520px, 100%); padding: clamp(24px, 6vw, 42px); border: 1px solid var(--line); border-radius: 22px; background: #fff; box-shadow: 0 24px 70px #28234d14; }
    .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 30px; color: #242744; font: 700 21px 'Space Grotesk', sans-serif; }
    .brand-mark { display: grid; width: 38px; height: 38px; place-items: center; border-radius: 12px; background: linear-gradient(135deg, #8573f5, #5749d9); color: #fff; }
    .brand-accent { color: var(--purple); }
    .eyebrow { margin: 0 0 7px; color: #8578ef; font-size: 10px; font-weight: 700; letter-spacing: 1.4px; }
    h1 { margin: 0 0 9px; font: 700 clamp(25px, 5vw, 32px)/1.15 'Space Grotesk', sans-serif; letter-spacing: -.8px; }
    .intro { margin: 0 0 26px; color: var(--muted); font-size: 13px; line-height: 1.6; }
    .fields { display: grid; grid-template-columns: 1fr 132px; gap: 14px; }
    .field { min-width: 0; }
    .field-wide { grid-column: 1 / -1; }
    label { display: block; margin-bottom: 6px; color: #515872; font-size: 11px; font-weight: 700; }
    input { width: 100%; height: 42px; padding: 0 12px; border: 1px solid #e1e4ee; border-radius: 9px; outline: none; background: #fff; color: var(--ink); font: inherit; font-size: 13px; transition: border-color .15s, box-shadow .15s; }
    input:focus { border-color: #9287f1; box-shadow: 0 0 0 3px #8c7ff126; }
    .help { margin: 6px 0 0; color: #9297a8; font-size: 10px; }
    .submit, .home-link { display: flex; width: 100%; min-height: 46px; justify-content: center; align-items: center; gap: 8px; margin-top: 23px; border: 0; border-radius: 10px; background: var(--purple); color: #fff; cursor: pointer; font: 700 13px 'DM Sans', sans-serif; text-decoration: none; box-shadow: 0 8px 18px #6658e833; transition: transform .15s, background .15s; }
    .submit:hover, .home-link:hover { transform: translateY(-1px); background: #5143d0; }
    .submit:disabled { cursor: wait; opacity: .7; }
    .notice { margin: 20px 0 0; padding: 14px 15px; border: 1px solid #e7e2ff; border-radius: 11px; background: #f7f5ff; color: #6156af; font-size: 12px; line-height: 1.55; }
    .notice strong { display: block; margin-bottom: 3px; color: #443990; }
    .notice-error { border-color: #f4d2cc; background: #fff7f5; color: #925047; }
    .notice-success { border-color: #c9ead8; background: #f2fbf6; color: #28774e; }
    .notice-warning { border-color: #f1dfb8; background: #fffaf0; color: #80621f; }
    .footnote { margin: 18px 0 0; color: #9a9eae; font-size: 10px; line-height: 1.5; text-align: center; }
    @media (max-width: 460px) { .fields { grid-template-columns: 1fr; } .field-wide { grid-column: auto; } }
  </style>
</head>
<body>
  <main class="install-card">
    <div class="brand"><span class="brand-mark">T</span><span>Trama<span class="brand-accent">Code</span></span></div>
    <p class="eyebrow">CONFIGURACIÓN INICIAL</p>
    <h1><?= $alreadyInstalled ? 'TramaCode ya está listo' : ($recoveringInstallation ? 'Repara TramaCode' : 'Instala TramaCode') ?></h1>
    <p class="intro"><?= $alreadyInstalled
      ? 'Encontramos una instalación existente. El instalador quedó bloqueado para evitar cambios accidentales.'
      : ($recoveringInstallation
        ? 'No encontramos la base de datos configurada. Confirma los datos guardados y vuelve a crear el esquema.'
        : 'Conecta tu base de datos y deja que TramaCode prepare las tablas y los retos automáticamente.') ?></p>

    <?php if ($alreadyInstalled): ?>
      <div class="notice notice-success"><strong>Instalación protegida</strong>La aplicación ya está instalada. No necesitas volver a ejecutar este proceso.</div>
      <a class="home-link" href="index.php">Ir a TramaCode <span aria-hidden="true">→</span></a>
    <?php else: ?>
      <?php if ($recoveringInstallation): ?>
        <div class="notice notice-warning"><strong>La base de datos no está disponible</strong>Se conservaron los datos de conexión. El esquema se puede volver a crear sin borrar otros archivos del proyecto.</div>
      <?php endif; ?>
      <?php if (is_array($alert)): ?>
        <div class="notice notice-error"><strong><?= escape_html($alert['title']) ?></strong><?= escape_html($alert['text']) ?></div>
      <?php endif; ?>
      <form id="install-form" method="post" action="install.php">
        <input type="hidden" name="csrf_token" value="<?= escape_html($csrfToken) ?>">
        <div class="fields">
          <div class="field">
            <label for="host">Servidor MySQL</label>
            <input id="host" name="host" type="text" value="<?= escape_html($form['host']) ?>" autocomplete="off" required>
          </div>
          <div class="field">
            <label for="port">Puerto</label>
            <input id="port" name="port" type="number" min="1" max="65535" value="<?= escape_html($form['port']) ?>" inputmode="numeric">
          </div>
          <div class="field field-wide">
            <label for="username">Usuario de MySQL</label>
            <input id="username" name="username" type="text" value="<?= escape_html($form['username']) ?>" autocomplete="username" maxlength="128" required>
          </div>
          <div class="field field-wide">
            <label for="password">Contraseña de MySQL</label>
            <input id="password" name="password" type="password" autocomplete="new-password">
            <p class="help"><?= $savedPasswordExists
              ? 'Por seguridad, vuelve a escribir la contraseña configurada anteriormente.'
              : 'En XAMPP normalmente puedes dejarla vacía.' ?></p>
          </div>
          <div class="field field-wide">
            <label for="database">Nombre de la base de datos</label>
            <input id="database" name="database" type="text" value="<?= escape_html($form['database']) ?>" maxlength="64" pattern="[A-Za-z0-9_]+" autocomplete="off" required>
            <p class="help">Solo letras, números y guion bajo.</p>
          </div>
        </div>
        <button class="submit" type="submit">Conectar e instalar <span aria-hidden="true">→</span></button>
      </form>
      <p class="footnote">Se instalará el esquema oficial de TramaCode. La contraseña se guarda en la configuración local del servidor y no se muestra en esta página.</p>
    <?php endif; ?>
  </main>
  <?php if (is_array($alert)): ?>
    <script>
      const installerAlert = <?= json_encode($alert, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE) ?>;
      if (window.Swal) window.Swal.fire(installerAlert);
    </script>
  <?php endif; ?>
  <?php if (!$alreadyInstalled): ?>
    <script>
      document.getElementById('install-form')?.addEventListener('submit', (event) => {
        const button = event.currentTarget.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = 'Instalando…';
      });
    </script>
  <?php endif; ?>
</body>
</html>
