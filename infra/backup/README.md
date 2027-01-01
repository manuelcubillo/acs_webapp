# Copia nocturna de la base de datos

Cada noche, `.github/workflows/nightly-backup.yml` ejecuta
`scripts/backup/nightly-dump.sh`, que:

1. vuelca producción con un usuario que solo puede leer;
2. restaura el volcado en una base temporal y comprueba que tiene datos;
3. lo cifra con una clave pública (`age`);
4. lo sube a un bucket privado de S3, donde se guarda 35 días.

Si falla cualquier paso, no se sube nada y el trabajo termina en error.

El repositorio es público, y también los registros de sus trabajos. Por eso el
script no muestra servidores, recuentos ni mensajes de error completos, y los
volcados no se guardan nunca como *artifacts*. No cubre las fotos.

## Puesta en marcha

Hasta el paso 6 las ejecuciones nocturnas se omiten.

**1. Clave de cifrado.** En tu ordenador:

```bash
brew install age
age-keygen -o acs-backup-key.txt
```

Guarda el contenido completo en tu gestor de contraseñas y borra el fichero. La
línea `public key: age1…` es la que usa GitHub. **Sin la clave privada las copias
no se pueden abrir**, y nadie más la tiene.

**2. Usuario de solo lectura.** Genera una contraseña con
`openssl rand -hex 24`, ponla en `create-backup-role.sql` sin guardar el cambio en
git, y ejecuta el SQL en el *SQL Editor* de Neon, sobre la rama de producción y
con el usuario propietario de las tablas.

**3. Bucket y permisos.** En AWS, *CloudFormation* → *Create stack* → *Upload a
template file* → `backup-bucket.yaml`. Si la cuenta ya tiene
`token.actions.githubusercontent.com` en *IAM* → *Identity providers*, pon
`CreateGitHubOidcProvider` en `false`. Al terminar, *Outputs* muestra `BucketName`
y `RoleArn`. El rol solo puede escribir: no puede leer, listar ni borrar copias.

**4. Entorno en GitHub.** *Settings* → *Environments* → *New environment*:
`production-backup`. En *Deployment branches and tags*, permite solo `main`.
Después añade los secretos; cada orden pide el valor sin mostrarlo:

```bash
gh secret set BACKUP_DATABASE_URL  --env production-backup
gh secret set BACKUP_AGE_RECIPIENT --env production-backup
gh secret set BACKUP_S3_BUCKET     --env production-backup
gh secret set BACKUP_AWS_ROLE_ARN  --env production-backup
gh secret set BACKUP_AWS_REGION    --env production-backup
```

`BACKUP_DATABASE_URL` es la conexión **directa** (el host sin `-pooler`) con
el usuario `backup_reader` y la contraseña del paso 2.

**5. Prueba.** Con el workflow ya en `main`: *Actions* → *Nightly backup* → *Run
workflow*. Cuando termine en verde, descarga la copia y ábrela como se explica
abajo. Hasta entonces no des la copia por buena.

**6. Activación.**

```bash
gh variable set BACKUP_ENABLED --body true
```

## Vigilancia

- GitHub avisa de un fallo a quien modificó por última vez el horario del workflow,
  según sus preferencias de notificaciones.
- **GitHub desactiva los trabajos programados de un repositorio público tras 60
  días sin actividad**, y entonces no hay fallo del que avisar. Comprueba una vez
  al mes que hay una copia reciente en el bucket.
- Una tabla creada por otro usuario de la base de datos hará fallar el volcado por
  falta de permisos. Concede `SELECT` a `backup_reader`.

## Abrir una copia

Descarga el fichero desde la consola de S3, carpeta `db/`, y guarda la clave
privada en `acs-backup-key.txt` mientras dure la operación:

```bash
age -d -i acs-backup-key.txt -o acs.dump acs-<FECHA>.dump.age
```

Sigue con «Restaurar desde un volcado» en `docs/ENVIRONMENTS.md`. Al terminar,
borra la clave y el volcado: contiene datos personales.
