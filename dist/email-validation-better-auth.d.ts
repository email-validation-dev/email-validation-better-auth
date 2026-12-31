/**
 * email-validation.org for Better Auth: stop sign-ups with bad email addresses. One file; copy it into your app and
 * add `emailValidation({ apiKey: process.env.EV_API_KEY })` to the `plugins` of your **server** `betterAuth({ ... })`
 * config. There is no client plugin: the API key stays on your server.
 *
 * Two pieces, both added by the one plugin (what each covers per sign-in method:
 * https://email-validation.org/docs/guides/better-auth/#how-it-works):
 *
 * - A `user.create.before` database hook (added through the plugin's `init()`). Better Auth runs it before it writes
 *   any new user row: email and password sign-up, a new user's magic link or email OTP sign-in, a first social or
 *   generic OAuth sign-in, and users created by plugins or your own server code. It never runs for a returning user
 *   (no row is created), so a returning user is never stopped by it.
 * - A request hook on `POST /sign-in/magic-link` and `POST /email-otp/send-verification-otp` (type `sign-in`): it
 *   checks the address before Better Auth sends the link or code, so no mail goes to a bad address. It looks the
 *   address up first and lets a returning user (one with an account) through unchecked.
 *
 * A stopped sign-up gets Better Auth's `APIError` `BAD_REQUEST` with code `EMAIL_ADDRESS_NOT_ACCEPTED`: a JSON error
 * for email and password, magic link sending and email OTP, a redirect to your error URL with
 * `?error=EMAIL_ADDRESS_NOT_ACCEPTED` for OAuth callbacks and magic link verification.
 *
 * Fails open: no key, a timeout, a network error, a rate limit, no credits or any error answer lets the sign-up
 * through. Only a definite answer whose status is in `stop`, or whose action is `remove` with `stopOnRemove` on, stops
 * it. Our API key goes only to our API; redirects are never followed; nothing here logs an address or the key.
 */
import type { BetterAuthPlugin } from 'better-auth';
export declare const VERSION = "1.1.3";
export declare const USER_AGENT = "email-validation-better-auth/1.1.3";
export declare const PLUGIN_ID = "email-validation";
/** Our API's two hosts: `eu` has addresses validated in the EU and their results stored there (same keys and credits). */
export declare const API_ORIGINS: Readonly<{
    us: "https://api.email-validation.org";
    eu: "https://api-eu.email-validation.org";
}>;
/** The five statuses an answer can have. */
export declare const STATUSES: readonly ["valid", "invalid", "catch_all", "unknown", "disposable"];
export type Status = (typeof STATUSES)[number];
/**
 * What an answer says to do with the address. A `valid` answer can say `remove`: a known spam trap or complainer takes
 * mail, and mailing it hurts you.
 */
export declare const ACTIONS: readonly ["send", "send_with_caution", "remove", "retry_later"];
export type Action = (typeof ACTIONS)[number];
/**
 * The statuses you may stop. A `valid` answer passes, unless it is marked disposable and `disposable` is
 * stopped, or its action is `remove` and `stopOnRemove` is on.
 */
export declare const STOPPABLE: readonly ["invalid", "disposable", "catch_all", "unknown"];
export type StoppableStatus = (typeof STOPPABLE)[number];
/**
 * `unknown` answers that mean our side ran out of time or failed: they never stop a sign-up, even with `unknown`
 * in `stop` (a slow or failing API lets the sign-up through).
 */
export declare const NEVER_STOP_REASONS: readonly ["timeout", "internal_error"];
export declare const DEFAULTS: Readonly<{
    stop: readonly ["invalid", "disposable"];
    /**
     * How long a check may take before the sign-up goes through unchecked: a little over the API's own 5-second limit,
     * so a check that needs longer comes back as a free `unknown` first.
     */
    timeoutMs: 6000;
    message: "Please sign up with another email address.";
}>;
/** The API's shortest check time, in seconds: a check that needs longer ends as a free `unknown`. */
export declare const SERVER_TIMEOUT_S = 5;
/** The `code` of the error a stopped sign-up gets (and the `error` query value of an OAuth or magic link redirect). */
export declare const ERROR_CODE = "EMAIL_ADDRESS_NOT_ACCEPTED";
/**
 * How long a definite answer is reused for the same address on the same server instance (milliseconds), so a magic
 * link or code checked when it was sent is not paid for again when it is used. Better Auth's links and codes last 5
 * minutes by default.
 */
export declare const REUSE_MS: number;
/**
 * What `emailValidation()` returns: Better Auth's own `BetterAuthPlugin` type, with this plugin's id and error code, so
 * the types an app sees come from its own Better Auth.
 */
