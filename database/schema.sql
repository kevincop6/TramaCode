CREATE DATABASE IF NOT EXISTS tramacode_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE tramacode_db;

CREATE TABLE IF NOT EXISTS usuarios (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_key CHAR(64) NOT NULL,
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
  puntuacion INT UNSIGNED NOT NULL DEFAULT 0,
  completado_en TIMESTAMP NULL DEFAULT NULL,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_progreso_usuario_reto (usuario_id, reto_id),
  CONSTRAINT fk_progreso_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT fk_progreso_reto FOREIGN KEY (reto_id) REFERENCES retos (id) ON DELETE CASCADE
) ENGINE=InnoDB;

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
