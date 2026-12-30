# email-validation.org for Better Auth

Stops sign-ups with bad email addresses in an app that uses [Better Auth](https://www.better-auth.com). It is a Better
Auth server plugin. It checks a new user's address with our API, and when the status is one you chose to stop (default
`invalid` and `disposable`), or the action is `remove` and `stopOnRemove` is on, Better Auth refuses the sign-up.
Returning users are never checked. If our API is slow or down, the sign-up goes through.

The package `@email-validation/better-auth` (ESM with its TypeScript types) has no dependencies of its own: it
imports only `better-auth` (a type) and `better-auth/api`, which your app already has (peer dependency
`better-auth` `~1.7.25`: it was written against Better Auth **1.7.25** and also run against 1.7.29). It runs wherever
your Better Auth server runs: Next.js, Nuxt, SvelteKit, Remix, Hono, Express, Bun, Deno, Cloudflare Workers, and
Node from version 22 (`engines` `>=22`: the package is JavaScript; the single `.ts` file of step 2 runs as it is on
Node 22.18 or later, and on earlier Node 22 through a TypeScript build step).

## How it stops a sign-up

Better Auth has no separate "sign-up" event. It has a **database hook**, `user.create.before`, that it runs before
it writes any new user row, and plugins can add one through `init()`. Better Auth runs a plugin's database hooks
before your app's own. When the hook throws Better Auth's `APIError`, the user is not created. The plugin uses two of
Better Auth's documented hooks:

| Piece | When Better Auth runs it | What it does |
|---|---|---|
| `user.create.before` database hook | Before every new user row, from any endpoint or plugin | Checks the address and throws `APIError` `BAD_REQUEST`, code `EMAIL_ADDRESS_NOT_ACCEPTED`, when it is stopped. No user row is written. |
| `hooks.before` request hook on `POST /sign-in/magic-link` and `POST /email-otp/send-verification-otp` (type `sign-in`) | Before Better Auth sends a magic link or a sign-in code | Looks the address up. Returning users are let through unchecked. A new address is checked and refused before any mail goes out. |

### Per sign-in method

| Method | Covered | What the user sees when stopped | New or returning |
|---|---|---|---|
| **Email and password** (`/sign-up/email`) | Yes | A `400` JSON error with `code: "EMAIL_ADDRESS_NOT_ACCEPTED"` and your message. With `requireEmailVerification`, no verification mail is sent either. | Only sign-up creates a user. Sign-in (`/sign-in/email`) is never checked. |
| **Magic link** (`magicLink` plugin) | Yes, before the link is sent | A `400` JSON error from `signIn.magicLink()`, and no mail. With `checkBeforeSending: false`, the check runs when the link is opened instead, and Better Auth redirects to your `errorCallbackURL` (or `callbackURL`) with `?error=EMAIL_ADDRESS_NOT_ACCEPTED`. | Before sending, the plugin looks the address up (`findUserByEmail`). An existing user is not checked. At verification, Better Auth creates a user only when none exists. |
| **Email OTP** (`emailOTP` plugin) | Yes, before the sign-in code is sent | A `400` JSON error from `emailOtp.sendVerificationOtp({ type: 'sign-in' })`, and no mail. With `checkBeforeSending: false`, `signIn.emailOtp()` gets the `400` instead. Codes of type `email-verification` and `forget-password` are never checked. | Same lookup as magic link. Better Auth creates a user only at `/sign-in/email-otp` when none exists. |
| **Social and generic OAuth** (`/callback/:id`, which the generic OAuth plugin uses too) | Yes, on the first sign-in | Better Auth redirects to the `errorCallbackURL` you gave `signIn.social()` (or your `onAPIError.errorURL`, or `/api/auth/error`) with `?error=EMAIL_ADDRESS_NOT_ACCEPTED&error_description=<your message>`. No user and no account are created. | A returning user, or an existing user linking a new provider, creates no user row, so is never checked. The check cannot run before the provider's consent screen: Better Auth only learns the address in the callback. |
| **ID token sign-in and One Tap** (`/sign-in/social` with `idToken`, `/one-tap/callback`) | Yes, on the first sign-in (the database hook runs for every new user) | A `400` JSON error. This form was read from Better Auth's source; it was not run against the real library. | As for OAuth. |
| **Admin plugin** (`/admin/create-user`) and your own server code | Yes | A `400` `APIError` thrown to the caller. | Creation only. |
| **Anonymous, phone number, Sign-In with Ethereum** | Skipped by default | — | Their addresses are usually made up by Better Auth. Pass your own `skip` to check them. |

