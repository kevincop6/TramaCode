# TramaCode — arquitectura

## Propósito

TramaCode enseña fundamentos de programación mediante cinco retos progresivos y
un Modo Libre sin objetivos obligatorios. El alumno conecta bloques de Blockly
y prueba el resultado en un minijuego Canvas controlado con teclado. En el Modo
Libre también personaliza siete ranuras de imagen con recursos propios.

## Stack y ejecución

- PHP 8.2 o superior, sesiones nativas y PDO con MySQL/MariaDB.
- HTML semántico, CSS Grid/Flexbox, JavaScript ES6+, Blockly y Canvas 2D.
- Blockly 10.4.3 se carga desde unpkg. El código generado se limita a helpers
  expuestos por el motor; sus bucles tienen un máximo de iteraciones.
- El Canvas actualiza el estado con `requestAnimationFrame`. Web Audio produce
  sonidos sintéticos sin archivos ni dependencias adicionales.
- La paleta completa de Blockly está disponible en los cinco retos y en el Modo
  Libre. Un proyecto nuevo empieza vacío; solo se restaura un workspace marcado
  como guardado explícitamente.
- SweetAlert2 presenta las validaciones y resultados de importación. Cada
  imagen personalizada tiene un máximo de 1 MiB (1048576 bytes).
- URL de desarrollo: `http://localhost/tramacode/`. En XAMPP, coloque el
  repositorio como `C:\xampp\htdocs\tramacode`.

## Árbol del proyecto

```text
/
├── ARQUITECTURA.md
├── README.md                  Guía de instalación y uso
├── install.php               Instalador web, carga del esquema y guardado de conexión
├── index.php                 Menú, retos y progreso
├── editor.php                Editor para ?reto=1..5 y ?reto=libre
├── config/db.php             Sesión, PDO, detección de instalación y validación Base64
├── config/installation.php   Conexión local generada por el instalador (no se versiona)
├── api/guardar.php           POST JSON: guarda workspace de Blockly
├── api/cargar.php            GET JSON: recupera workspace y estado
├── api/exportar.php          GET: descarga respaldo completo en JSON
├── api/importar.php          POST multipart: valida e importa un respaldo
├── assets/css/style.css      Estilos adaptables para escritorio
├── assets/js/game-engine.js  Canvas, teclado, audio y ciclo de juego
├── assets/js/blockly-init.js Bloques permitidos, generadores y persistencia
├── assets/retos/retoX/       Imágenes de cada reto; el motor usa fallback
├── examples/reto-interacciones.json
│                             Mundo y workspace demostrativos para Modo Libre
└── database/schema.sql       Base de datos, tablas y retos iniciales
```

## Base de datos `tramacode_db`

- `usuarios`: estudiante identificado por `session_key` único y un nombre
  opcional para etiquetar respaldos.
- `retos`: título, descripción, objetivos, dificultad, bloques permitidos e
  imágenes. Los campos estructurados se almacenan como JSON. Los IDs 1–5 son
  los retos guiados; el ID 0 es el registro técnico «Proyecto Propio» y no
  participa del orden de desbloqueo.
- `progreso_proyectos`: un workspace JSON por estudiante y reto, estado,
  porcentaje de objetivos alcanzados, puntuación, fecha de actualización,
  marca de reto completado y `guardado_explicito`, que separa Guardar/Completar
  de los autoguardados. `assets_json` contiene las Data URLs Base64 del proyecto
  ID 0; en los cinco retos guiados permanece nulo. Tiene índices únicos y
  claves foráneas hacia `usuarios` y `retos`.

Para una base ya creada, ejecute una vez:

```sql
ALTER TABLE progreso_proyectos ADD COLUMN assets_json LONGTEXT NULL;

INSERT INTO retos
  (id, titulo, descripcion, objetivos, dificultad, bloques_permitidos, imagenes, orden)
VALUES
  (0, 'Proyecto Propio',
   'Crea el minijuego que imagines con todos los bloques disponibles y tus propios recursos.',
   JSON_ARRAY(), 'Principiante', JSON_ARRAY(), JSON_OBJECT(), 0)
ON DUPLICATE KEY UPDATE
  titulo = VALUES(titulo),
  descripcion = VALUES(descripcion),
  objetivos = VALUES(objetivos),
  dificultad = VALUES(dificultad),
  bloques_permitidos = VALUES(bloques_permitidos),
  imagenes = VALUES(imagenes),
  orden = VALUES(orden);
```

