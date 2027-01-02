# Entornos

Mapa único de qué hace cada comando y contra qué se conecta. Si dudas de dónde
vas a escribir, mira la primera tabla.

**Regla de oro:** todo apunta a local por defecto. Para alcanzar algo remoto hay
que escribirlo en el comando (`:prod`, `:branch`). No existe ninguna forma de
llegar a producción por olvido.

---

## Tabla resumen

| Entorno | Comando | Base de datos | Fotos | Correo | Fichero de env |
|---|---|---|---|---|---|
| **Desarrollo** *(por defecto)* | `pnpm dev` | Docker `acs_dev` | MinIO local | consola | `.env` + `.env.development` + `.env.local` |
| **Tests** | `pnpm test` | Docker `acs_test` ⚠️ borra filas | MinIO local | consola | `.env.test.local` + `.env` |
| **CI** *(GitHub Actions)* | automático en cada pull request | Postgres 15 desechable | — | consola | ninguno (`TEST_DATABASE_URL` en `ci.yml`) |
| **Docker** *(ensayo de prod)* | `docker compose --profile all up` | Docker `acs_db` | MinIO contenedor | consola | `.env.docker` |
| **Rama de Neon** *(staging)* | `pnpm dev:branch` | Neon, rama `test` | según config | consola | `.env.neon-branch` |
| **Producción** ⚠️ | `pnpm dev:prod` | **Neon producción** | **S3 real** | consola | `.env.prod` |
| **Producción (real)** | despliegue en Vercel | Neon producción | S3 real | Resend real | variables del proyecto en Vercel |

Las cuatro bases de datos viven en el mismo contenedor `acs-postgres` salvo Neon:

| Base | Quién la usa | Contenido | ¿Se puede perder? |
|---|---|---|---|
| `acs_dev` | `pnpm dev` | copia de los datos de Veredillas | sí, recuperable con `pnpm db:pull-prod` |
| `acs_test` | `pnpm test` | fixtures `__test_*` | sí, la reconstruye `pnpm db:setup` |
| `acs_db` | perfil Docker | lo que dejes ahí | sí |
| `neondb` | Vercel / `:prod` | **los datos reales** | **NO** |

---

## Hechos de producción

Lo que producción usa hoy y cuándo se comprobó. Es la única copia: los módulos
y `foundation/` de `docs/context/`, los ADRs y `CLAUDE.md` citan esta tabla y
nunca repiten sus valores. Un cambio de proveedor se registra aquí.

| Hecho | Valor | Verificado | Cómo |
|---|---|---|---|
| Driver de fotos (`STORAGE_DRIVER` en Vercel) | `s3` (AWS S3) | 2026-09-22 | `.env.prod`; migración del 2026-09-05, commit `9493a71` |
| Bucket de fotos (`S3_BUCKET`) | `aws-s3-acs-473090859996-eu-south-2-an` | 2026-09-22 | `.env.prod` (lo dio el mantenedor, PLAN Q-3) |
| Región del bucket (`S3_REGION`) | `eu-south-2` | 2026-09-22 | `.env.prod` (lo dio el mantenedor, PLAN Q-3) |
| Host de la base de datos | `ep-summer-scene-a2leaopi-pooler.eu-central-1.aws.neon.tech` | 2026-09-22 | host de `DATABASE_URL` en `.env.prod` |
| Migraciones aplicadas | 28 de 28 (`0000` a `0027`), todas en el journal | 2027-01-02 | `drizzle.__drizzle_migrations` de producción, comparado con `drizzle/meta/_journal.json` |
| Filas cruzadas entre comunidades | 0 en las siete consultas de control | 2027-01-01 | copia restaurada del backup de ese día |
| `CRON_SECRET` en Vercel | ausente | sin fecha | tabla «Qué fichero define qué» |

---

## Arranque desde cero

```bash
docker compose --profile db --profile storage up -d   # Postgres + MinIO

# Secretos locales (no se versionan). Genera valores propios:
cat > .env.local <<EOF
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
CRON_SECRET=$(openssl rand -hex 32)
RESEND_APIKEY=
EOF
echo 'TEST_DATABASE_URL=postgresql://acs_user:acs_password@localhost:5432/acs_test' > .env.test.local

pnpm db:setup     # crea acs_dev y acs_test y aplica las migraciones
pnpm dev
```

