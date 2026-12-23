CREATE DATABASE IF NOT EXISTS tramacode_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE tramacode_db;

CREATE TABLE IF NOT EXISTS usuarios (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_key CHAR(64) NOT NULL,
  nombre VARCHAR(100) NOT NULL DEFAULT 'Estudiante',
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_session_key (session_key)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS retos (
  id TINYINT UNSIGNED NOT NULL,
  titulo VARCHAR(120) NOT NULL,
  descripcion TEXT NOT NULL,
  objetivos JSON NOT NULL,
  dificultad ENUM('Principiante','Fácil','Intermedio','Avanzado','Experto') NOT NULL,
  bloques_permitidos JSON NOT NULL,
  imagenes JSON NOT NULL,
  orden TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_retos_orden (orden)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS progreso_proyectos (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NOT NULL,
  reto_id TINYINT UNSIGNED NOT NULL,
  workspace JSON NOT NULL,
  estado ENUM('en_progreso','completado') NOT NULL DEFAULT 'en_progreso',
  progreso_porcentaje TINYINT UNSIGNED NOT NULL DEFAULT 0,
  puntuacion INT UNSIGNED NOT NULL DEFAULT 0,
  completado_en TIMESTAMP NULL DEFAULT NULL,
  guardado_explicito TINYINT(1) NOT NULL DEFAULT 0,
  assets_json LONGTEXT NULL,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_progreso_usuario_reto (usuario_id, reto_id),
  CONSTRAINT fk_progreso_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT fk_progreso_reto FOREIGN KEY (reto_id) REFERENCES retos (id) ON DELETE CASCADE
) ENGINE=InnoDB;

SET @has_guardado_explicito = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'progreso_proyectos'
    AND column_name = 'guardado_explicito'
);
SET @add_guardado_explicito = IF(
  @has_guardado_explicito = 0,
  'ALTER TABLE progreso_proyectos ADD COLUMN guardado_explicito TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE add_guardado_explicito_stmt FROM @add_guardado_explicito;
EXECUTE add_guardado_explicito_stmt;
DEALLOCATE PREPARE add_guardado_explicito_stmt;

SET @has_nombre_usuario = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'usuarios'
    AND column_name = 'nombre'
);
SET @add_nombre_usuario = IF(
  @has_nombre_usuario = 0,
  'ALTER TABLE usuarios ADD COLUMN nombre VARCHAR(100) NOT NULL DEFAULT ''Estudiante''',
  'SELECT 1'
);
PREPARE add_nombre_usuario_stmt FROM @add_nombre_usuario;
EXECUTE add_nombre_usuario_stmt;
DEALLOCATE PREPARE add_nombre_usuario_stmt;

SET @has_progreso_porcentaje = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'progreso_proyectos'
    AND column_name = 'progreso_porcentaje'
);
SET @add_progreso_porcentaje = IF(
  @has_progreso_porcentaje = 0,
  'ALTER TABLE progreso_proyectos ADD COLUMN progreso_porcentaje TINYINT UNSIGNED NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE add_progreso_porcentaje_stmt FROM @add_progreso_porcentaje;
EXECUTE add_progreso_porcentaje_stmt;
DEALLOCATE PREPARE add_progreso_porcentaje_stmt;

SET @has_assets_json = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'progreso_proyectos'
    AND column_name = 'assets_json'
);
SET @add_assets_json = IF(
  @has_assets_json = 0,
  'ALTER TABLE progreso_proyectos ADD COLUMN assets_json LONGTEXT NULL',
  'SELECT 1'
);
PREPARE add_assets_json_stmt FROM @add_assets_json;
EXECUTE add_assets_json_stmt;
DEALLOCATE PREPARE add_assets_json_stmt;

UPDATE progreso_proyectos
SET progreso_porcentaje = 100
WHERE estado = 'completado' AND progreso_porcentaje < 100;

INSERT INTO retos
  (id, titulo, descripcion, objetivos, dificultad, bloques_permitidos, imagenes, orden)