`database/schema.sql` incluye esta migración idempotente y crea el registro
`retos.id = 0`. El instalador web ejecuta ese mismo archivo, conserva sus
migraciones y semillas, y reemplaza la cabecera fija `tramacode_db` por el
nombre elegido después de validarlo. La conexión se guarda en
`config/installation.php`; `config/db.php` la utiliza en todas las rutas. Si
esa configuración no existe, también admite las variables
`TRAMACODE_DB_HOST`, `TRAMACODE_DB_PORT`, `TRAMACODE_DB_NAME`,
`TRAMACODE_DB_USER` y `TRAMACODE_DB_PASS`.

La primera visita al menú o a una ruta de la aplicación comprueba la
configuración, columnas y retos iniciales; si falta el esquema actualizado,
redirige a `install.php` para aplicar las migraciones idempotentes.
El instalador solicita servidor, puerto, usuario, contraseña y base de datos,
crea la base solo si no existe y ejecuta `database/schema.sql` mediante PDO.
Al terminar guarda la conexión localmente. Una configuración guardada o una
base con el esquema completo bloquea el formulario para evitar ejecuciones
accidentales. Si la base configurada se elimina o queda incompleta, la visita
al menú vuelve a redirigir a `install.php`, que precarga la conexión guardada y
permite reparar el esquema. El usuario de MySQL necesita permisos para crear
bases de datos y tablas, y PHP necesita permiso de escritura en `config`.

## Flujo de datos

1. `index.php` consulta los retos y el progreso de la sesión PHP.
2. `editor.php?reto=X` lee la configuración del reto desde MySQL y la entrega
   al frontend como JSON seguro. `editor.php?reto=libre` usa el registro ID 0,
   no comprueba el reto anterior y no presenta objetivos bloqueantes.
   Si ese registro aún falta en una base existente, se inserta de forma
   idempotente al abrir el modo.
3. Blockly muestra todas las categorías y bloques en todos los retos. Un
   workspace vacío no se rellena con ejemplos. El generador produce JavaScript,
   visible en el panel de código; sus helpers controlados interpretan las
   acciones del juego. El panel «Tu minijuego» se puede ocultar con el botón
   «Ocultar juego» para ampliar el área de bloques; «Ver juego» lo restaura.
   La preferencia se conserva en `localStorage`, y al probar con el botón o
   Espacio la vista previa se abre automáticamente. Cada cambio de visibilidad
   llama a `Blockly.svgResize(workspace)` para ajustar el espacio de trabajo.
4. El motor de Canvas registra movimiento, eventos, colisiones, puntuación,
   vidas, bucles, proyectiles y mensajes. Cuando un criterio observable sucede,
   actualiza el check del objetivo correspondiente. Las comprobaciones evalúan
   acciones ejecutadas, no la presencia de bloques en el workspace. En el
   proyecto propio no se evalúan objetivos y la toolbox sigue completa.
5. El autoguardado conserva los borradores, pero `cargar.php` solo los devuelve
   si el alumno usó Guardar o completó el reto. Reiniciar borra los bloques, el
   estado del juego y guarda intencionalmente un workspace vacío.
6. Completar envía el estado de cada objetivo y el workspace a `guardar.php`.
   El endpoint solo acepta `completado=true` cuando llega una marca verdadera
   por cada objetivo. El enlace siguiente y el acceso directo a la ruta se
   comprueban también en el servidor: el reto previo debe constar como
   completado en MySQL.
7. El menú guarda el nombre del estudiante y permite descargar los cinco retos
   más `modo_libre` mediante `exportar.php`. `importar.php` valida y actualiza
   ambos conjuntos dentro de una transacción; después, el menú recarga los
   estados importados.
