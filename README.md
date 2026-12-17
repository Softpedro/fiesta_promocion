# Votación · Fiesta de Promoción 2027

Web para que cada familia vote por el proveedor de la fiesta.

- `/` → propuestas + boleta de votación
- `/resultados.html` → resultados en vivo, públicos: votos por propuesta, participación y, por
  estudiante, su elección y qué apoderado(a) votó. Tocando una propuesta se ve quiénes votaron por ella.

**Reglas**
- La familia busca al estudiante en la lista, escribe **su DNI** y los datos del apoderado(a)
  (nombre, apellidos y celular). Si el DNI coincide, el voto se registra.
- Un voto por estudiante. Si vuelven a votar con el DNI correcto, el voto **se cambia**
  (cuenta el último) mientras la votación esté abierta.
- Tras **5 DNI incorrectos** para un mismo estudiante, se bloquea 15 minutos (evita que alguien
  adivine DNIs probando números).
- El nombre del apoderado(a) sale en los resultados. El DNI y el celular nunca se muestran en la web:
  solo el comité los ve en Supabase.

## Estructura

```
index.html, resultados.html   páginas
assets/                       estilos y scripts del navegador
config/propuestas.json        las 4 propuestas (textos y precios)
api/estudiantes.js            lista de estudiantes para el buscador (servidor)
api/votar.js                  registra o cambia un voto, validando el DNI (servidor)
api/resultados.js             resumen público para la página de resultados (servidor)
supabase/schema.sql           tablas y funciones de la base de datos
```

## Puesta en marcha

### 1. Supabase (base de datos)
1. En https://supabase.com crea un proyecto nuevo (plan gratuito).
2. Ve a **SQL Editor → New query**, pega todo `supabase/schema.sql` y presiona **Run**.
   Se puede volver a ejecutar sin perder datos.
3. En **Project Settings → API Keys** copia la **Project URL** y una **Secret key** (`sb_secret_…`;
   o la `service_role` de la pestaña *Legacy*). **No** la *Publishable key* (`sb_publishable_…`).
   La secret key solo va en Vercel y en tu `.env`, nunca en el código ni en el chat.

### 2. Estudiantes y DNI
La lista vive en Supabase, tabla **estudiantes** (`nombre`, `dni`, `activo`).

- **Cargar:** Table Editor → estudiantes → **Insert → Import data from CSV** (columnas `nombre`, `dni`),
  o por SQL: `insert into estudiantes (nombre, dni) values ('APELLIDOS, NOMBRES', '12345678'), (...);`
- **Corregir un DNI:** `update estudiantes set dni = '12345678' where nombre = 'APELLIDOS, NOMBRES';`
- El DNI debe tener 8 dígitos y no puede repetirse. Un estudiante sin DNI no puede votar
  (la página pide avisar al comité).
- **Corregir un nombre** es seguro: sus votos se actualizan solos. **Quitar a alguien:** `activo = false`.
- Los nombres no pueden tener espacios al inicio o al final, ni dobles espacios.
- Los DNI son datos personales de menores: no los subas a GitHub ni los compartas.

### 3. Vercel
1. En https://vercel.com → **Add New → Project** → importa el repositorio.
   Framework: **Other**. No hace falta comando de build.
2. En **Environment Variables** agrega:

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | Project URL de Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key de Supabase |
| `VOTACION_ABIERTA` | `true` |

3. **Deploy**. Si cambias variables después, haz **Redeploy**.

## Durante la votación
- **Resultados:** `https://TU-SITIO.vercel.app/resultados.html` (se actualizan solos, hasta ~40 s de demora).
- **Quién votó** (Supabase → SQL Editor). `vigente = true` es el voto que cuenta; los demás son cambios:
  ```sql
  select estudiante, proveedor,
         case when vigente then '✓ cuenta' else 'cambiado' end as estado,
         nombre || ' ' || apellidos as quien_voto, telefono,
         to_char(creado_en at time zone 'America/Lima', 'DD/MM HH24:MI') as hora
  from votos order by estudiante, creado_en;
  ```
  También en **Table Editor → votos**, desde donde puedes exportar a CSV.
- **Intentos con DNI incorrecto:** Table Editor → **intentos_fallidos**. Muchos intentos para un mismo
  estudiante pueden indicar que alguien intenta votar por él.
- **Desbloquear a un estudiante antes de los 15 minutos:**
  `delete from intentos_fallidos where estudiante = 'APELLIDOS, NOMBRES';`
- **Cerrar la votación:** en Vercel cambia `VOTACION_ABIERTA` a `false` y haz Redeploy.
- **Borrar votos de prueba antes de empezar** (SQL Editor):
  `truncate table votos, intentos_fallidos restart identity;`

## Probar en tu computadora
Solo necesitas Node 20.12 o más reciente. No hace falta `npm install` ni cuenta de Vercel.
```
npm run dev
```
Abre http://localhost:3000 (resultados en `/resultados.html`).

- **Sin `.env`:** la base de datos se simula en memoria con 5 estudiantes de prueba
  (DNI 70000001 … 70000005; la terminal los muestra).
- **Con `.env`** (copia `.env.example` y complétalo): usa tu Supabase real.
- Otro puerto: `PORT=4000 npm run dev`.

`dev-server.js` es solo para pruebas locales; Vercel no lo usa.
