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
- La paleta es completa e idéntica en los cinco retos. Un proyecto nuevo empieza
  vacío; solo se restaura un workspace marcado como guardado explícitamente.
- URL de desarrollo: `http://localhost/tramacode/`. En XAMPP, coloque el
  repositorio como `C:\xampp\htdocs\tramacode`.

## Árbol del proyecto

```text
/
├── ARQUITECTURA.md
├── README.md                  Guía de instalación y uso
├── index.php                 Menú, retos y progreso
├── editor.php                Editor de tres paneles para ?reto=1..5
├── config/db.php             Sesión, PDO y configuración MySQL
├── api/guardar.php           POST JSON: guarda workspace de Blockly
├── api/cargar.php            GET JSON: recupera workspace y estado
├── api/exportar.php          GET: descarga respaldo completo en JSON
├── api/importar.php          POST multipart: valida e importa un respaldo
├── assets/css/style.css      Estilos adaptables para escritorio
├── assets/js/game-engine.js  Canvas, teclado, audio y ciclo de juego
├── assets/js/blockly-init.js Bloques permitidos, generadores y persistencia
├── assets/retos/retoX/       Imágenes de cada reto; el motor usa fallback
└── database/schema.sql       Base de datos, tablas y cinco retos iniciales
```

## Base de datos `tramacode_db`

- `usuarios`: estudiante identificado por `session_key` único y un nombre
  opcional para etiquetar respaldos.
- `retos`: título, descripción, objetivos, dificultad, bloques permitidos e
  imágenes. Los campos estructurados se almacenan como JSON.
- `progreso_proyectos`: un workspace JSON por estudiante y reto, estado,
  porcentaje de objetivos alcanzados, puntuación, fecha de actualización,
  marca de reto completado y `guardado_explicito`, que separa Guardar/Completar
  de los autoguardados. Tiene índices únicos y claves foráneas hacia `usuarios`
  y `retos`.

Importe `database/schema.sql` en phpMyAdmin. La conexión predeterminada usa
`localhost`, base `tramacode_db`, usuario `root` y contraseña vacía; puede
ajustarse mediante `TRAMACODE_DB_HOST`, `TRAMACODE_DB_NAME`,
`TRAMACODE_DB_USER` y `TRAMACODE_DB_PASS`.

## Flujo de datos

1. `index.php` consulta los retos y el progreso de la sesión PHP.
2. `editor.php?reto=X` lee la configuración del reto desde MySQL y la entrega
   al frontend como JSON seguro.
3. Blockly muestra todas las categorías y bloques en todos los retos. Un
   workspace vacío no se rellena con ejemplos. El generador produce JavaScript,
   visible en el panel de código; sus helpers controlados interpretan las
   acciones del juego.
4. El motor de Canvas registra movimiento, eventos, colisiones, puntuación,
   vidas, bucles, proyectiles y mensajes. Cuando un criterio observable sucede,
   actualiza el check del objetivo correspondiente. Las comprobaciones evalúan
   acciones ejecutadas, no la presencia de bloques en el workspace.
5. El autoguardado conserva los borradores, pero `cargar.php` solo los devuelve
   si el alumno usó Guardar o completó el reto. Reiniciar borra los bloques, el
   estado del juego y guarda intencionalmente un workspace vacío.
6. Completar envía el estado de cada objetivo y el workspace a `guardar.php`.
   El endpoint solo acepta `completado=true` cuando llega una marca verdadera
   por cada objetivo. El enlace siguiente y el acceso directo a la ruta se
   comprueban también en el servidor: el reto previo debe constar como
   completado en MySQL.
7. El menú guarda el nombre del estudiante y permite descargar todos los retos
   mediante `exportar.php`. `importar.php` valida y actualiza los cinco retos
   dentro de una transacción; después, el menú recarga los estados importados.

## Bloques de Blockly y motor

- **Inicio / Fin:** `al iniciar el juego` registra acciones de inicio;
  `iniciar juego` puede usarse desde un menú; `terminar juego: Victoria / Game
  Over` detiene el ciclo del juego.
- **Eventos:** `al presionar` registra flechas, WASD y Espacio. Las acciones se
  disparan una vez al presionar; el motor libera los movimientos al soltar.
- **Movimiento y acciones:** movimiento cardinal; condición `si toca` y valor
  booleano de colisión para moneda, pared, enemigo o meta; reaparecer objetos
  en posiciones aleatorias; disparar proyectiles.
- **Condicionales, variables y matemáticas:** los bloques estándar de Blockly
  incluyen `si / si no`, comparaciones, operadores lógicos, números, variables
  `puntos`/`vidas`, suma, resta, multiplicación, división protegida (divisor
  cero produce 0) y entero aleatorio. Los ciclos síncronos se limitan a 100
  repeticiones y a 500 acciones por ejecución.
- **Bucles:** `por siempre` registra una función de actualización que corre una
  vez por fotograma; no genera un `while` bloqueante. `repetir X veces` parte de
  10 iteraciones y limita el valor a 100 por ejecución.
- **Mensajes y diálogos:** `mostrar en pantalla` imprime texto o valores en el
  HUD. `diálogo de [personaje/objeto]` dibuja un globo cómico temporizado cuya
  posición se calcula desde las coordenadas actuales del actor en cada cuadro.
  El globo se limita a los bordes del Canvas y se recoloca cuando el actor está
  cerca de arriba.