VALUES
  (1, 'Primer Paso',
   'Programa a tu personaje para moverse por el escenario con el teclado.',
   JSON_ARRAY('Conectar un evento al presionar una tecla','Mover al personaje en cuatro direcciones','Probar el programa con las flechas o WASD'),
   'Principiante',
   JSON_ARRAY('tc_when_key','tc_move'),
   JSON_OBJECT('logo','assets/retos/reto1/logo.png','fondo','assets/retos/reto1/fondo.png','jugador','assets/retos/reto1/Robot_character_walking_pose_094238dc.png'),
   1),
  (2, 'Atrapa las Monedas',
   'Detecta monedas, haz que reaparezcan y cuenta los puntos obtenidos.',
   JSON_ARRAY('Mover al personaje','Detectar una colisión con la moneda','Sumar un punto al recogerla'),
   'Fácil',
   JSON_ARRAY('tc_when_key','tc_move','tc_repeat','tc_if','tc_add_points'),
   JSON_OBJECT('logo','assets/retos/reto2/logo.png','fondo','assets/retos/reto2/fondo.png','jugador','assets/retos/reto2/jugador.png','moneda','assets/retos/reto2/moneda.png'),
   2),
  (3, 'Escapa del Laberinto',
   'Usa decisiones para evitar paredes y encontrar la meta.',
   JSON_ARRAY('Comprobar si el paso está libre','Evitar las paredes','Mostrar un mensaje al llegar a la meta'),
   'Intermedio',
   JSON_ARRAY('tc_when_key','tc_move','tc_if'),
   JSON_OBJECT('logo','assets/retos/reto3/logo.png','fondo','assets/retos/reto3/fondo.png','jugador','assets/retos/reto3/jugador.png','pared','assets/retos/reto3/pared.png','meta','assets/retos/reto3/meta.png'),
   3),
  (4, 'Esquiva el Peligro',
   'Esquiva obstáculos que aparecen y se mueven continuamente.',
   JSON_ARRAY('Repetir acciones con un bucle','Usar posiciones aleatorias','Perder una vida al chocar'),
   'Avanzado',
   JSON_ARRAY('tc_when_key','tc_move','tc_repeat','tc_if'),
   JSON_OBJECT('logo','assets/retos/reto4/logo.png','fondo','assets/retos/reto4/fondo.png','jugador','assets/retos/reto4/jugador.png','enemigo','assets/retos/reto4/enemigo.png'),
   4),
  (5, 'Mini Juego Completo',
   'Combina movimiento, enemigos, puntos, vidas y proyectiles.',
   JSON_ARRAY('Integrar controles y colisiones','Crear y lanzar proyectiles','Gestionar Game Over y reinicio'),
   'Experto',
   JSON_ARRAY('tc_when_key','tc_move','tc_repeat','tc_if','tc_add_points'),
   JSON_OBJECT('logo','assets/retos/reto5/logo.png','fondo','assets/retos/reto5/fondo.png','jugador','assets/retos/reto5/jugador.png','enemigo','assets/retos/reto5/enemigo.png','proyectil','assets/retos/reto5/proyectil.png'),
   5)
ON DUPLICATE KEY UPDATE
  titulo = VALUES(titulo),
  descripcion = VALUES(descripcion),
  objetivos = VALUES(objetivos),
  dificultad = VALUES(dificultad),
  bloques_permitidos = VALUES(bloques_permitidos),
  imagenes = VALUES(imagenes),
  orden = VALUES(orden);

INSERT INTO retos
  (id, titulo, descripcion, objetivos, dificultad, bloques_permitidos, imagenes, orden)
VALUES
  (0, 'Proyecto Propio',
   'Crea el minijuego que imagines con todos los bloques disponibles y tus propios recursos.',
   JSON_ARRAY(),
   'Principiante',
   JSON_ARRAY(),
   JSON_OBJECT(),
   0)
ON DUPLICATE KEY UPDATE
  titulo = VALUES(titulo),
  descripcion = VALUES(descripcion),
  objetivos = VALUES(objetivos),
  dificultad = VALUES(dificultad),
  bloques_permitidos = VALUES(bloques_permitidos),
  imagenes = VALUES(imagenes),
  orden = VALUES(orden);