export type EmailValidationPlugin = BetterAuthPlugin & {
    id: typeof PLUGIN_ID;
    $ERROR_CODES: {
        [ERROR_CODE]: {
            code: typeof ERROR_CODE;
            message: string;
        };
    };
};
/** The endpoints the request hook checks before Better Auth sends a link or a code. */
export declare const SEND_PATHS: readonly ["/sign-in/magic-link", "/email-otp/send-verification-otp"];
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;
/** How a user is being created, read from the endpoint Better Auth is running. */
export type SignupMethod = 'email-password' | 'magic-link' | 'email-otp' | 'oauth' | 'anonymous' | 'phone-number' | 'siwe' | 'other';
/**
 * Methods skipped by default: their users' addresses are usually made up by Better Auth (anonymous users, phone number
 * sign-ups' `getTempEmail`, wallet sign-ins), not addresses a person typed.
 */
export declare const SKIPPED_BY_DEFAULT: readonly ["anonymous", "phone-number", "siwe"];
export interface Decision {
    /** False only when a definite answer's status is one you stop, or its action is `remove` with `stopOnRemove`. */
    allow: boolean;
    /** The answer's status, or null when there was no answer (then `error` says why). */
    status: Status | null;
    /** The answer's action, or null when it had none we know (then `stopOnRemove` does not stop it). */
    action: Action | null;
    reason: string | null;
    /** A suggested correction for a typo, e.g. `name@gmail.com`, or null. */
    didYouMean: string | null;
    /** Why there is no answer: `missing_key`, `not_an_address`, `timeout`, `connection_error`, or the API's error code. */
    error: string | null;
    requestId: string | null;
}
export interface CheckResult {
    method: SignupMethod;
    /** Better Auth's endpoint path, e.g. `/sign-up/email` or `/callback/:id`; null outside a request. */
    path: string | null;
    /** `allowed`, `stopped`, or `unchecked` (no answer: the sign-up went through). */
    outcome: 'allowed' | 'stopped' | 'unchecked';
    /** `create` (the database hook) or `send` (before a magic link or code is sent). */
    stage: 'create' | 'send';
    /** Our answer, without the did-you-mean correction (it holds most of the address): only whether there was one. */
    decision: Omit<Decision, 'didYouMean'> & {
        hasSuggestion: boolean;
    };
}
export interface SkipInfo {
    method: SignupMethod;
    path: string | null;
    /** The fields Better Auth is about to write (database hook), or `{ email }` (before sending). */
    user: Record<string, unknown>;
}
export interface EmailValidationOptions {
    /** Your email-validation.org API key (permission "Validate addresses"). Server-side only. */
    apiKey: string | undefined;
    /** `us` (default) or `eu`. */
    region?: 'us' | 'eu';
    /** The statuses that stop a sign-up (default `invalid`, `disposable`). */
    stop?: readonly StoppableStatus[];
    /**
     * Also stop every address whose answer has the action `remove`, whatever its status and whatever `stop` lists: a known
     * spam trap or complainer comes back as `valid` with `remove`, and a `disposable` address has `remove` too. Default
     * false (only `stop` decides); turn it on in a new set-up. An `unknown`, or an answer without an action we know, is
     * never stopped by it.
     */
    stopOnRemove?: boolean | string | null;
    /** Milliseconds before the sign-up goes through unchecked (default 6000). */
    timeoutMs?: number;
    /** The message a stopped sign-up gets (default "Please sign up with another email address."). */
    message?: string;
    /**
     * Check magic link and email OTP sign-ups before the link or code is sent (default true). Off: they are checked
     * only when the new user is created, after the mail went out.
     */
    checkBeforeSending?: boolean;
    /**
     * Return true to let a sign-up through unchecked (no credit used). Default: `SKIPPED_BY_DEFAULT` (anonymous users,
     * phone number and wallet sign-ups, whose addresses are usually made up). Your function replaces the default.
     * It is awaited before the check, so keep it quick.
     */
    skip?: (info: SkipInfo) => boolean | Promise<boolean>;
    /** Called once per check (never with the address). Not awaited: it cannot hold up a sign-up; errors are ignored. */
    onResult?: (result: CheckResult) => void | Promise<void>;
    /** For tests and proxies; default: the global fetch. */
    fetch?: FetchFn;
}
/** Whether a value is worth a check: something@domain.tld with no spaces (anything else is never sent). */
export declare function looksLikeAddress(value: unknown): value is string;
/**
 * A checker for one configuration (options are checked once, here). Never rejects. For your own server code; the
 * plugin uses the same check.
 */
export declare function createEmailCheck(options: EmailValidationOptions): (email: string) => Promise<Decision>;
/** Which sign-in method an endpoint path belongs to. */
export declare function methodOf(path: string | null | undefined): SignupMethod;
/**
 * The Better Auth plugin. Add it to your server config only:
 *
 * ```ts
 * import { betterAuth } from 'better-auth';
 * import { emailValidation } from './email-validation-better-auth';
 *
 * export const auth = betterAuth({
 *   // ...
 *   plugins: [emailValidation({ apiKey: process.env.EV_API_KEY })],
 * });
 * ```
 */
export declare function emailValidation(options: EmailValidationOptions): EmailValidationPlugin;