`.env` y `.env.development` ya vienen en el repo con los valores buenos para
local, así que no hay nada más que configurar.

---

## Comandos por tarea

### Desarrollo

| Quiero | Comando | Va a |
|---|---|---|
| Levantar la app | `pnpm dev` | `acs_dev` |
| Levantar contra la rama de Neon | `pnpm dev:branch` | rama `test` |
| Levantar contra producción ⚠️ | `pnpm dev:prod` | **producción** |
| Traerme los datos de producción a local | `pnpm db:pull-prod` | vuelca prod → `acs_dev` |
| Llevar mis datos locales a producción ⚠️ | `pnpm db:push-prod` | **sobrescribe producción** |
| Subir al bucket las fotos que le falten | `pnpm push:photos` | bucket de producción |
| Contar las fotos sin usar del bucket | `pnpm photos:cleanup` | `acs_dev` y MinIO |
| ...en producción (solo cuenta) | `pnpm photos:cleanup:prod` | producción |
| ...y borrarlas, si no pasan de `n` ⚠️ | `pnpm photos:cleanup:prod --delete=n` | **bucket de producción** |
| Datos de ejemplo | `pnpm db:seed` | `acs_dev` |
| Sembrar el tenant de demos | `pnpm demo:seed` | `acs_dev` |
| ...en la rama de Neon | `pnpm demo:seed-branch` | rama `test` |
| ...en producción ⚠️ | `pnpm demo:seed-prod` | **producción** |

### Tests

| Quiero | Comando |
|---|---|
| Todo | `pnpm test` |
| Solo unitarios (sin base de datos) | `pnpm test:unit` |
| Solo integración | `pnpm test:integration` |
| En watch | `pnpm test:watch` |

Los de integración **crean y borran filas reales** en `acs_test`. Se niegan a
arrancar si `TEST_DATABASE_URL` falta, si apunta a Neon, o si es la misma base
que `DATABASE_URL` — ver `src/test/setup-integration.ts`.

### Integración continua

`.github/workflows/ci.yml` se ejecuta en cada pull request y en cada push a
`main`. No usa secretos ni alcanza ninguna base de datos remota. Para reproducir
un fallo en local:

| Comprobación | Comando |
|---|---|
| Tipos | `pnpm typecheck` |
| Estilo | `pnpm lint` |
| Aislamiento entre comunidades | `pnpm dal:check --strict` |
| Documentación de contexto | `pnpm docs:check` |
| Pruebas unitarias | `pnpm test:unit` |
| Migraciones e integración | `pnpm db:migrate:test && pnpm test:integration` |

El resultado que cuenta es **CI gate**, que solo pasa si pasan todas.

### Migraciones

| Quiero | Comando | Va a |
|---|---|---|
| Generar el SQL desde el esquema | `pnpm db:generate` | escribe en `drizzle/` |
| Aplicar en local | `pnpm db:migrate:all` | `acs_dev` **y** `acs_test` |
| ...solo en dev | `pnpm db:migrate` | `acs_dev` |
| ...solo en test | `pnpm db:migrate:test` | `acs_test` |
| Ensayar en la rama de Neon | `pnpm db:migrate:branch` | rama `test` |
| Aplicar en producción ⚠️ | `pnpm db:migrate:prod` | **producción** |
| Abrir Drizzle Studio | `pnpm db:studio` / `:branch` / `:prod` | según sufijo |

**El orden correcto:** `db:generate` → revisar el SQL → `db:migrate:all` →
`db:migrate:branch` (ensayo con datos reales) → `db:migrate:prod`.

---

## Sustituir producción por local

Lo normal es ir en la otra dirección (`db:pull-prod`). Esta es la dirección que
no se puede deshacer volviendo a ejecutarla: lo que exista solo en producción
—filas, usuarios, tenants enteros— desaparece.

**El orden correcto, y no es opcional:**

```bash
pnpm push:photos                                   # 1. primero las fotos
PUSH_ENV_FILE=.env.neon-branch pnpm db:push-prod   # 2. ensayo en una rama
pnpm db:push-prod                                  # 3. producción
```