**Not covered:** a user changing their address later (`/change-email`), and anything that writes user rows directly
to the database without going through Better Auth. If a `before` hook runs more than once for one sign-up (a
retried database transaction), the plugin reuses its first definite answer (below), so it is usually not charged again.

**With `disableSignUp`.** When the magic link or email OTP plugin has `disableSignUp: true`, no new user can come of
a link or code, so nothing is checked before sending.

**How it tells a new user from a returning one.** The database hook runs only when Better Auth is about to create a
user, so whoever reaches it is new by Better Auth's own definition. The request hook before a magic link or code is
sent asks Better Auth's internal adapter (`findUserByEmail`). If that lookup fails, nothing is checked at that step
and the database hook checks the new user when the link or code is used. A user who existed before you added the
plugin is never checked.

**Fails open.** No API key, a timeout (`timeoutMs`, default 6000 ms, which covers the whole exchange: connect, answer
and body), a network error, a redirect, a `429`, `401`, `402` (no credits), `5xx` or any other error answer lets the
sign-up through. There is no retry. Only a definite answer stops it: one whose status is in `stop`, or, when
`disposable` is in `stop`, one our API flags `disposable: true` (it keeps `invalid` or `unknown` as the status of some
addresses on disposable domains). `valid` is not stopped, except an answer marked `disposable: true` when `disposable`
is in `stop`, or one whose action is `remove` when `stopOnRemove` is on. An `unknown` whose reason is `timeout` or
`internal_error` (our side ran out of time or failed) never stops a sign-up.

**Credits.** Each check uses one credit (`unknown` results, malformed addresses and sandbox addresses are free). A
magic link or code checked when it is sent is not paid for again when it is used: definite answers are kept in
memory for 15 minutes per server instance, keyed by a SHA-256 hash of the address (the address itself is not kept,
nor our typo correction). An `unknown` that means our side timed out or failed is not kept.
On serverless hosts the second step may reach another instance and check again, so a sign-up can cost up to 2
credits. Every magic link or sign-in code request for an address with no account uses a credit, so keep Better
Auth's rate limiting on for those endpoints.

**Privacy.** The plugin writes a log line only when no address is checked (at most one an hour from each running
instance), never the address or the key. `onResult` gets the method, path, outcome and our answer's status, reason and
request id, and `hasSuggestion` (whether we suggested a typo correction), never the address, the correction (it holds
most of the address) or the key. Our API key is sent only to our API, redirects are never followed, and there is no
client plugin: the key never reaches the browser bundle.

**Account enumeration.** Because returning users are never checked, an address with an account answers a little
faster than one without, and only an address without an account can get our `400`. On `/sign-in/magic-link` and
`/email-otp/send-verification-otp`, which Better Auth otherwise answers the same for every address, that tells a
caller whether an address has an account. `checkBeforeSending: false` removes it there (the check then runs when the
link or code is used), and Better Auth's rate limiting slows anyone probing. `/sign-up/email` already tells
existing addresses apart unless you hide duplicates; with the plugin, a stopped new address is still told apart.

**Database transactions.** For OAuth, ID token and One Tap sign-ins, the admin plugin and SIWE, Better Auth creates
the user inside a database transaction, so the check (up to `timeoutMs`) runs while it is open. On SQLite with one
connection, other queries wait for it. Lower `timeoutMs` if that matters to you.

## Set up

1. Dashboard → API keys: create a key with the permission **Validate addresses** and give it a daily credit cap.
   Put it in your server's environment as `EV_API_KEY`. Never in browser code, a `NEXT_PUBLIC_`, `VITE_` or
   `PUBLIC_` variable.
2. Install the package in your app:

   ```bash
   npm install @email-validation/better-auth
   ```

   (or `pnpm add`, `yarn add`, `bun add`). Without a package manager, the same code is one TypeScript file:
   https://email-validation.org/downloads/better-auth/email-validation-better-auth.ts, which you put next to your
   Better Auth config and import by its path instead.
