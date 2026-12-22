# TramaCode

TramaCode es una aplicación educativa para computadora que enseña lógica de
programación mediante minijuegos. El estudiante construye programas uniendo
bloques, los prueba con teclado y mouse y avanza por cinco retos progresivos.

## Características

- Cinco retos con objetivos observables y avance bloqueado hasta completarlos.
- Editor Blockly con toolbox completa, acciones de duplicado y vista previa en
  Canvas.
- Variables y operaciones matemáticas (`+`, `-`, `×`, `÷`), con protección para
  división entre cero.
- Mensajes del HUD, diálogos que siguen al personaje u objeto y menús
  interactivos dentro del juego.
- Autoguardado de borradores y guardado explícito de proyectos en MySQL.
- Exportación e importación de todo el avance en un archivo JSON.
- Imágenes opcionales con fallback geométrico del motor Canvas.

## Tecnologías

- PHP 8.2 o superior con sesiones nativas y PDO.
- MySQL/MariaDB.
- HTML5, CSS Grid/Flexbox y JavaScript ES6+.
- Blockly 10.4.3 vía CDN, Canvas 2D con `requestAnimationFrame` y Web Audio API.

## Requisitos e instalación rápida

### XAMPP en Windows

1. Instala XAMPP con PHP 8.2+ y MySQL/MariaDB.
2. Copia el proyecto en `C:\xampp\htdocs\tramacode`.
3. Inicia Apache y MySQL desde el panel de XAMPP.
4. Abre phpMyAdmin (`http://localhost/phpmyadmin/`) e importa
   `database/schema.sql`. El script crea `tramacode_db`, las tablas y los cinco
   retos iniciales; también añade las columnas nuevas si la base ya existía.
5. Si tus credenciales difieren de `root` sin contraseña, configura
   `TRAMACODE_DB_HOST`, `TRAMACODE_DB_NAME`, `TRAMACODE_DB_USER` y
   `TRAMACODE_DB_PASS` en el entorno de PHP.
6. Visita `http://localhost/tramacode/`.

### Apache en Linux

1. Instala Apache, PHP 8.2+, los módulos PDO y PDO MySQL, y MySQL/MariaDB.
2. Copia el repositorio a la raíz pública configurada, por ejemplo
   `/var/www/html/tramacode`.
3. Inicia Apache y la base de datos.
4. Importa `database/schema.sql` en phpMyAdmin o con el cliente SQL.
5. Ajusta las variables de entorno de conexión si es necesario y abre
   `http://localhost/tramacode/`.

## Guía para estudiantes

1. Abre un reto y une los bloques necesarios. El espacio de trabajo empieza
   vacío si no existe un proyecto guardado.
2. Pulsa **Probar**, alcanza los objetivos y usa **Guardar** para conservar el
   proyecto en tu sesión. Los cambios también se autoguardan como borrador.
3. En el menú principal escribe tu nombre y pulsa **Guardar nombre** para que
   aparezca en el archivo de respaldo.
4. Pulsa **Exportar avance (.json)** para descargar tus cinco retos y su estado.
   Guarda el archivo en un lugar seguro para entregarlo o restaurarlo después.

## Guía para docentes

1. En el menú principal, selecciona **Importar avance (.json)** y elige el
   archivo entregado por el estudiante.
2. TramaCode valida la extensión, el JSON, la versión y estructura del
   respaldo, y los cinco workspaces antes de actualizar la sesión actual.
3. Tras importar, el menú muestra el nombre, estado y porcentaje de los retos.
   El archivo JSON puede conservarse como evidencia de la entrega.

La importación reemplaza los workspaces y estados de avance de la sesión actual
por los datos del respaldo. La operación se realiza en una transacción para no
dejar una importación parcial.