8. En Modo Libre, «Mis Recursos (Imágenes)» se administra desde una ventana
   modal con selector de rol, placeholder ilustrado en la vista previa y
   galería. Al elegir un archivo válido, el placeholder se reemplaza por su
   miniatura; al asignar, convierte PNG, JPEG, WEBP, SVG o GIF a Data URLs.
   JavaScript valida extensión, MIME y tamaño; PHP verifica el contenido real
   con `finfo_buffer()` antes de guardar cada imagen de hasta 1 MiB en
   `assets_json`. SweetAlert2 informa formatos no permitidos y archivos
   grandes. Canvas carga las Data URLs con `new Image()` y conserva sus
   fallbacks geométricos cuando falta una imagen.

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

### Interacciones de entidades

Las categorías **Economía y recursos**, **Acciones con teclas**, **Bucles y
comportamiento enemigo** y **Vidas, munición y HUD** complementan los bloques
comunes. Están disponibles en todos los retos y en el Modo Libre:

- **Economía:** crear spawners periódicos de monedas en posiciones aleatorias o
  fijas, fijar/cambiar `monedas` y ejecutar ramas según si alcanza el costo.
  Los bloques de disparo y pared comprueban y descuentan su costo antes de
  crear la entidad.
- **Teclas y mundo:** acciones ligadas a `KeyboardEvent.code` (incluido clic
  izquierdo) con enfriamiento para evitar activaciones repetidas; crear
  proyectiles dirigidos o paredes con vida y paredes temporales. Los
  proyectiles conservan su `origen` (`jugador` o `enemigo`) y las paredes
  guardan `creado_por`, vida y expiración cuando aplica.
- **Movimiento y contactos:** apuntar hacia una entidad, avanzar, patrullar
  entre límites X, rebotar con paredes o bordes, reaccionar al tocar una entidad
  concreta, consultar el sensor de contacto y eliminar el objeto propio o el
  tocado. Los contactos distinguen proyectiles del jugador y del enemigo.
- **Estado e interfaz:** `vidas`, `municion`, `municion_max`, `monedas` y
  `recargando` viven en cada instancia de actor; los bloques permiten ajustar
  las estadísticas, mostrarlas en el HUD o sobre el actor, y mostrar estados
  temporales como «Recargando...» o «Sin monedas».
- **Comportamiento enemigo:** rutinas periódicas para atacar, cubrirse, avanzar,
  retroceder o patrullar; recargar munición tras esperar; y levantar una pared
  al detectar un proyectil del jugador cercano. También puede ejecutar bloques
  conectados al comportamiento para componer acciones.
- **Resultado de partida:** ganar, ir al siguiente reto, perder o reiniciar el
  nivel desde los bloques.

El motor aplica límites de ejecución y de entidades: hasta 100 iteraciones en
bucles síncronos, 500 acciones por ejecución, 20 spawners, 30 monedas activas,
50 paredes y 100 proyectiles. Al alcanzar un límite no crea más instancias.
Los bloques nuevos y sus generadores están implementados en
`assets/js/blockly-init.js`; sus helpers controlados y el ciclo de vida están
en `assets/js/game-engine.js`. `api/importar.php` valida la lista de tipos de
bloque aceptados al restaurar un workspace.

En `editor.php?reto=libre`, el botón **Cargar ejemplo** solicita confirmación
mediante SweetAlert2 y carga `examples/reto-interacciones.json`: configura
jugador, monedas, paredes, enemigo y meta, y restaura el workspace de muestra.
No se carga automáticamente, por lo que un proyecto nuevo conserva su espacio
de trabajo vacío.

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
`completado`. Para `reto_id: 0`, `objetivos` es vacío y se envía
`assets_base64` como diccionario opcional; ese proyecto nunca exige checks. La
finalización de los retos 1–5 exige un booleano verdadero por cada objetivo.
`manual=true` se usa para la acción Guardar del alumno y el completado; los
borradores autoguardados llevan `manual=false`.

`GET api/cargar.php?reto_id=1` responde:

```json
{"ok":true,"reto_id":1,"workspace":null,"estado":"en_progreso","completado":false,"guardado":false,"progreso_porcentaje":0}
```