**1. Las fotos van primero.** Los object keys viajan literalmente dentro del
volcado (son texto en `field_values.value_text`), así que una key cuyo objeto
no haya llegado al bucket de producción se convierte en una foto rota en el
instante del cambio. `push:photos` calcula qué objetos referencia la BD local,
mira cuáles le faltan al bucket de producción y sube solo esos. Es **aditivo**:
nunca borra del bucket, así que los
objetos de filas que solo existían en producción sobreviven como huérfanos en
vez de desaparecer. Cubre las fotos de titular, la imagen de fondo incrustada en
`card_designs.layout` (JSON, no una columna) y `tenants.logo_object_key`.

**2. El ensayo.** Una rama de Neon es un clon copy-on-write de producción, así
que el ensayo ejercita el mismo script contra los mismos datos y lo único en
juego es una rama que luego borras. Comprueba después que los recuentos cuadran,
que el esquema coincide y que `pnpm db:migrate:branch` no reaplica nada.

**3. El cambio real.** `db:push-prod` pide teclear el nombre del destino
(`production`), guarda un respaldo con fecha en `backups/` —que conserva, y que
es la única copia de lo que había— y solo entonces hace `DROP SCHEMA` de
`public` y `drizzle` y restaura el volcado local. Tira los esquemas enteros en
vez de usar `pg_dump --clean` porque `--clean` solo borra lo que el propio
volcado contiene: lo que producción tuviera de más sobreviviría y quedaría a la
deriva.

Se lleva por delante el esquema `drizzle`, lo cual es deliberado: producción
hereda el journal de migraciones de local y `db:migrate:prod` vuelve a partir
de la base correcta.

⚠️ `backups/` está fuera de git y solo vive en tu máquina. Si el respaldo te
importa, cópialo a otro sitio.

**Lo que NO toca:** el bucket de producción y las variables de Vercel.
`BETTER_AUTH_SECRET` no cambia; las sesiones caen igualmente porque la tabla
`session` se reemplaza, así que todo el mundo vuelve a entrar. Y ojo con las
contraseñas: si alguien cambió la suya en producción, el volcado la revierte a
la que tenga en local.

---

## Sembrar la demo comercial

El tenant "Comunidad de vecinos" (`4285d806-…`) es la cuenta que se enseña a
clientes potenciales. `scripts/demo/` la construye entera —tenant, cuentas,
tipos de titular, 100 titulares con foto, ~2.000 registros de historial y los dos
diseños— de forma determinista, así que una demo reconstruida es la misma demo.

```bash
pnpm demo:seed                                 # local
pnpm demo:seed-branch                          # ensayo en la rama de Neon
pnpm demo:seed-prod                            # producción
pnpm demo:seed-prod --reset --force-remote     # reconstruirla desde cero
```

**Esto no es `db:push-prod`.** El seed escribe fila a fila por el DAL de la app
y todo lo que escribe cuelga del id del tenant demo, así que es **aditivo**: los
datos de Veredillas que viven en la misma base no se tocan. Llevar la demo a
producción no requiere —ni debe usar— el volcado que reemplaza el esquema.

Antes de la primera escritura el script imprime a qué host y a qué bucket va, y
se niega a arrancar si el esquema del destino está por detrás de `drizzle/`
(aplica primero `pnpm db:migrate:prod`). `--reset`, que es el único camino
destructivo, exige además `--force-remote` cuando el destino es remoto.

Las fotos van al bucket que diga `STORAGE_DRIVER` en el fichero de env del
comando. Para que se vean en el sitio desplegado tiene que ser **el mismo bucket
que usa Vercel**: `.env.prod` se quedó en `r2` tras la migración a S3 del
2026-09-05, se corrigió el 2026-09-16 con `npx vercel env pull` y desde el
2026-09-22 lleva también el bucket, la región y las credenciales de S3.

---

## El guard de base de datos

`src/lib/db/guard.ts` corta la conexión si el destino es un host `neon.tech` y
el runtime no es producción, salvo que exista `ALLOW_NEON_DB=1`. Esa variable
**no está en ningún fichero `.env`**: la inyectan los scripts `:prod` y
`:branch` de `package.json`, para que alcanzar producción siempre deje rastro en
el comando que escribiste.

Si ves este error, no lo saltes poniendo la variable a mano — casi siempre
significa que un fichero de env se ha quedado desfasado:

```
[src/lib/db] Refusing to connect to the remote database ...
```

---

## Secretos

Cada entorno tiene **su propio** `BETTER_AUTH_SECRET` y `CRON_SECRET`. No es
burocracia: si dev y producción comparten secreto de firma, una cookie de sesión
generada en tu portátil es válida en el sitio real.

`RESEND_APIKEY` está **vacía en todas partes menos en Vercel**. Con la clave
vacía, `src/lib/email/send.ts` no envía nada y vuelca el correo por consola con
el enlace de acción extraído — que es lo único que necesitas para seguir un
flujo de invitación o de reset:

```
┌─ EMAIL (not sent — RESEND_APIKEY is empty) ──────────────────────
│ to:      alguien@ejemplo.com
│ subject: Invitación a Veredillas II
│ link:    http://localhost:3000/invitations/abc123
└──────────────────────────────────────────────────────────────────
```

### Qué fichero define qué

| Variable | `.env` | `.env.development` | `.env.local` | `.env.test.local` | `.env.docker` | `.env.prod` | Vercel |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `DB_DRIVER` | ✅ local | | | *(forzado)* | ✅ local | ✅ neon | *(default neon)* |
| `DATABASE_URL` | ✅ | | | *(de TEST_…)* | ✅ | ✅ | ✅ |
| `TEST_DATABASE_URL` | | | | ✅ | | | |
| `BETTER_AUTH_SECRET` | | | ✅ | ✅ | ✅ | ✅ | ✅ |
| `BETTER_AUTH_URL` | | ✅ | | | ✅ | | ✅ |
| `NEXT_PUBLIC_BETTER_AUTH_URL` | | ✅ | | | ✅ | | ✅ |
| `CRON_SECRET` | | | ✅ | | ✅ | ✅ | ❌ **falta** |
| `RESEND_APIKEY` | | | vacía | vacía | vacía | vacía | ✅ |
| `STORAGE_DRIVER` / `S3_*` | ✅ minio | | | | ✅ minio | ✅ s3 | ✅ s3 |

`STORAGE_DRIVER` acepta `s3` (AWS S3), `r2` y `minio`. Producción: ver «Hechos de producción»;
cambiar de proveedor es cambiar ese bloque de variables y copiar los objetos —
la base de datos guarda object keys, no URLs, así que no hay nada que migrar en
ella. Cada driver pide un juego distinto de `S3_*`: ver
`infra/storage/README.md`.

**Prioridad** (gana el de más abajo): `.env` → `.env.development` → `.env.local`
→ overlay de `dotenv-cli` (`:prod` / `:branch`) → variables reales del proceso
(las de Vercel). Por eso un valor de `.env` versionado nunca puede pisar
producción.

`NEXT_PUBLIC_*` vive en `.env.development` y no en `.env` a propósito: esas
variables se incrustan en el bundle del cliente al hacer build, y Next solo
carga `.env.development` en `next dev` — nunca en un build de producción.

---

## Copias de seguridad y restauración

Este repositorio es público, así que aquí solo está el procedimiento. El plan
contratado, los días de historial, dónde están las copias y los resultados de
cada ensayo se anotan en Notion, en la página «Entornos y despliegue».

Antes de empezar, mira cuánto historial hay disponible: en Neon, *Settings* →
*Postgres* → *History window*. Un momento anterior a esa ventana solo se recupera
desde un snapshot o un volcado.

La copia nocturna cifrada se describe en
[`infra/backup/README.md`](../infra/backup/README.md): puesta en marcha,
vigilancia y cómo descifrar una copia.

### Restaurar la base de datos a un momento dentro del historial

**1. Elige el momento** en UTC (`AAAA-MM-DDTHH:MM:SSZ`), justo antes del error.

**2. Recupéralo en una rama aparte.** Producción no se toca. `--parent` con una
fecha parte de la rama por defecto, que es producción y se llama `main`.

```bash
npx neonctl@latest projects list          # anota el id del proyecto
npx neonctl@latest branches create --project-id <PROYECTO> \
  --name recuperacion --parent <FECHA_UTC> \
  --expires-at <FECHA_UTC_DE_CADUCIDAD> --no-secrets
```

