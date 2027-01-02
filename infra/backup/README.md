# Copia nocturna de la base de datos

Cada noche, entre la 01:00 y las 02:00 UTC, Vercel llama a
`/api/cron/launch-backup` y la aplicación pide a GitHub que ejecute
`.github/workflows/nightly-backup.yml`. Así la copia sale siempre antes de la
purga de la papelera (03:00 UTC). El workflow tiene además su propio horario en
GitHub, solo como segunda oportunidad: puede llegar horas tarde o no llegar. Lo
normal es que haya dos copias al día.

El workflow ejecuta `scripts/backup/nightly-dump.sh`, que:

1. vuelca producción con un usuario que solo puede leer;
2. restaura el volcado en una base temporal y comprueba que tiene datos;
3. lo cifra con una clave pública (`age`);
4. lo sube a un bucket privado de S3, donde se guarda 35 días.

Si falla cualquier paso, no se sube nada y el trabajo termina en error.

El repositorio es público, y también los registros de sus trabajos. Por eso el
script no muestra servidores, recuentos ni mensajes de error completos, y los
volcados no se guardan nunca como *artifacts*. No cubre las fotos.

## Puesta en marcha

Hasta el paso 4 las ejecuciones programadas de GitHub se omiten, y hasta el paso 5
Vercel no lanza ninguna.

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

**5. Lanzamiento desde Vercel.** La aplicación necesita un token de GitHub que
solo pueda lanzar tareas de este repositorio:

1. En GitHub, *Settings* → *Developer settings* → *Fine-grained tokens* →
   *Generate new token*. Elige *Only select repositories* → `acs_webapp` y, en
   *Repository permissions*, **Actions: Read and write**. Ningún otro permiso.
2. Guárdalo en Vercel, solo para producción. El comando lo pide sin mostrarlo en
   el historial:

   ```bash
   npx vercel env add BACKUP_DISPATCH_TOKEN production --sensitive
   ```

3. Vuelve a desplegar: Vercel no aplica una variable nueva a lo ya desplegado.

Si el token caduca, la copia desde Vercel deja de salir y solo queda la de GitHub.
Apunta la fecha y repite estos pasos antes. El endpoint necesita también
`CRON_SECRET`.

## Vigilancia

- Si Vercel no consigue lanzar la copia, `/api/cron/launch-backup` responde 502 y
  el motivo queda en los registros de Vercel. Nadie recibe un aviso.
- Una copia lanzada por Vercel aparece en *Actions* como `workflow_dispatch`; una
  del horario de GitHub, como `schedule`.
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
