# Changelog

All notable changes to `@email-validation/better-auth`. Semantic Versioning.

## [1.1.3] - 2026-12-31

- A few types are written on fewer lines. The code is the same: nothing to do if you have 1.1.2.

## [1.1.2] - 2026-12-30

- The README says that a sign-up handled twice is usually not charged again, no longer that it never is. Only the version
  number changes in the code.

## [1.1.1] - 2026-12-24

- Your server's log now says when addresses are not checked because of the API key or the credits, at most once an hour.

## [1.1.0] - 2026-12-23

- New option `stopOnRemove`: `true` also stops every address our API answers with the action `remove`, whatever
  its status and whatever `stop` lists. A known spam trap or complainer comes back as `valid` with `remove`, so the list
  alone lets it pass. A `disposable` address has `remove` too. Left out, or `null`, it is off: an update alone stops no
  other sign-up. The set-up in the guide has it on.
- An `unknown`, an answer without an action or with one we do not know, and a check that could not be made are never
  stopped by it.
- A value that is not true or false (also as text) throws a `TypeError` when the plugin is created, like a wrong `stop`.
  `createEmailCheck(options)` throws at once too.
- Our answer in `onResult` (`decision`) has one more field, `action` (`send`, `send_with_caution`, `remove`,
  `retry_later`, or null), also with the option off: if you save the whole answer in a table with fixed columns, add the
  column (it can be null) before you take this version.
- The error code and the message are the same for every stopped address, so they never say why. Returning users are
  never checked.
- Replace the file first, then set `stopOnRemove`: an earlier version ignores the option.

## [1.0.0] - 2026-12-08

First version.

- The npm package `@email-validation/better-auth`: ESM JavaScript with its TypeScript types, no dependencies,
  `better-auth` `~1.7.25` as a peer dependency. `emailValidation()` returns `EmailValidationPlugin`, Better Auth's
  own `BetterAuthPlugin` type with this plugin's id and error code.
- Requirements: Node 22 or later (`engines.node` `>=22`): Node 20 reached its end of life on 2026-04-30 (nodejs.org
  release schedule).
- `emailValidation()`: a Better Auth server plugin (written against Better Auth 1.7.25). Its `init()` adds a
  `user.create.before` database hook, which Better Auth runs before every new user row (email and password, a new
  user's magic link or email OTP sign-in, a first OAuth, ID token or One Tap sign-in, the admin plugin, server code),
  and never for a returning user. A stopped address gets `APIError` `BAD_REQUEST` with code
  `EMAIL_ADDRESS_NOT_ACCEPTED`: a JSON error, or a redirect with `?error=EMAIL_ADDRESS_NOT_ACCEPTED` from the OAuth
  callback and magic link verification.
- A `hooks.before` request hook on `/sign-in/magic-link` and `/email-otp/send-verification-otp` (type `sign-in`)
  refuses a new bad address before the link or code is sent; an address with an account is let through unchecked
  (`checkBeforeSending`, default on). A definite answer is reused for 15 minutes per instance (keyed by a SHA-256
  hash), so the link or code is not paid for twice.
- Stop list: any of `invalid`, `disposable`, `catch_all`, `unknown`; default `invalid` and `disposable`. An `unknown`
  with reason `timeout` or `internal_error` never stops a sign-up. US and EU hosts. `skip` (default: anonymous,
  phone number and SIWE sign-ups), `message`, `onResult` (never the address nor our typo correction; not awaited).
  An answer flagged `disposable` is stopped when `disposable` is in `stop`. Nothing is checked before sending when
  the magic link or email OTP plugin has `disableSignUp`; an `unknown` meaning our side failed is never reused.
- Fails open: no key, a timeout (default 6000 ms for the whole exchange, no retry), a network error, a redirect or
  any error answer lets the sign-up through. Our key goes only to our API; no client plugin; nothing logs.
- `createEmailCheck()`: the same check for your own server code.
- MIT licence: `LICENSE`, `"license": "MIT"`, and the licence text at the top of the module, which is also the file
  customers download from `/downloads/better-auth/email-validation-better-auth.ts`.
