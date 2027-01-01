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

Hasta el paso 4 las ejecuciones nocturnas se omiten.

**1. Ejecuta el script** en tu terminal, desde la raíz del repositorio y con
Docker abierto:

```bash
brew install gh age
gh auth login              # solo la primera vez
./infra/backup/setup.sh
```

Enseña lo que va a crear y espera a que escribas `yes`. Crea la clave de cifrado,
el usuario `backup_reader` en producción, el bucket con un rol de AWS que solo
puede escribir, y el entorno `production-backup` de GitHub con sus secretos.
Ninguna clave se muestra en pantalla. Se puede repetir: conserva la clave de
cifrado y el bucket, y renueva la contraseña de `backup_reader`.

Necesita `.env.prod` y un perfil de AWS que pueda
crear buckets y roles. Las claves de fotos de `.env.prod` no sirven. Para elegir
perfil: `AWS_PROFILE=<perfil> ./infra/backup/setup.sh`.

**2. Guarda la clave de cifrado.** Copia el contenido completo de
`~/acs-backup-key.txt` en tu gestor de contraseñas y borra el fichero. **Sin ella
las copias no se pueden abrir.**

**3. Prueba.** Con el workflow ya en `main`: *Actions* → *Nightly backup* → *Run
workflow*. Cuando termine en verde, descarga la copia y ábrela como se explica
abajo. Hasta entonces no des la copia por buena.

**4. Activación.**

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
