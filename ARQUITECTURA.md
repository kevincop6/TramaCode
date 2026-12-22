# TramaCode — arquitectura

## Propósito

TramaCode enseña fundamentos de programación en una computadora mediante retos
progresivos. El alumno conecta bloques de Blockly y prueba el resultado en un
minijuego Canvas controlado con teclado. La primera entrega hace jugable el
Reto 1; los otros cuatro retos incluyen sus objetivos, recursos, bloques
permitidos y datos de progreso para completar la experiencia por etapas.

## Stack y ejecución

- PHP 8.2 o superior, sesiones nativas y PDO con MySQL/MariaDB.
- HTML semántico, CSS Grid/Flexbox, JavaScript ES6+, Blockly y Canvas 2D.
- Blockly 10.4.3 se carga desde unpkg. El código generado se limita a helpers
  expuestos por el motor; sus bucles tienen un máximo de iteraciones.
- El Canvas actualiza el estado con `requestAnimationFrame`. Web Audio produce
  sonidos sintéticos sin archivos ni dependencias adicionales.
- URL de desarrollo: `http://localhost/tramacode/`. En XAMPP, coloque el
  repositorio como `C:\xampp\htdocs\tramacode`.

## Árbol del proyecto

```text
/
├── ARQUITECTURA.md
├── index.php                 Menú, retos y progreso
├── editor.php                Editor de tres paneles para ?reto=1..5
├── config/db.php             Sesión, PDO y configuración MySQL
├── api/guardar.php           POST JSON: guarda workspace de Blockly
├── api/cargar.php            GET JSON: recupera workspace y estado
├── assets/css/style.css      Estilos adaptables para escritorio
├── assets/js/game-engine.js  Canvas, teclado, audio y ciclo de juego
├── assets/js/blockly-init.js Bloques permitidos, generadores y persistencia
├── assets/retos/retoX/       Imágenes de cada reto; el motor usa fallback
└── database/schema.sql       Base de datos, tablas y cinco retos iniciales
```

## Base de datos `tramacode_db`

- `usuarios`: estudiante anónimo identificado por `session_key` único.
- `retos`: título, descripción, objetivos, dificultad, bloques permitidos e
  imágenes. Los campos estructurados se almacenan como JSON.
- `progreso_proyectos`: un workspace JSON por estudiante y reto, estado,
  puntuación, fecha de actualización y marca de reto completado. Tiene índices
  únicos y claves foráneas hacia `usuarios` y `retos`.

Importe `database/schema.sql` en phpMyAdmin. La conexión predeterminada usa
`localhost`, base `tramacode_db`, usuario `root` y contraseña vacía; puede
ajustarse mediante `TRAMACODE_DB_HOST`, `TRAMACODE_DB_NAME`,
`TRAMACODE_DB_USER` y `TRAMACODE_DB_PASS`.

## Flujo de datos

1. `index.php` consulta los retos y el progreso de la sesión PHP.
2. `editor.php?reto=X` lee la configuración del reto desde MySQL y la entrega
   al frontend como JSON seguro.
3. Blockly restringe la paleta a `bloques_permitidos`. Su generador produce
   JavaScript, mostrado en el panel de código; los helpers controlados del
   motor interpretan las acciones del juego.
4. El motor mueve el jugador en el Canvas a partir de las teclas registradas.
   Si falta una imagen, dibuja el fondo o sprite geométrico de respaldo.
5. Guardar envía `workspace` serializado y `reto_id` como JSON a
   `api/guardar.php`, junto con el token CSRF de la sesión. Cargar solicita
   `api/cargar.php?reto_id=X`. Ambos endpoints responden JSON y no recargan la
   página.

### Contratos JSON

`POST api/guardar.php`:

```json
{"reto_id":1,"workspace":{"blocks":{}}}
```

Respuesta correcta:

```json
{"ok":true,"message":"Progreso guardado.","updated_at":"2026-01-01 12:00:00"}
```

`GET api/cargar.php?reto_id=1` responde:

```json
{"ok":true,"reto_id":1,"workspace":{"blocks":{}},"estado":"en_progreso","completado":false}
```

Los errores usan un código HTTP apropiado y `{"ok":false,"error":"..."}`.
El límite de entrada es 256 KiB; el backend valida el ID, la estructura JSON,
el reto existente y el token CSRF antes de escribir.

## Ampliar sin romper compatibilidad

1. Añada una fila de reto en `database/schema.sql` con `id` nuevo, objetivos,
   lista de bloques existentes y rutas relativas a `assets/retos/retoX/`.
2. Cree los bloques y generadores en `blockly-init.js`; agregue sus tipos a
   `bloques_permitidos` en el seed. No exponga `eval` ni APIs arbitrarias.
3. Añada comportamientos al motor mediante helpers de alcance limitado y
   eventos de juego. Mantenga el Canvas en `game-engine.js` y la UI en
   `editor.php`/`style.css`.
4. Preserve la clave única `(usuario_id, reto_id)`, el contrato JSON, la
   validación de servidor y los fallbacks visuales.
5. Coloque sprites en el directorio correspondiente. El juego debe seguir
   funcionando cuando falte un recurso gráfico.

## Puesta en marcha

1. Copie la carpeta del proyecto como `C:\xampp\htdocs\tramacode`.
2. Inicie Apache y MySQL en XAMPP.
3. En phpMyAdmin, importe `database/schema.sql`.
4. Abra `http://localhost/tramacode/`, elija **Primer Paso**, conecte bloques
   de tecla y movimiento y pulse **Probar** (o Espacio).