**3. Comprueba los datos** en esa rama: recuentos de `tenants`, `holders` y
`user`, y los registros afectados. Neon puede situar la rama unos segundos antes
de la hora pedida (20 en el ensayo).

**4. Recupera lo necesario.**

- **Solo faltan algunos registros:** cópialos de la rama a producción. Es lo
  preferible, porque conserva todo lo registrado después del error.
- **Hay que volver atrás entero** ⚠️: el comando siguiente sustituye producción
  **al instante y sin pedir confirmación**. Los escaneos, titulares y cambios
  posteriores a la fecha dejan de estar en producción. `--preserve-under-name`
  guarda el estado anterior en otra rama; no lo omitas nunca.

  ```bash
  npx neonctl@latest branches restore main ^self@<FECHA_UTC> \
    --project-id <PROYECTO> --preserve-under-name main_antes_de_restaurar
  ```

  La cadena de conexión no cambia, así que no hay que tocar Vercel. Si la
  aplicación desplegada espera un esquema más nuevo que el restaurado, aplica
  después las migraciones que falten.

**5. Borra la rama de recuperación** cuando termines:
`npx neonctl@latest branches delete recuperacion --project-id <PROYECTO>`.

### Restaurar desde un volcado

La carpeta del backup tiene `acs.dump`, `photos/`, `SHA256SUMS` y un `README.md`.
Comprueba primero las sumas y restaura siempre en una base nueva:

```bash
docker run -d --name acs-restore --pull always --network none \
  -e POSTGRES_PASSWORD=<DESECHABLE> postgres:17-alpine
docker exec acs-restore createdb -U postgres acs_check
docker exec -i acs-restore pg_restore -U postgres -d acs_check \
  --no-owner --no-acl --exit-on-error < acs.dump
docker rm -fv acs-restore                 # al terminar
```

`--pull always` no es opcional. Docker no actualiza solo una imagen ya
descargada, y con una anterior a 15.20 o 17.12 pueden aparecer dos errores:

- `unrecognized parameter "pg_attver"`: el volcado se hizo con un `pg_dump`
  atrasado y el servidor que restaura también lo está. Faltarían tablas enteras.
  El fichero es válido: restáuralo con la imagen actualizada.
- `unsupported version (1.16) in file header`: el volcado se hizo con un cliente
  17 y se intenta abrir con uno 15. La imagen 17 abre los dos.

Para hacer un volcado a mano, usa también una imagen recién descargada.

El volcado contiene datos personales: guárdalo cifrado y nunca en git.

### Fotos

Restaurar la base de datos **no** recupera fotos: Neon guarda sus claves, no los
ficheros. Una foto borrada de S3 solo vuelve desde `photos/`, o desde una versión
anterior si el bucket tiene el versionado activado.

### Ensayos

Repite los pasos 1, 2, 3 y 5 cada tres meses y al cambiar de plan, y anota el
resultado en Notion. No ensayes `branches restore` sobre producción.

---

## Crear la rama de Neon

Una rama de Neon es un clon copy-on-write de producción: mismos datos, coste
casi cero, y **escribible sin tocar producción**. Es la forma correcta de probar
contra datos reales.

```bash
npx neonctl@latest auth                          # abre el navegador, una vez
npx neonctl@latest branches create --name test
npx neonctl@latest connection-string test --pooled
```

O desde https://console.neon.tech → Branches → *Create branch* → nombre `test`,
padre `main` (producción), *Current point in time*.

Pega la cadena **pooled** en `DATABASE_URL` dentro de `.env.neon-branch` y ya
funciona `pnpm dev:branch`. Pega también la **directa** (el host sin `-pooler`)
en `DATABASE_URL_UNPOOLED`: la necesitan `pg_dump` y `psql`, que no pueden
atravesar el pooler, y sin ella no se puede ensayar `db:push-prod` en la rama.

Una rama clona la base de datos, no el bucket. Para ver las fotos, copia en
`.env.neon-branch` el bloque de almacenamiento de `.env.prod` completo
(`STORAGE_DRIVER` y los `S3_*` que ese driver use).

Cuando la rama se quede vieja, se refresca en segundos:

```bash
npx neonctl@latest branches reset test --parent
```

---

## Tareas pendientes

