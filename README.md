# Votación · Fiesta de Promoción 2027

Web para que cada familia vote por el proveedor de la fiesta.

- `/` → propuestas + boleta de votación
- `/resultados.html` → resultados en vivo, públicos: votos por propuesta, participación y, por
  alumno, su elección y si tiene votos repetidos (sin datos de los padres)

**Reglas:** un voto válido por estudiante (el primero que llega). Si votan de nuevo por el mismo
estudiante, el voto se guarda marcado como repetido (`valido = false`) y no se cuenta.

## Estructura

```
index.html, resultados.html   páginas
assets/                       estilos y scripts del navegador
config/propuestas.json        las 4 propuestas (textos y precios)
api/estudiantes.js            lista de estudiantes para el buscador (servidor)
api/votar.js                  registra un voto (servidor)
api/resultados.js             resumen público para la página de resultados (servidor)
supabase/schema.sql           tablas y funciones de la base de datos
```

## Puesta en marcha

### 1. Supabase (base de datos)
1. En https://supabase.com crea un proyecto nuevo (plan gratuito).
2. Ve a **SQL Editor → New query**, pega todo `supabase/schema.sql` y presiona **Run**.
3. En **Project Settings → API Keys** copia la **Project URL** y una **Secret key** (`sb_secret_…`;
   o la `service_role` de la pestaña *Legacy*). **No** la *Publishable key* (`sb_publishable_…`).
   La service_role key es secreta: solo va en Vercel, nunca en el código ni en el chat.

### 2. Lista de estudiantes
La lista vive en Supabase, tabla **estudiantes** (columnas `nombre` y `activo`).

- **Cargarla de una vez:** Table Editor → estudiantes → **Insert → Import data from CSV**,
  con un CSV de una sola columna llamada `nombre`.
- **O por SQL:**
  ```sql
  insert into estudiantes (nombre) values
    ('Apellidos Nombres 1'),
    ('Apellidos Nombres 2');
  ```
- Los nombres no pueden tener espacios al inicio o al final, ni dobles espacios.
- **Corregir un nombre** después de abierta la votación es seguro: sus votos se actualizan solos.
- **Quitar a alguien** de la lista y del total: pon `activo = false` (no se puede borrar si ya tiene votos).
- En el sitio publicado los cambios se ven en máximo un minuto.

### 3. GitHub
Sube esta carpeta a un repositorio nuevo (puede ser privado).

### 4. Vercel
1. En https://vercel.com → **Add New → Project** → importa el repositorio.
   Framework: **Other**. No hace falta comando de build.
2. En **Environment Variables** agrega:

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | Project URL de Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key de Supabase |
| `VOTACION_ABIERTA` | `true` |

3. **Deploy**. El enlace que da Vercel es el que se comparte con los padres.

## Durante la votación
- **Resultados (públicos):** `https://TU-SITIO.vercel.app/resultados.html`. Se actualizan solos
  (pueden tardar hasta ~40 s en reflejar un voto).
- **Detalle de cada voto** (con nombre y celular): Supabase → **Table Editor → votos**.
  Desde ahí puedes exportar a CSV.
- **Votos repetidos:** filtra `valido = false`, o en SQL Editor:
  ```sql
  select estudiante, count(*) as intentos
  from votos group by estudiante having count(*) > 1 order by intentos desc;
  ```
- **Cerrar la votación:** en Vercel cambia `VOTACION_ABIERTA` a `false` y vuelve a desplegar
  (Deployments → ⋯ → Redeploy).
- **Prueba antes de compartir:** vota una vez y luego borra esa fila en Supabase (Table Editor).

## Probar en tu computadora
Solo necesitas Node 20.12 o más reciente. No hace falta `npm install` ni cuenta de Vercel.
```
npm run dev
```
Abre http://localhost:3000 (resultados en `/resultados.html`).

- **Sin `.env`:** la base de datos se simula en memoria (los votos se borran al detener el servidor)
  con 5 "Estudiante de prueba".
- **Con `.env`** (copia `.env.example` y complétalo): usa tu Supabase real.
- Otro puerto: `PORT=4000 npm run dev`.

`dev-server.js` es solo para pruebas locales; Vercel no lo usa.
