# TramaCode

TramaCode es una aplicación web educativa, tipo Scratch, para aprender lógica de programación creando minijuegos con bloques visuales. Está pensada para estudiantes principiantes y docentes de Informática Educativa, tanto en el aula como en casa. La experiencia de juego está diseñada para computadora y se maneja con teclado y mouse.

## Qué puedes hacer

### Cinco retos guiados

Los retos avanzan de forma progresiva. Cada uno muestra sus objetivos y actualiza sus indicadores en tiempo real (`○` pendiente y `✓` cumplido). Para desbloquear el reto siguiente hay que completar todos los objetivos del reto actual.

1. **Primeros pasos:** eventos de teclado y movimiento.
2. **Atrapa las monedas:** colisiones y puntos.
3. **Escapa del laberinto:** obstáculos y meta.
4. **Esquiva el peligro:** bucles, enemigos y vidas.
5. **Mini juego completo:** integra las mecánicas anteriores y permite usar proyectiles.

### Modo Libre: Tu Propio Juego

El Modo Libre (`editor.php?reto=libre`) no tiene objetivos obligatorios ni bloqueos por porcentaje. El espacio de trabajo empieza vacío cuando aún no hay un proyecto guardado; después, el avance se guarda y se recupera con el resto del trabajo del estudiante.

El botón **Subir / Gestionar Recursos** abre una ventana modal para asignar imágenes a estos tipos de recurso: **Escenario, Jugador, Moneda, Pared, Enemigo, Meta** y **Proyectil**. La ventana muestra una vista previa, los recursos asignados y la opción de quitar una imagen para volver al recurso predeterminado.

Las imágenes se guardan como Data URL Base64 en el proyecto. Se aceptan PNG, JPEG, WEBP, SVG y GIF, con un máximo de **1 MB (1.048.576 bytes) por imagen**. El navegador y el servidor validan el tamaño y el formato; los avisos se muestran con **SweetAlert2**, no con diálogos nativos del navegador.

### Editor de bloques

- Usa **Blockly** con la paleta completa en todos los retos y en el Modo Libre: Inicio / Fin, Eventos, Movimiento y acciones, Economía y recursos, Condicionales y lógica, Variables, Matemáticas, Bucles y comportamiento enemigo, Acciones con teclas, Vidas, munición y HUD, Mensajes y diálogos, y Menús interactivos.
- Incluye generación temporizada de monedas, economía con costos, disparos y paredes activados por teclas, colisiones filtradas por origen, entidades con vidas y munición, patrullaje y rebote, rutinas de enemigo, recarga, HUD, victoria, derrota y reinicio.
- El motor admite spawners y cantidades acotadas de monedas, proyectiles y paredes para evitar que una partida cree objetos sin límite. El ejemplo interactivo **Cargar ejemplo** en Modo Libre instala un nivel demostrativo con jugador, enemigo, meta, monedas, paredes, proyectiles y sus bloques de lógica.
- También incluye condiciones, variables, operaciones matemáticas (`+`, `−`, `×`, `÷`), bucles, mensajes, diálogos dinámicos sobre personajes y menús con opciones.
- Los proyectos nuevos comienzan con el área de trabajo vacía; si existe un avance guardado, se restaura.
- El botón **Duplicar seleccionado** copia bloques y su contenido; también está disponible desde el menú contextual de Blockly.
- **Ver código JavaScript** muestra el código generado a partir de los bloques.

### Vista previa y controles

El botón **Ocultar juego / Ver juego** pliega o muestra la vista previa para dar más espacio al área de bloques. La preferencia se conserva en el navegador; al presionar **Probar** o la barra espaciadora se vuelve a mostrar la vista previa automáticamente. Para jugar se usan las flechas o **W A S D**.

### Guardar, exportar e importar el avance

El trabajo y el progreso se guardan en MySQL. Desde la página principal se puede exportar un archivo `.json` que contiene el nombre del estudiante, la fecha de exportación, el progreso, los workspaces de los cinco retos y el workspace del Modo Libre con sus imágenes Base64 (`modo_libre.assets_base64`).

El archivo permite continuar en otra computadora o entregar el trabajo al docente. Al importarlo desde la página principal se restaura el progreso incluido en el archivo. El importador comprueba que el JSON sea válido y que las imágenes sean Data URLs permitidas que no superen 1 MB decodificado por imagen. El archivo de importación admite hasta 12 MB.

