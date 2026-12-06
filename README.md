# Proyectos y finanzas

App personal para:

- **Gastos del día a día**: gastos e ingresos por mes, categorías, presupuesto mensual y búsqueda.
- **Contratos y proyectos**: valor, objeto, tiempo de ejecución, utilidad, estado y probabilidad de cada contrato futuro.
- **Baúl oculto**: notas privadas cifradas que se abren escribiendo la palabra secreta en el buscador de gastos y pulsando Enter.

Todo está en un solo archivo: `index.html`.

## Dónde se guardan los datos

- Abierta desde Claude (claude.ai): se guarda en la cuenta y se sincroniza entre el celular y el computador.
- Abierta desde aquí (GitHub Pages o el archivo en un navegador): se guarda solo en ese navegador.

## Tareas de los contratos

Cada contrato activo tiene su lista de tareas: toca la casilla para marcarla hecha y el lápiz para editarla o ponerle fecha. Las pendientes salen también en Inicio.

## Sincronizar con Google Drive y widget del iPhone / iPad

1. En [script.google.com](https://script.google.com) crea un proyecto nuevo, pega `sincronizacion/Codigo.gs` y cambia `CLAVE`.
2. Implementar › Nueva implementación › Aplicación web · Ejecutar como: Yo · Acceso: Cualquier usuario. Autoriza.
3. Copia la URL `/exec` y agrégale `?k=TU_CLAVE`. Ese es tu enlace de sincronización (no lo compartas).
4. En la app: Más › Sincronizar con Google Drive › pega el enlace. Hazlo en cada equipo (antes guarda una copia de seguridad).
5. Widget: instala Scriptable, crea un script, pega `sincronizacion/Widget-Tareas-Scriptable.js` y pon tu enlace en `ENLACE`. Agrega el widget de Scriptable a la pantalla de inicio y elige el script.