Dos cosas que no se pueden hacer desde aquí porque tocan producción. La CLI de
Vercel no es una dependencia del proyecto: `npx vercel` la descarga al usarla.

### 1. Activar el cron de purga en producción

`CRON_SECRET` **no existe** en el proyecto de Vercel. El cron diario de
`vercel.json` se ejecuta a las 03:00 UTC, llama a `/api/cron/purge-archived`, y
el endpoint lo rechaza siempre porque falla en cerrado sin ese secreto. Es decir:
la purga de la papelera nunca ha llegado a ejecutarse.

```bash
npx vercel env add CRON_SECRET production
# pega el valor que está en .env.prod
```

⚠️ Al activarlo, la primera ejecución **borrará físicamente** todo lo archivado
cuya retención (`archive_retention_days` por tenant) haya vencido. Comprueba
antes qué hay en la papelera.

### 2. Rotar `BETTER_AUTH_SECRET` de producción

Hoy producción usa el mismo secreto que había en `.env.local` y `.env.docker`.
Nunca llegó a git, así que la exposición es baja, pero el valor circuló por
ficheros de dev durante meses.

```bash
npx vercel env rm BETTER_AUTH_SECRET production
npx vercel env add BETTER_AUTH_SECRET production   # openssl rand -hex 32
npx vercel --prod                                  # redeploy
```

Efecto: cierra la sesión de los 4 usuarios; vuelven a entrar con su contraseña,
que no cambia. Actualiza también `BETTER_AUTH_SECRET` en `.env.prod` con el
mismo valor.

---

## Preguntas rápidas

**¿Contra qué está corriendo mi `pnpm dev`?** Contra `acs_dev`. Next lo dice al
arrancar: `Environments: .env.local, .env.development, .env`. Si ahí aparece
`.env.prod`, estás en producción.

**Rompí `acs_dev`.** `pnpm db:pull-prod` lo reconstruye desde producción.

**Rompí `acs_test`.** `pnpm db:setup` lo recrea.

**Los tests no arrancan.** Falta `.env.test.local`; el mensaje de error trae el
contenido exacto que necesita.

**Añadí una variable de entorno nueva.** Documéntala en `.env.example` (incluida
la fila de "definida en"), y añádela a los ficheros de los entornos que la
necesiten. Si es un secreto, a Vercel también.

**Las fotos no cargan con `pnpm db:pull-prod`.** Correcto: el volcado copia la
base de datos, no el bucket. Los object keys apuntan al bucket de producción y local lee de MinIO.

**¿Cómo se llama el bucket de producción?** El de «Hechos de producción», y
desde el 2026-09-22 `.env.prod` lo trae relleno junto con `S3_REGION` y las
credenciales, así que `pnpm dev:prod` ve las fotos de producción sin tocar nada
a mano. Vercel sigue marcando `S3_BUCKET` como *Sensitive* y no deja releer su
valor: si algún día se pierde el fichero, el nombre se recupera listando los
buckets con esas credenciales (`aws s3 ls`) o desde la consola de AWS. El bucket
de R2 anterior, `acs-img`, dejó de ser el de producción el 2026-09-05.

**¿Cómo se cambia el proveedor de producción?** Sin tocar la base de datos. Así
se pasó de R2 a AWS S3 el 2026-09-05: crear el bucket con Block Public Access
activado, aplicarle `infra/storage/s3-cors.json`, copiar los objetos con
`aws s3 sync` (los keys se conservan tal cual) y cambiar en Vercel
`STORAGE_DRIVER`, `S3_REGION` (la región real del bucket) y las credenciales.
`S3_ENDPOINT` puede quedarse: el driver `s3` la ignora a propósito y deriva el
endpoint regional de `S3_REGION`. Ojo: en S3 el egress se paga por GB. Después,
actualizar «Hechos de producción». Todos los pasos en `infra/storage/README.md`
y el ADR `docs/context/decisions/2026-09-05-aws-s3-storage-driver.md`.

**¿Cuántos objetos debería tener el bucket de producción?** Los que referencie la base de datos:
`pnpm push:photos` lo dice sin subir nada si no falta ninguno. El bucket tiene
además objetos huérfanos —re-ejecuciones del backfill del legacy, y restos de
bases anteriores bajo prefijos de tenants que ya no existen— que no estorban.
