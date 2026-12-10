# Poner el servidor de Kalk en internet (Cloudflare)

Guía para vos, paso a paso. Nada de esto lo puede hacer un agente: son tus cuentas. Todo es gratis salvo el dominio. Los
nombres de los menús de Cloudflare cambian seguido: si algo no aparece igual, buscalo por el nombre en negrita.

Cuando termines los pasos 1 a 4, el servidor se despliega solo con cada merge a `main`. El paso 5 (dominio) hace falta
recién para mandar emails de verdad; mientras tanto podés probar con el **modo prueba**.

## 1 · Crear la cuenta de Cloudflare

1. Entrá a <https://dash.cloudflare.com/sign-up> y creá la cuenta con tu email. Plan **Free**.
2. Confirmá el email que te mandan.
3. En el panel, a la derecha de la pantalla de inicio (o en **Workers & Pages → Overview**), copiá el **Account ID**. Lo vas
   a usar en el paso 4.
4. Elegí el subdominio de workers.dev (sin él no se puede publicar el servidor): abrí
   `https://dash.cloudflare.com/<Account ID>/workers/onboarding` o **Workers & Pages → Subdomain**. El de Kalk es
   `kalk-putallaz.workers.dev`: el servidor de pruebas queda en `https://kalk-api-test.kalk-putallaz.workers.dev`.

## 2 · Crear la base de datos (D1)

1. En el panel: **Storage & Databases → D1 SQL Database → Create database**.
2. Creá dos: `kalk-test` (el entorno de pruebas, el que usás primero) y `kalk-prod` (producción). Ubicación: dejá la
   automática.
3. Abrí cada base y copiá su **Database ID**.
4. Pasale los dos ids y tu email al orquestador (o editalos vos) en `apps/api/wrangler.jsonc`: `<D1_DATABASE_ID_TEST>`,
   `<D1_DATABASE_ID_PROD>` y `<OWNER_EMAIL>` (el email que recibe el código en modo prueba). No son secretos.

## 3 · Crear un token de API con los permisos justos

1. Arriba a la derecha: tu perfil → **My Profile → API Tokens → Create Token → Create Custom Token**.
2. Nombre: `kalk-github-deploy`.
3. Permisos (solo estos):
   - **Account → Workers Scripts → Edit**
   - **Account → D1 → Edit**
4. **Account Resources:** Include → tu cuenta. **Zone Resources:** ninguno.
5. **Continue to summary → Create Token** y copiá el token. Se ve una sola vez.

## 4 · Cargar los secretos en GitHub

En el repo: **Settings → Secrets and variables → Actions → New repository secret**:

| Nombre                  | Valor                                                                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | el token del paso 3                                                                                                                                                                                                 |
| `CLOUDFLARE_ACCOUNT_ID` | el Account ID del paso 1                                                                                                                                                                                            |
| `AUTH_SECRET`           | una clave larga al azar: generá una contraseña de 40 caracteres con el generador de contraseñas del iPhone o de tu gestor de contraseñas, y pegala acá. Firma los códigos y las sesiones; no la tenés que recordar. |

Con los tres cargados (y los ids del paso 2 en el repo), el workflow **Deploy API** se activa solo: en cada merge a `main`
aplica las migraciones de la base y publica el servidor en el entorno de **pruebas**. Producción se publica a mano:
**Actions → Deploy API → Run workflow → production**. Si falta algo, el workflow termina en verde sin hacer nada y lo
dice en el resumen.

## 5 · El dominio y los emails

**Sin dominio (para probar ya, en Expo Go):** el entorno `test` usa el **modo prueba**: para los emails de la lista
`TEST_EMAILS` (empieza con el tuyo), el código aparece en la app con una marca de "modo prueba", sin mandar ningún email.
En producción esto es imposible: el servidor no arranca así.

**Con dominio (antes de la beta):**

1. Comprá el dominio en Cloudflare (**Domain Registration → Register Domains**). Recomendado: `getkalk.app`.
2. Activá el envío de emails en ese dominio (**Email → Email Routing**, y **Email Sending** si aparece). Cloudflare agrega
   solo los registros DNS que necesita.
3. Elegí el remitente (por ejemplo `codigo@getkalk.app`) y pasáselo al orquestador: va en la variable `EMAIL_FROM`.

**Para que los códigos salgan gratis en el plan Free:** verificá el email de cada tester en **Email → Email Routing →
Destination addresses → Add destination address**. A cada tester le llega un email de Cloudflare con un link: tiene que
tocarlo una vez. Sin verificar, mandar a cualquier email requiere el plan Workers Paid (USD 5 por mes).

## Qué no tenés que hacer

- No subas ningún token ni secreto al repo: van solo en GitHub y en `wrangler secret`.
- No hace falta tocar nada más del código: el orquestador conecta la app en la etapa 2.