3. Add the plugin to your **server** config (`auth.ts`), not to `createAuthClient()`:

   ```ts
   import { betterAuth } from 'better-auth';
   import { emailValidation } from '@email-validation/better-auth';

   export const auth = betterAuth({
     // ...your database, emailAndPassword, socialProviders, plugins...
     plugins: [
       emailValidation({
         apiKey: process.env.EV_API_KEY,
         stopOnRemove: true, // also stop known spam traps
         // region: 'eu',                    // validate addresses in the EU, results stored there
         // stop: ['invalid', 'disposable'], // the default; add 'catch_all' or 'unknown' to stop those too
         // message: 'Please sign up with another email address.',
       }),
       // magicLink({ ... }), emailOTP({ ... }), ...
     ],
   });
   ```

   The plugin needs no database tables, so there is no migration to run.
4. Show the error. On the client, a stopped sign-up comes back as an error whose `code` is
   `EMAIL_ADDRESS_NOT_ACCEPTED`:

   ```ts
   const { error } = await authClient.signUp.email({ email, password, name });
   if (error?.code === 'EMAIL_ADDRESS_NOT_ACCEPTED') setMessage(error.message);
   ```

   For OAuth, read `error` from the query string of the page you passed as `errorCallbackURL`.
5. Test with sandbox addresses (free, and they always give the same answer): an address at
   `sandbox.email-validation.org` whose local part is the reason you want, e.g. `disposable@sandbox.email-validation.org`
   or `no_mailbox@sandbox.email-validation.org`. Sign up with email and password, or call your server's
   `auth.api.signUpEmail()`. Use only one the plugin refuses: one that passes creates the user, and a verification
   or welcome mail to it would bounce. Do not use them for magic link or OTP tests that would really send a mail:
   sandbox addresses receive no mail.

## Options

| Option | Default | What it does |
|---|---|---|
| `apiKey` | required | Our API key (surrounding whitespace is trimmed). Missing: nothing is checked and every sign-up goes through. |
| `region` | `us` | `eu` validates addresses in the EU and stores their results there (`https://api-eu.email-validation.org`, same keys and credits) |
| `stop` | `['invalid', 'disposable']` | Statuses that stop a sign-up: any of `invalid`, `disposable`, `catch_all`, `unknown` |
| `stopOnRemove` | `false` | `true` also stops every address our API answers with the action `remove`, whatever its status and whatever `stop` lists (an empty list too): a known spam trap or complainer is `valid` with `remove`, and a `disposable` address has `remove` too. Left out: off, so an update alone stops no other sign-up. An `unknown` or an answer without an action is never stopped by it. Anything but true or false (also as text) throws a `TypeError` when the plugin is created. |
| `timeoutMs` | `6000` | How long to wait for an answer before the sign-up goes through. Below about 6000, a slow check is given up on while our API may still finish it (whole milliseconds, at most 60000). |
| `message` | `Please sign up with another email address.` | The error message a stopped sign-up gets (also `error_description` on an OAuth redirect) |
| `checkBeforeSending` | `true` | Check magic link and email OTP sign-ups before the link or code is sent. Off: they are checked when the new user is created, after the mail went out. |
| `skip` | skips `anonymous`, `phone-number`, `siwe` | `({ method, path, user }) => boolean`: return `true` to let a sign-up through unchecked. Yours replaces the default. It is awaited before the check, so keep it quick. If it throws, the address is checked. |
| `onResult` | none | Called once per check with `{ method, path, outcome, stage, decision }` (never the address, nor our typo correction). Not awaited, so it cannot hold up a sign-up; errors it throws are ignored. |

A JSON stop also carries `didYouMean` in the error body when our API suggests a correction for a typo (not on OAuth
redirects, so the address never goes into a URL; not when the answer was reused, since the correction is not kept). A `stop` value outside those four, an unknown `region`, or a
`timeoutMs` that is not a whole number of milliseconds from 1 to 60000 throws a `TypeError` when the plugin is created.

`createEmailCheck(options)` gives you the same check for your own server code (it never throws and returns
`{ allow, status, action, reason, didYouMean, error, requestId }`).

## Licence

MIT: see [LICENSE](LICENSE) (copyright Email Validation LLC).