Cuando el alumno guarda el proyecto manualmente, `workspace` contiene la
serialización de Blockly y `guardado` es `true`. Un reto ya completado conserva
ese estado aunque después se reinicie el workspace.

`GET api/cargar.php?reto_id=0` carga el Modo Libre y agrega `assets_base64`
(objeto vacío cuando no hay recursos). El editor acepta la ruta legible
`editor.php?reto=libre`.

`GET api/exportar.php` descarga `tramacode_avance_<nombre>_<fecha>.json` con
`Content-Type: application/json`, nombre y fecha de exportación, progreso
general y estado, porcentaje y workspace de cada reto. Un reto sin registro se
exporta como `por_empezar` y 0%. También incluye `modo_libre` con su estado,
workspace y objeto `assets_base64`; una ranura sin imagen se exporta vacía.
Así, un solo archivo restaura entre computadoras los cinco retos, el proyecto
propio y sus imágenes.

`POST api/importar.php` recibe `multipart/form-data` con el campo `archivo`
(extensión `.json`) y el token CSRF. Admite respaldos TramaCode v1 con los cinco
retos y `modo_libre`, workspaces Blockly estructuralmente válidos, porcentajes
enteros y estados consistentes (`por_empezar`, `en_progreso` o `completado`;
Modo Libre no se marca completado). El respaldo puede ocupar hasta 12 MB y
cada workspace hasta 200 KB. Cada Data URL debe ser una imagen permitida de
hasta 1 MiB decodificado; el MIME declarado debe coincidir con el contenido
real. El menú informa errores del JSON o de las imágenes con SweetAlert2. La
importación reemplaza los cinco retos y el proyecto propio dentro de una
transacción. Las filas `por_empezar` se eliminan al restaurar. Se admiten
respaldos v1 anteriores sin `modo_libre`, que restauran un proyecto propio
vacío.

Para archivos cercanos al límite, configure PHP con `upload_max_filesize=12M`
y `post_max_size=16M`.

Los errores usan un código HTTP apropiado y `{"ok":false,"error":"..."}`.
La entrada JSON de guardado admite hasta 12 MB para transportar las imágenes;
el backend valida el ID, estructura, MIME, límite individual de imagen, reto
existente y token CSRF antes de escribir. La imagen se almacena como Data URL
Base64 en `progreso_proyectos.assets_json`.

## Ampliar sin romper compatibilidad

1. Añada fila de reto en `database/schema.sql` con objetivos e imágenes. La
   propiedad `bloques_permitidos` se conserva por compatibilidad y referencia,
   pero ya no filtra la toolbox.
2. Añada checks observables para sus objetivos en `goalValues()` de
   `game-engine.js`, conservando el orden de `retos.objetivos`.
3. Añada bloques/generadores en `blockly-init.js` y sus helpers controlados en
   `game-engine.js`. No exponga código JavaScript arbitrario.
4. Preserve contratos JSON, el CSRF, la marca de guardado explícito y la
   compuerta del reto previo para los IDs 1–5. Mantenga el fallback de Canvas;
   el ID 0 no participa en los checks ni en el progreso general guiado.
5. Para proyectos existentes, `database/schema.sql` incluye migraciones
   idempotentes para `guardado_explicito`, el nombre del estudiante y el
   porcentaje. Los retos ya completados se migran a 100%; los antiguos borradores
   deben guardarse explícitamente para ser restaurables.

## Puesta en marcha

1. Copie la carpeta del proyecto como `C:\xampp\htdocs\tramacode`.
2. Inicie Apache y MySQL en XAMPP.
3. Abra `http://localhost/tramacode/install.php` y complete los datos de MySQL.
   También puede ir directamente al menú: si falta la instalación, se redirige
   automáticamente al instalador.
4. El instalador crea la base de datos, importa el esquema y guarda la conexión.
   Al finalizar, pulse **Ir a TramaCode**. Una instalación existente bloquea
   el acceso al formulario de instalación.
5. Elija **Primer Paso**, conecte bloques
   de tecla y movimiento y pulse **Probar** (o Espacio).
6. Consulte `README.md` para la guía de uso y respaldo.