## Tecnologías

- PHP 8.2 o posterior y PDO
- MySQL o MariaDB
- HTML5 Canvas
- JavaScript Vanilla (ES6+)
- Blockly
- Web Audio API
- SweetAlert2

## Instalación rápida

No hace falta abrir phpMyAdmin ni importar las tablas a mano para la instalación normal.

### XAMPP en Windows

1. Copia la carpeta del proyecto dentro de `htdocs` (por ejemplo, `C:\xampp\htdocs\TramaCode`).
2. Inicia Apache y MySQL desde el panel de XAMPP.
3. Abre `http://localhost/TramaCode/` en el navegador. Si aún no está instalado, la aplicación te llevará a `install.php`.
4. Completa el formulario del instalador. El host y puerto comienzan con `localhost` y `3306`; puedes indicar tu usuario y contraseña de MySQL. El nombre de la base de datos comienza como `tramacode_db` y se puede cambiar.
5. Pulsa **Instalar**. El instalador crea la base de datos si hace falta, importa `database/schema.sql` y, al terminar, ofrece un botón para abrir TramaCode.

### Apache en Linux u otro entorno

Coloca la carpeta en el directorio web de Apache y abre la URL correspondiente a esa carpeta. Se requiere PHP con PDO para MySQL y permiso de escritura en `config/` para guardar la configuración local.

El instalador escribe la conexión en `config/installation.php` (archivo generado localmente y no versionado); `config/db.php` la utiliza para conectar la aplicación. Si la base de datos se elimina después, la aplicación detecta que falta el esquema y permite volver al instalador para repararla. Una vez instalada, el acceso directo al instalador queda bloqueado.

**Alternativa manual:** `database/schema.sql` también se puede importar manualmente desde una herramienta de MySQL. La conexión puede configurarse mediante las variables de entorno `TRAMACODE_DB_HOST`, `TRAMACODE_DB_PORT`, `TRAMACODE_DB_NAME`, `TRAMACODE_DB_USER` y `TRAMACODE_DB_PASS`.

## Guía de uso

### Para estudiantes

1. En la página principal, elige uno de los cinco retos guiados o **Modo Libre: Tu Propio Juego**.
2. Arrastra bloques desde las categorías hacia el espacio de trabajo y conéctalos. En los retos, sigue los indicadores `○` / `✓`; al cumplir todos los objetivos se habilita el siguiente reto.
3. Pulsa **Probar** o la barra espaciadora para ejecutar el minijuego. Usa las flechas o **W A S D** para mover al personaje. Puedes ocultar y volver a mostrar la vista previa cuando quieras.
4. Usa **Duplicar seleccionado** para reutilizar bloques. Abre **Ver código JavaScript** si quieres observar el código que generan tus bloques.
5. En el Modo Libre, crea tu juego sin objetivos obligatorios. Abre **Subir / Gestionar Recursos** para asignar, previsualizar o quitar imágenes.
6. El avance se guarda en la aplicación. Para llevarlo a otra computadora o entregarlo, vuelve a la página principal, indica el nombre del estudiante y pulsa **Exportar avance (.json)**.

### Para docentes

1. En la página principal, usa el formulario de importación para seleccionar el `.json` del estudiante.
2. TramaCode restaura el progreso de los cinco retos y el proyecto del Modo Libre, incluidas las imágenes Base64.
3. Abre los retos o el Modo Libre para revisar los bloques, los objetivos cumplidos y el minijuego. La importación sustituye el avance actual por el contenido del archivo seleccionado.

## Estructura del proyecto

```text
TramaCode/
├── .gitignore
├── ARQUITECTURA.md
├── LICENSE
├── README.md
├── editor.php
├── index.php
├── install.php
├── api/
│   ├── cargar.php
│   ├── exportar.php
│   ├── guardar.php
│   └── importar.php
├── assets/
│   ├── css/
│   │   └── style.css
│   ├── js/
│   │   ├── blockly-init.js
│   │   └── game-engine.js
│   └── retos/
│       ├── reto1/
│       ├── reto2/
│       ├── reto3/
│       ├── reto4/
│       └── reto5/
├── examples/
│   └── reto-interacciones.json  Nivel demostrativo para el Modo Libre
├── config/
│   ├── db.php
│   └── installation.php  # Generado por el instalador; no se versiona
└── database/
    └── schema.sql
```