- **Menús:** `crear menú` y `agregar opción` dibujan un overlay y botones en el
  Canvas. `al elegir opción ... hacer` conecta cada etiqueta con sus acciones;
  clic sobre una opción ejecuta su manejador.
- **Duplicar bloques:** el menú contextual de Blockly ofrece `Duplicar bloque`
  en español. El botón **Duplicar seleccionado** serializa el bloque elegido
  junto con sus bloques internos, reasigna sus identificadores y lo coloca 30
  píxeles abajo y a la derecha; si no hay selección, muestra un aviso breve.

### Verificación de objetivos

`game-engine.js` asocia el índice de los objetivos sembrados con eventos
observables de cada reto:

1. Se dispara un evento de teclado, el jugador se mueve realmente en las cuatro
   direcciones y se inicia al menos una partida.
2. El jugador se mueve, el programa evalúa una colisión real con la moneda y
   aumenta `puntos` mientras la toca.
3. El programa comprueba una colisión real con la pared, un movimiento es
   bloqueado por esa pared y al tocar la meta muestra un mensaje.
4. Se ejecuta un bloque de repetición, se reaparece un objeto aleatoriamente y
   se reducen las vidas al tocar al enemigo.
5. El jugador se mueve y colisiona, se dispara un proyectil y se produce Game
   Over seguido de Reiniciar.

Las señales se emiten en tiempo real al editor. Solo al tener todas las marcas
activas se hace el guardado de finalización y se muestra el enlace al reto
siguiente. El backend valida que el payload declare todos los checks como
verdaderos; los criterios de juego se observan en el motor del navegador.

### Contratos JSON

`POST api/guardar.php`:

```json
{"reto_id":1,"workspace":{"blocks":{}}}
```

Respuesta correcta:

```json
{"ok":true,"message":"Progreso guardado.","updated_at":"2026-01-01 12:00:00","completado":false}
```

El cuerpo acepta también `objetivos` (arreglo de booleanos), `manual` y
`completado`. La finalización exige un booleano verdadero por cada objetivo.
`manual=true` se usa para la acción Guardar del alumno y el completado; los
borradores autoguardados llevan `manual=false`.

`GET api/cargar.php?reto_id=1` responde:

```json
{"ok":true,"reto_id":1,"workspace":null,"estado":"en_progreso","completado":false,"guardado":false,"progreso_porcentaje":0}
```

Cuando el alumno guarda el proyecto manualmente, `workspace` contiene la
serialización de Blockly y `guardado` es `true`. Un reto ya completado conserva
ese estado aunque después se reinicie el workspace.

`GET api/exportar.php` descarga `tramacode_avance_<nombre>_<fecha>.json` con
`Content-Type: application/json`, nombre y fecha de exportación, progreso
general y estado, porcentaje y workspace de cada reto. Un reto sin registro se
exporta como `por_empezar` y 0%.

`POST api/importar.php` recibe `multipart/form-data` con el campo `archivo`
(extensión `.json`) y el token CSRF. Solo admite respaldos TramaCode v1 con los
cinco retos, workspaces Blockly estructuralmente válidos, porcentajes enteros y
estados de finalización consistentes (`por_empezar`, `en_progreso` o
`completado`). El tamaño máximo del archivo es 1.2 MB y cada workspace puede
ocupar hasta 200 KB. La importación reemplaza el nombre, estado, porcentaje y
workspace de la sesión actual dentro de una transacción. Los retos
`por_empezar` eliminan su fila de progreso al restaurar la copia. En éxito
devuelve JSON y el menú muestra un mensaje después de recargar.

Los errores usan un código HTTP apropiado y `{"ok":false,"error":"..."}`.
El límite de entrada es 256 KiB; el backend valida el ID, la estructura JSON,
el reto existente y el token CSRF antes de escribir.

## Ampliar sin romper compatibilidad

1. Añada fila de reto en `database/schema.sql` con objetivos e imágenes. La
   propiedad `bloques_permitidos` se conserva por compatibilidad y referencia,
   pero ya no filtra la toolbox.
2. Añada checks observables para sus objetivos en `goalValues()` de
   `game-engine.js`, conservando el orden de `retos.objetivos`.
3. Añada bloques/generadores en `blockly-init.js` y sus helpers controlados en
   `game-engine.js`. No exponga código JavaScript arbitrario.
4. Preserve contratos JSON, el CSRF, la marca de guardado explícito, la
   compuerta del reto previo y la versión de respaldo. Mantenga el fallback de
   Canvas si falta un PNG.
5. Para proyectos existentes, `database/schema.sql` incluye migraciones
   idempotentes para `guardado_explicito`, el nombre del estudiante y el
   porcentaje. Los retos ya completados se migran a 100%; los antiguos borradores
   deben guardarse explícitamente para ser restaurables.

## Puesta en marcha

1. Copie la carpeta del proyecto como `C:\xampp\htdocs\tramacode`.
2. Inicie Apache y MySQL en XAMPP.
3. En phpMyAdmin, importe `database/schema.sql`.
4. Abra `http://localhost/tramacode/`, elija **Primer Paso**, conecte bloques
   de tecla y movimiento y pulse **Probar** (o Espacio).
5. Consulte `README.md` para la guía de instalación, uso y respaldo.
