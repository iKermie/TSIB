// Bundled from src/api_src/connect4.js with esbuild (includes @vercel/oidc). Edit api_src, then run vc31/bundle.sh.
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/until-aborted.js
var require_until_aborted = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/until-aborted.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var until_aborted_exports = {};
    __export(until_aborted_exports, {
      untilAborted: () => untilAborted
    });
    module2.exports = __toCommonJS(until_aborted_exports);
    function untilAborted(promise, signal) {
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(signal.reason);
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
        promise.then(
          (value) => {
            signal.removeEventListener("abort", onAbort);
            resolve(value);
          },
          (error) => {
            signal.removeEventListener("abort", onAbort);
            reject(error);
          }
        );
      });
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/version.js
var require_version = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/version.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var version_exports = {};
    __export(version_exports, {
      version: () => version
    });
    module2.exports = __toCommonJS(version_exports);
    var version = "6.0.6";
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/exchange-vercel-oidc-token.js
var require_exchange_vercel_oidc_token = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/exchange-vercel-oidc-token.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var exchange_vercel_oidc_token_exports = {};
    __export(exchange_vercel_oidc_token_exports, {
      exchangePlatformVercelOidcToken: () => exchangePlatformVercelOidcToken,
      exchangeVercelOidcToken: () => exchangeVercelOidcToken2
    });
    module2.exports = __toCommonJS(exchange_vercel_oidc_token_exports);
    var import_until_aborted = require_until_aborted();
    var import_version = require_version();
    var TokenCache = class {
      constructor(maxEntries) {
        this.maxEntries = maxEntries;
        this.entries = /* @__PURE__ */ new Map();
      }
      /**
       * Returns the entry for the key when present and unexpired, refreshing its
       * recency for LRU eviction. Expired entries are removed on access.
       */
      get(key) {
        const entry = this.entries.get(key);
        if (entry === void 0) {
          return void 0;
        }
        if (entry.expiresAt <= Date.now()) {
          this.entries.delete(key);
          return void 0;
        }
        this.entries.delete(key);
        this.entries.set(key, entry);
        return entry;
      }
      /**
       * Stores an entry under the key and evicts the least-recently-used entries
       * once the cache exceeds its size limit.
       */
      set(key, entry) {
        this.entries.delete(key);
        this.entries.set(key, entry);
        while (this.entries.size > this.maxEntries) {
          const oldest = this.entries.keys().next().value;
          if (oldest === void 0) {
            break;
          }
          this.entries.delete(oldest);
        }
      }
    };
    var MAX_CACHE_ENTRIES = 1e3;
    var tokenCache = new TokenCache(MAX_CACHE_ENTRIES);
    async function getCacheKey(source, options) {
      const input = JSON.stringify([source, options.audience, options.jti]);
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(input)
      );
      return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    var REFRESH_MARGIN_MS = 60 * 60 * 1e3;
    var REFRESH_JITTER_MS = 5 * 60 * 1e3;
    var MIN_REMAINING_MS = 5 * 60 * 1e3;
    var RATE_LIMIT_RETRIES = 3;
    var RETRY_DELAY_MS = 3500;
    var RETRY_JITTER_MS = 1500;
    var REFRESH_RETRY_DELAY_MS = 5e3;
    var MAX_REFRESH_RETRY_DELAY_MS = 3e4;
    var inFlight = /* @__PURE__ */ new Map();
    async function exchangeVercelOidcToken2(options) {
      return exchange(options, void 0, 0);
    }
    async function exchangePlatformVercelOidcToken(options) {
      return exchange(
        options,
        readPlatformToken(options.token),
        Math.max(MIN_REMAINING_MS, options.expirationBufferMs ?? 0)
      );
    }
    function readPlatformToken(token) {
      try {
        const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const { iat, nbf, exp, ...claims } = JSON.parse(atob(payload));
        if (typeof exp === "number") {
          return { claims: JSON.stringify(claims), expiresAt: exp * 1e3 };
        }
      } catch (_error) {
      }
      return void 0;
    }
    async function exchange(options, platform, minRemainingMs) {
      if (options.signal?.aborted) {
        throw options.signal.reason;
      }
      const cacheKey = await getCacheKey(
        platform === void 0 ? `token:${options.token}` : `claims:${platform.claims}`,
        options
      );
      const cached = options.skipCache ? void 0 : tokenCache.get(cacheKey);
      if (cached !== void 0) {
        if (platform === void 0 || cached.expiresAt >= platform.expiresAt) {
          return cached.token;
        }
        const now = Date.now();
        if (cached.expiresAt - now >= minRemainingMs) {
          if (now >= cached.refreshAt) {
            exchangeShared(cacheKey, options);
          }
          return cached.token;
        }
      }
      const request = exchangeShared(cacheKey, options);
      return options.signal ? (0, import_until_aborted.untilAborted)(request, options.signal) : request;
    }
    function exchangeShared(cacheKey, options) {
      let request = inFlight.get(cacheKey);
      if (request === void 0) {
        request = requestExchange(options).then(
          ({ token, expiry }) => {
            const expiresAt = (expiry ?? 0) * 1e3;
            if (expiresAt > Date.now()) {
              const refreshAt = expiresAt - REFRESH_MARGIN_MS - Math.random() * REFRESH_JITTER_MS;
              tokenCache.set(cacheKey, {
                token,
                expiresAt,
                refreshAt,
                failures: 0
              });
            }
            return token;
          },
          (error) => {
            const cached = tokenCache.get(cacheKey);
            if (cached !== void 0) {
              cached.failures += 1;
              cached.refreshAt = Date.now() + getRefreshRetryDelayMs(cached.failures);
            }
            throw error;
          }
        ).finally(() => {
          inFlight.delete(cacheKey);
        });
        request.catch(() => {
        });
        inFlight.set(cacheKey, request);
      }
      return request;
    }
    function getRefreshRetryDelayMs(failures) {
      return Math.min(
        REFRESH_RETRY_DELAY_MS * 2 ** (failures - 1),
        MAX_REFRESH_RETRY_DELAY_MS
      ) * (0.5 + Math.random());
    }
    async function requestExchange(options) {
      for (let attempt = 0; ; attempt++) {
        const response = await fetch("https://oidc.vercel.com/~token", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": `@vercel/oidc@${import_version.version}`
          },
          body: JSON.stringify({
            token: options.token,
            aud: options.audience,
            ...options.jti ? { jti: options.jti } : void 0
          })
        });
        if (response.status === 429 && attempt < RATE_LIMIT_RETRIES) {
          await response.body?.cancel().catch(() => {
          });
          const delay = RETRY_DELAY_MS + Math.random() * RETRY_JITTER_MS;
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        if (!response.ok) {
          throw new Error(
            `Failed to exchange token: ${await readErrorMessage(response)}`
          );
        }
        let data;
        try {
          data = await response.json();
        } catch (_error) {
          throw new Error("Failed to exchange token: response was not valid JSON");
        }
        if (!data || typeof data !== "object" || !("token" in data) || typeof data.token !== "string") {
          throw new Error(
            "Failed to exchange token: response did not contain a token"
          );
        }
        const expiry = "expiry" in data && typeof data.expiry === "number" ? data.expiry : void 0;
        return { token: data.token, expiry };
      }
    }
    async function readErrorMessage(response) {
      try {
        const data = await response.json();
        if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
          return data.error;
        }
      } catch (_error) {
      }
      return response.statusText || `HTTP ${response.status}`;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/get-context.js
var require_get_context = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/get-context.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var get_context_exports = {};
    __export(get_context_exports, {
      SYMBOL_FOR_REQ_CONTEXT: () => SYMBOL_FOR_REQ_CONTEXT,
      getContext: () => getContext2
    });
    module2.exports = __toCommonJS(get_context_exports);
    var SYMBOL_FOR_REQ_CONTEXT = Symbol.for("@vercel/request-context");
    function getContext2() {
      const fromSymbol = globalThis;
      return fromSymbol[SYMBOL_FOR_REQ_CONTEXT]?.get?.() ?? {};
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-sync.js
var require_get_vercel_oidc_token_sync = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-sync.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var get_vercel_oidc_token_sync_exports = {};
    __export(get_vercel_oidc_token_sync_exports, {
      getVercelOidcTokenSync: () => getVercelOidcTokenSync2
    });
    module2.exports = __toCommonJS(get_vercel_oidc_token_sync_exports);
    var import_get_context = require_get_context();
    function getVercelOidcTokenSync2() {
      const token = (0, import_get_context.getContext)().headers?.["x-vercel-oidc-token"] ?? process.env.VERCEL_OIDC_TOKEN;
      if (!token) {
        throw new Error(
          `The 'x-vercel-oidc-token' header is missing from the request.`
        );
      }
      return token;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token-error.js
var require_token_error = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token-error.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var token_error_exports = {};
    __export(token_error_exports, {
      VercelOidcTokenError: () => VercelOidcTokenError
    });
    module2.exports = __toCommonJS(token_error_exports);
    var VercelOidcTokenError = class extends Error {
      constructor(message, cause) {
        super(message);
        this.name = "VercelOidcTokenError";
        this.cause = cause;
      }
      toString() {
        if (this.cause) {
          return `${this.name}: ${this.message}: ${this.cause}`;
        }
        return `${this.name}: ${this.message}`;
      }
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/errors.js
var require_errors = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/errors.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var errors_exports = {};
    __export(errors_exports, {
      VercelCliError: () => VercelCliError2,
      assertValidCwd: () => assertValidCwd,
      getCliNotFoundMessage: () => getCliNotFoundMessage,
      toVercelCliError: () => toVercelCliError
    });
    module2.exports = __toCommonJS(errors_exports);
    var import_promises = require("node:fs/promises");
    var VercelCliError2 = class extends Error {
      constructor(options) {
        super(options.message);
        this.name = "VercelCliError";
        this.code = options.code;
        this.invocation = options.invocation;
        this.stdout = options.stdout;
        this.stderr = options.stderr;
        this.exitCode = options.exitCode;
        if (options.cause !== void 0) {
          this.cause = options.cause;
        }
      }
    };
    function getCliNotFoundMessage(diagnostics) {
      const details = [];
      const { localBinSearch } = diagnostics;
      if (localBinSearch.stopReason === "project-root-marker") {
        details.push(
          `Local bin lookup stopped at ${JSON.stringify(localBinSearch.stoppedAt)} (${JSON.stringify(localBinSearch.markerPath)}).`
        );
      } else if (localBinSearch.stopReason === "filesystem-root") {
        details.push(
          `No project root marker was found from ${JSON.stringify(localBinSearch.searchRoot)}; local bin lookup reached the filesystem root.`
        );
      }
      for (const skippedNodeModules of localBinSearch.skippedNodeModules) {
        details.push(
          `Skipped ${JSON.stringify(skippedNodeModules.directory)}: ${skippedNodeModules.reason}.`
        );
      }
      for (const skippedLocalBin of diagnostics.skippedLocalBins) {
        details.push(
          `Skipped ${JSON.stringify(skippedLocalBin.candidate)}: ${skippedLocalBin.reason}.`
        );
      }
      if (details.length === 0) {
        return "Unable to find a usable Vercel CLI installation.";
      }
      return ["Unable to find a usable Vercel CLI installation.", ...details].join(
        "\n"
      );
    }
    async function assertValidCwd(cwd) {
      try {
        if (!(await (0, import_promises.stat)(cwd)).isDirectory()) {
          throw new Error("not a directory");
        }
      } catch {
        throw new VercelCliError2({
          code: "VERCEL_CLI_INVALID_CWD",
          message: `Working directory ${JSON.stringify(cwd)} does not exist or is not a directory.`
        });
      }
    }
    function toVercelCliError(invocation, error) {
      if (typeof error === "object" && error !== null) {
        const execaError = error;
        if (execaError.code === "ENOENT") {
          return new VercelCliError2({
            code: "VERCEL_CLI_NOT_FOUND",
            message: `Unable to find Vercel CLI command ${JSON.stringify(invocation.command)}.`,
            invocation,
            cause: error
          });
        }
        if (execaError.code === "EACCES" || execaError.code === "EPERM") {
          return new VercelCliError2({
            code: "VERCEL_CLI_PERMISSION_DENIED",
            message: `Permission denied while executing Vercel CLI command ${JSON.stringify(invocation.command)}.`,
            invocation,
            cause: error
          });
        }
        if (execaError.timedOut) {
          return new VercelCliError2({
            code: "VERCEL_CLI_TIMED_OUT",
            message: `Timed out while executing Vercel CLI command ${JSON.stringify(invocation.command)}.`,
            invocation,
            stdout: execaError.stdout,
            stderr: execaError.stderr,
            cause: error
          });
        }
        if (execaError.isCanceled) {
          return new VercelCliError2({
            code: "VERCEL_CLI_CANCELED",
            message: `Canceled while executing Vercel CLI command ${JSON.stringify(invocation.command)}.`,
            invocation,
            stdout: execaError.stdout,
            stderr: execaError.stderr,
            cause: error
          });
        }
        if (execaError.signal) {
          return new VercelCliError2({
            code: "VERCEL_CLI_SIGNALED",
            message: `Vercel CLI command ${JSON.stringify(invocation.command)} exited due to signal ${execaError.signal}.`,
            invocation,
            stdout: execaError.stdout,
            stderr: execaError.stderr,
            cause: error
          });
        }
        if (typeof execaError.exitCode === "number") {
          return new VercelCliError2({
            code: "VERCEL_CLI_ERRORED",
            message: execaError.shortMessage ?? execaError.message ?? `Vercel CLI command ${JSON.stringify(invocation.command)} exited with code ${execaError.exitCode}.`,
            invocation,
            stdout: execaError.stdout,
            stderr: execaError.stderr,
            exitCode: execaError.exitCode,
            cause: error
          });
        }
      }
      return new VercelCliError2({
        code: "VERCEL_CLI_EXEC_FAILED",
        message: `Could not execute Vercel CLI command ${JSON.stringify(invocation.command)}.`,
        invocation,
        cause: error
      });
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/isexe/windows.js
var require_windows = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/isexe/windows.js"(exports2, module2) {
    module2.exports = isexe;
    isexe.sync = sync;
    var fs = require("fs");
    function checkPathExt(path, options) {
      var pathext = options.pathExt !== void 0 ? options.pathExt : process.env.PATHEXT;
      if (!pathext) {
        return true;
      }
      pathext = pathext.split(";");
      if (pathext.indexOf("") !== -1) {
        return true;
      }
      for (var i = 0; i < pathext.length; i++) {
        var p = pathext[i].toLowerCase();
        if (p && path.substr(-p.length).toLowerCase() === p) {
          return true;
        }
      }
      return false;
    }
    function checkStat(stat, path, options) {
      if (!stat.isSymbolicLink() && !stat.isFile()) {
        return false;
      }
      return checkPathExt(path, options);
    }
    function isexe(path, options, cb) {
      fs.stat(path, function(er, stat) {
        cb(er, er ? false : checkStat(stat, path, options));
      });
    }
    function sync(path, options) {
      return checkStat(fs.statSync(path), path, options);
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/isexe/mode.js
var require_mode = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/isexe/mode.js"(exports2, module2) {
    module2.exports = isexe;
    isexe.sync = sync;
    var fs = require("fs");
    function isexe(path, options, cb) {
      fs.stat(path, function(er, stat) {
        cb(er, er ? false : checkStat(stat, options));
      });
    }
    function sync(path, options) {
      return checkStat(fs.statSync(path), options);
    }
    function checkStat(stat, options) {
      return stat.isFile() && checkMode(stat, options);
    }
    function checkMode(stat, options) {
      var mod = stat.mode;
      var uid = stat.uid;
      var gid = stat.gid;
      var myUid = options.uid !== void 0 ? options.uid : process.getuid && process.getuid();
      var myGid = options.gid !== void 0 ? options.gid : process.getgid && process.getgid();
      var u = parseInt("100", 8);
      var g = parseInt("010", 8);
      var o = parseInt("001", 8);
      var ug = u | g;
      var ret = mod & o || mod & g && gid === myGid || mod & u && uid === myUid || mod & ug && myUid === 0;
      return ret;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/isexe/index.js
var require_isexe = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/isexe/index.js"(exports2, module2) {
    var fs = require("fs");
    var core;
    if (process.platform === "win32" || global.TESTING_WINDOWS) {
      core = require_windows();
    } else {
      core = require_mode();
    }
    module2.exports = isexe;
    isexe.sync = sync;
    function isexe(path, options, cb) {
      if (typeof options === "function") {
        cb = options;
        options = {};
      }
      if (!cb) {
        if (typeof Promise !== "function") {
          throw new TypeError("callback not provided");
        }
        return new Promise(function(resolve, reject) {
          isexe(path, options || {}, function(er, is) {
            if (er) {
              reject(er);
            } else {
              resolve(is);
            }
          });
        });
      }
      core(path, options || {}, function(er, is) {
        if (er) {
          if (er.code === "EACCES" || options && options.ignoreErrors) {
            er = null;
            is = false;
          }
        }
        cb(er, is);
      });
    }
    function sync(path, options) {
      try {
        return core.sync(path, options || {});
      } catch (er) {
        if (options && options.ignoreErrors || er.code === "EACCES") {
          return false;
        } else {
          throw er;
        }
      }
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/which/which.js
var require_which = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/which/which.js"(exports2, module2) {
    var isWindows = process.platform === "win32" || process.env.OSTYPE === "cygwin" || process.env.OSTYPE === "msys";
    var path = require("path");
    var COLON = isWindows ? ";" : ":";
    var isexe = require_isexe();
    var getNotFoundError = (cmd) => Object.assign(new Error(`not found: ${cmd}`), { code: "ENOENT" });
    var getPathInfo = (cmd, opt) => {
      const colon = opt.colon || COLON;
      const pathEnv = cmd.match(/\//) || isWindows && cmd.match(/\\/) ? [""] : [
        // windows always checks the cwd first
        ...isWindows ? [process.cwd()] : [],
        ...(opt.path || process.env.PATH || /* istanbul ignore next: very unusual */
        "").split(colon)
      ];
      const pathExtExe = isWindows ? opt.pathExt || process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM" : "";
      const pathExt = isWindows ? pathExtExe.split(colon) : [""];
      if (isWindows) {
        if (cmd.indexOf(".") !== -1 && pathExt[0] !== "")
          pathExt.unshift("");
      }
      return {
        pathEnv,
        pathExt,
        pathExtExe
      };
    };
    var which = (cmd, opt, cb) => {
      if (typeof opt === "function") {
        cb = opt;
        opt = {};
      }
      if (!opt)
        opt = {};
      const { pathEnv, pathExt, pathExtExe } = getPathInfo(cmd, opt);
      const found = [];
      const step = (i) => new Promise((resolve, reject) => {
        if (i === pathEnv.length)
          return opt.all && found.length ? resolve(found) : reject(getNotFoundError(cmd));
        const ppRaw = pathEnv[i];
        const pathPart = /^".*"$/.test(ppRaw) ? ppRaw.slice(1, -1) : ppRaw;
        const pCmd = path.join(pathPart, cmd);
        const p = !pathPart && /^\.[\\\/]/.test(cmd) ? cmd.slice(0, 2) + pCmd : pCmd;
        resolve(subStep(p, i, 0));
      });
      const subStep = (p, i, ii) => new Promise((resolve, reject) => {
        if (ii === pathExt.length)
          return resolve(step(i + 1));
        const ext = pathExt[ii];
        isexe(p + ext, { pathExt: pathExtExe }, (er, is) => {
          if (!er && is) {
            if (opt.all)
              found.push(p + ext);
            else
              return resolve(p + ext);
          }
          return resolve(subStep(p, i, ii + 1));
        });
      });
      return cb ? step(0).then((res) => cb(null, res), cb) : step(0);
    };
    var whichSync = (cmd, opt) => {
      opt = opt || {};
      const { pathEnv, pathExt, pathExtExe } = getPathInfo(cmd, opt);
      const found = [];
      for (let i = 0; i < pathEnv.length; i++) {
        const ppRaw = pathEnv[i];
        const pathPart = /^".*"$/.test(ppRaw) ? ppRaw.slice(1, -1) : ppRaw;
        const pCmd = path.join(pathPart, cmd);
        const p = !pathPart && /^\.[\\\/]/.test(cmd) ? cmd.slice(0, 2) + pCmd : pCmd;
        for (let j = 0; j < pathExt.length; j++) {
          const cur = p + pathExt[j];
          try {
            const is = isexe.sync(cur, { pathExt: pathExtExe });
            if (is) {
              if (opt.all)
                found.push(cur);
              else
                return cur;
            }
          } catch (ex) {
          }
        }
      }
      if (opt.all && found.length)
        return found;
      if (opt.nothrow)
        return null;
      throw getNotFoundError(cmd);
    };
    module2.exports = which;
    which.sync = whichSync;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/path-key/index.js
var require_path_key = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/path-key/index.js"(exports2, module2) {
    "use strict";
    var pathKey = (options = {}) => {
      const environment2 = options.env || process.env;
      const platform = options.platform || process.platform;
      if (platform !== "win32") {
        return "PATH";
      }
      return Object.keys(environment2).reverse().find((key) => key.toUpperCase() === "PATH") || "Path";
    };
    module2.exports = pathKey;
    module2.exports.default = pathKey;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/util/resolveCommand.js
var require_resolveCommand = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/util/resolveCommand.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var which = require_which();
    var getPathKey = require_path_key();
    function getPathExt(env) {
      const key = Object.keys(env).find((name) => name.toUpperCase() === "PATHEXT");
      return key ? env[key] : void 0;
    }
    function resolveCommandAttempt(parsed, withoutPathExt) {
      const env = parsed.options.env || process.env;
      const cwd = process.cwd();
      const hasCustomCwd = parsed.options.cwd != null;
      const shouldSwitchCwd = hasCustomCwd && process.chdir !== void 0 && !process.chdir.disabled;
      if (shouldSwitchCwd) {
        try {
          process.chdir(parsed.options.cwd);
        } catch (err) {
        }
      }
      let resolved;
      try {
        resolved = which.sync(parsed.command, {
          path: env[getPathKey({ env })],
          pathExt: withoutPathExt ? path.delimiter : getPathExt(env)
        });
      } catch (e) {
      } finally {
        if (shouldSwitchCwd) {
          process.chdir(cwd);
        }
      }
      if (resolved) {
        resolved = path.resolve(hasCustomCwd ? parsed.options.cwd : "", resolved);
      }
      return resolved;
    }
    function resolveCommand(parsed) {
      return resolveCommandAttempt(parsed) || resolveCommandAttempt(parsed, true);
    }
    module2.exports = resolveCommand;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/util/escape.js
var require_escape = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/util/escape.js"(exports2, module2) {
    "use strict";
    var metaCharsRegExp = /([()\][!^"`<>&|;, *?])/g;
    var lineBreakRegExp = /[\r\n]/;
    function assertNoLineBreaks(arg) {
      if (lineBreakRegExp.test(arg)) {
        throw new TypeError("The command and its arguments cannot contain line breaks when executed through cmd.exe");
      }
    }
    function escapePercent(arg) {
      return arg.replace(/%/g, "%%cd:~,%");
    }
    function quoteArgument(arg, escapedQuote) {
      let quoted = '"';
      let backslashes = 0;
      for (const char of arg) {
        if (char === "\\") {
          backslashes += 1;
          continue;
        }
        if (char === '"') {
          quoted += "\\".repeat(backslashes * 2) + escapedQuote;
        } else {
          quoted += "\\".repeat(backslashes) + char;
        }
        backslashes = 0;
      }
      return `${quoted}${"\\".repeat(backslashes * 2)}"`;
    }
    function escapeCommand(arg) {
      assertNoLineBreaks(arg);
      return `"${escapePercent(arg)}"`;
    }
    function escapeArgument(arg) {
      arg = `${arg}`;
      assertNoLineBreaks(arg);
      arg = quoteArgument(arg, '\\"');
      arg = escapePercent(arg.replace(metaCharsRegExp, "^$1"));
      return arg;
    }
    function escapeBatchCommand(arg) {
      assertNoLineBreaks(arg);
      return `"${escapePercent(arg)}"`;
    }
    function escapeBatchArgument(arg) {
      arg = `${arg}`;
      assertNoLineBreaks(arg);
      return escapePercent(quoteArgument(arg, '""'));
    }
    module2.exports.command = escapeCommand;
    module2.exports.argument = escapeArgument;
    module2.exports.batchCommand = escapeBatchCommand;
    module2.exports.batchArgument = escapeBatchArgument;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/shebang-regex/index.js
var require_shebang_regex = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/shebang-regex/index.js"(exports2, module2) {
    "use strict";
    module2.exports = /^#!(.*)/;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/shebang-command/index.js
var require_shebang_command = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/shebang-command/index.js"(exports2, module2) {
    "use strict";
    var shebangRegex = require_shebang_regex();
    module2.exports = (string = "") => {
      const match = string.match(shebangRegex);
      if (!match) {
        return null;
      }
      const [path, argument] = match[0].replace(/#! ?/, "").split(" ");
      const binary = path.split("/").pop();
      if (binary === "env") {
        return argument;
      }
      return argument ? `${binary} ${argument}` : binary;
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/util/readShebang.js
var require_readShebang = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/util/readShebang.js"(exports2, module2) {
    "use strict";
    var fs = require("fs");
    var shebangCommand = require_shebang_command();
    function readShebang(command) {
      const size = 150;
      const buffer = Buffer.alloc(size);
      let fd;
      try {
        fd = fs.openSync(command, "r");
        fs.readSync(fd, buffer, 0, size, 0);
      } catch (e) {
      } finally {
        if (fd !== void 0) {
          try {
            fs.closeSync(fd);
          } catch (e) {
          }
        }
      }
      return shebangCommand(buffer.toString());
    }
    module2.exports = readShebang;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/parse.js
var require_parse = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/parse.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var resolveCommand = require_resolveCommand();
    var escape = require_escape();
    var readShebang = require_readShebang();
    var isWin = process.platform === "win32";
    var isExecutableRegExp = /\.(?:com|exe)$/i;
    var isBatchFileRegExp = /\.(?:bat|cmd)$/i;
    var trailingDotsAndSpacesRegExp = /[.\s]+$/;
    function detectShebang(parsed) {
      parsed.file = resolveCommand(parsed);
      const shebang = parsed.file && readShebang(parsed.file);
      if (shebang) {
        parsed.args.unshift(parsed.file);
        parsed.command = shebang;
        return resolveCommand(parsed);
      }
      return parsed.file;
    }
    function isBatchFile(parsed, commandFile) {
      if (commandFile) {
        return isBatchFileRegExp.test(commandFile.replace(trailingDotsAndSpacesRegExp, ""));
      }
      const command = parsed.command.replace(trailingDotsAndSpacesRegExp, "");
      const file = command !== parsed.command ? resolveCommand(Object.assign({}, parsed, { command })) : null;
      return isBatchFileRegExp.test(file || command);
    }
    function parseNonShell(parsed) {
      if (!isWin) {
        return parsed;
      }
      parsed.command = parsed.command.replace(/"/g, "");
      const commandFile = detectShebang(parsed);
      const needsShell = !isExecutableRegExp.test(commandFile);
      if (parsed.options.forceShell || needsShell) {
        parsed.command = path.normalize(parsed.command);
        if (isBatchFile(parsed, commandFile)) {
          parsed.command = escape.batchCommand(commandFile ? path.normalize(commandFile) : parsed.command);
          parsed.args = parsed.args.map((arg) => escape.batchArgument(arg));
        } else {
          parsed.command = escape.command(parsed.command);
          parsed.args = parsed.args.map((arg) => escape.argument(arg));
        }
        const shellCommand = [parsed.command].concat(parsed.args).join(" ");
        parsed.args = ["/d", "/e:on", "/v:off", "/s", "/c", `"${shellCommand}"`];
        parsed.command = process.env.comspec || "cmd.exe";
        parsed.options.windowsVerbatimArguments = true;
      }
      return parsed;
    }
    function parse(command, args, options) {
      if (args && !Array.isArray(args)) {
        options = args;
        args = null;
      }
      args = args ? args.slice(0) : [];
      options = Object.assign({}, options);
      const parsed = {
        command,
        args,
        options,
        file: void 0,
        original: {
          command,
          args
        }
      };
      return options.shell ? parsed : parseNonShell(parsed);
    }
    module2.exports = parse;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/enoent.js
var require_enoent = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/lib/enoent.js"(exports2, module2) {
    "use strict";
    var isWin = process.platform === "win32";
    function notFoundError(original, syscall) {
      return Object.assign(new Error(`${syscall} ${original.command} ENOENT`), {
        code: "ENOENT",
        errno: "ENOENT",
        syscall: `${syscall} ${original.command}`,
        path: original.command,
        spawnargs: original.args
      });
    }
    function hookChildProcess(cp, parsed) {
      if (!isWin) {
        return;
      }
      const originalEmit = cp.emit;
      cp.emit = function(name, arg1) {
        if (name === "exit") {
          const err = verifyENOENT(arg1, parsed);
          if (err) {
            return originalEmit.call(cp, "error", err);
          }
        }
        return originalEmit.apply(cp, arguments);
      };
    }
    function verifyENOENT(status, parsed) {
      if (isWin && status === 1 && !parsed.file) {
        return notFoundError(parsed.original, "spawn");
      }
      return null;
    }
    function verifyENOENTSync(status, parsed) {
      if (isWin && status === 1 && !parsed.file) {
        return notFoundError(parsed.original, "spawnSync");
      }
      return null;
    }
    module2.exports = {
      hookChildProcess,
      verifyENOENT,
      verifyENOENTSync,
      notFoundError
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/index.js
var require_cross_spawn = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/cross-spawn/index.js"(exports2, module2) {
    "use strict";
    var cp = require("child_process");
    var parse = require_parse();
    var enoent = require_enoent();
    function spawn(command, args, options) {
      const parsed = parse(command, args, options);
      const spawned = cp.spawn(parsed.command, parsed.args, parsed.options);
      enoent.hookChildProcess(spawned, parsed);
      return spawned;
    }
    function spawnSync(command, args, options) {
      const parsed = parse(command, args, options);
      const result = cp.spawnSync(parsed.command, parsed.args, parsed.options);
      result.error = result.error || enoent.verifyENOENTSync(result.status, parsed);
      return result;
    }
    module2.exports = spawn;
    module2.exports.spawn = spawn;
    module2.exports.sync = spawnSync;
    module2.exports._parse = parse;
    module2.exports._enoent = enoent;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/strip-final-newline/index.js
var require_strip_final_newline = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/strip-final-newline/index.js"(exports2, module2) {
    "use strict";
    module2.exports = (input) => {
      const LF = typeof input === "string" ? "\n" : "\n".charCodeAt();
      const CR = typeof input === "string" ? "\r" : "\r".charCodeAt();
      if (input[input.length - 1] === LF) {
        input = input.slice(0, input.length - 1);
      }
      if (input[input.length - 1] === CR) {
        input = input.slice(0, input.length - 1);
      }
      return input;
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/npm-run-path/index.js
var require_npm_run_path = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/npm-run-path/index.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var pathKey = require_path_key();
    var npmRunPath = (options) => {
      options = {
        cwd: process.cwd(),
        path: process.env[pathKey()],
        execPath: process.execPath,
        ...options
      };
      let previous;
      let cwdPath = path.resolve(options.cwd);
      const result = [];
      while (previous !== cwdPath) {
        result.push(path.join(cwdPath, "node_modules/.bin"));
        previous = cwdPath;
        cwdPath = path.resolve(cwdPath, "..");
      }
      const execPathDir = path.resolve(options.cwd, options.execPath, "..");
      result.push(execPathDir);
      return result.concat(options.path).join(path.delimiter);
    };
    module2.exports = npmRunPath;
    module2.exports.default = npmRunPath;
    module2.exports.env = (options) => {
      options = {
        env: process.env,
        ...options
      };
      const env = { ...options.env };
      const path2 = pathKey({ env });
      options.path = env[path2];
      env[path2] = module2.exports(options);
      return env;
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/mimic-fn/index.js
var require_mimic_fn = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/mimic-fn/index.js"(exports2, module2) {
    "use strict";
    var mimicFn = (to, from) => {
      for (const prop of Reflect.ownKeys(from)) {
        Object.defineProperty(to, prop, Object.getOwnPropertyDescriptor(from, prop));
      }
      return to;
    };
    module2.exports = mimicFn;
    module2.exports.default = mimicFn;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/onetime/index.js
var require_onetime = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/onetime/index.js"(exports2, module2) {
    "use strict";
    var mimicFn = require_mimic_fn();
    var calledFunctions = /* @__PURE__ */ new WeakMap();
    var onetime = (function_, options = {}) => {
      if (typeof function_ !== "function") {
        throw new TypeError("Expected a function");
      }
      let returnValue;
      let callCount = 0;
      const functionName = function_.displayName || function_.name || "<anonymous>";
      const onetime2 = function(...arguments_) {
        calledFunctions.set(onetime2, ++callCount);
        if (callCount === 1) {
          returnValue = function_.apply(this, arguments_);
          function_ = null;
        } else if (options.throw === true) {
          throw new Error(`Function \`${functionName}\` can only be called once`);
        }
        return returnValue;
      };
      mimicFn(onetime2, function_);
      calledFunctions.set(onetime2, callCount);
      return onetime2;
    };
    module2.exports = onetime;
    module2.exports.default = onetime;
    module2.exports.callCount = (function_) => {
      if (!calledFunctions.has(function_)) {
        throw new Error(`The given function \`${function_.name}\` is not wrapped by the \`onetime\` package`);
      }
      return calledFunctions.get(function_);
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/core.js
var require_core = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/core.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.SIGNALS = void 0;
    var SIGNALS = [
      {
        name: "SIGHUP",
        number: 1,
        action: "terminate",
        description: "Terminal closed",
        standard: "posix"
      },
      {
        name: "SIGINT",
        number: 2,
        action: "terminate",
        description: "User interruption with CTRL-C",
        standard: "ansi"
      },
      {
        name: "SIGQUIT",
        number: 3,
        action: "core",
        description: "User interruption with CTRL-\\",
        standard: "posix"
      },
      {
        name: "SIGILL",
        number: 4,
        action: "core",
        description: "Invalid machine instruction",
        standard: "ansi"
      },
      {
        name: "SIGTRAP",
        number: 5,
        action: "core",
        description: "Debugger breakpoint",
        standard: "posix"
      },
      {
        name: "SIGABRT",
        number: 6,
        action: "core",
        description: "Aborted",
        standard: "ansi"
      },
      {
        name: "SIGIOT",
        number: 6,
        action: "core",
        description: "Aborted",
        standard: "bsd"
      },
      {
        name: "SIGBUS",
        number: 7,
        action: "core",
        description: "Bus error due to misaligned, non-existing address or paging error",
        standard: "bsd"
      },
      {
        name: "SIGEMT",
        number: 7,
        action: "terminate",
        description: "Command should be emulated but is not implemented",
        standard: "other"
      },
      {
        name: "SIGFPE",
        number: 8,
        action: "core",
        description: "Floating point arithmetic error",
        standard: "ansi"
      },
      {
        name: "SIGKILL",
        number: 9,
        action: "terminate",
        description: "Forced termination",
        standard: "posix",
        forced: true
      },
      {
        name: "SIGUSR1",
        number: 10,
        action: "terminate",
        description: "Application-specific signal",
        standard: "posix"
      },
      {
        name: "SIGSEGV",
        number: 11,
        action: "core",
        description: "Segmentation fault",
        standard: "ansi"
      },
      {
        name: "SIGUSR2",
        number: 12,
        action: "terminate",
        description: "Application-specific signal",
        standard: "posix"
      },
      {
        name: "SIGPIPE",
        number: 13,
        action: "terminate",
        description: "Broken pipe or socket",
        standard: "posix"
      },
      {
        name: "SIGALRM",
        number: 14,
        action: "terminate",
        description: "Timeout or timer",
        standard: "posix"
      },
      {
        name: "SIGTERM",
        number: 15,
        action: "terminate",
        description: "Termination",
        standard: "ansi"
      },
      {
        name: "SIGSTKFLT",
        number: 16,
        action: "terminate",
        description: "Stack is empty or overflowed",
        standard: "other"
      },
      {
        name: "SIGCHLD",
        number: 17,
        action: "ignore",
        description: "Child process terminated, paused or unpaused",
        standard: "posix"
      },
      {
        name: "SIGCLD",
        number: 17,
        action: "ignore",
        description: "Child process terminated, paused or unpaused",
        standard: "other"
      },
      {
        name: "SIGCONT",
        number: 18,
        action: "unpause",
        description: "Unpaused",
        standard: "posix",
        forced: true
      },
      {
        name: "SIGSTOP",
        number: 19,
        action: "pause",
        description: "Paused",
        standard: "posix",
        forced: true
      },
      {
        name: "SIGTSTP",
        number: 20,
        action: "pause",
        description: 'Paused using CTRL-Z or "suspend"',
        standard: "posix"
      },
      {
        name: "SIGTTIN",
        number: 21,
        action: "pause",
        description: "Background process cannot read terminal input",
        standard: "posix"
      },
      {
        name: "SIGBREAK",
        number: 21,
        action: "terminate",
        description: "User interruption with CTRL-BREAK",
        standard: "other"
      },
      {
        name: "SIGTTOU",
        number: 22,
        action: "pause",
        description: "Background process cannot write to terminal output",
        standard: "posix"
      },
      {
        name: "SIGURG",
        number: 23,
        action: "ignore",
        description: "Socket received out-of-band data",
        standard: "bsd"
      },
      {
        name: "SIGXCPU",
        number: 24,
        action: "core",
        description: "Process timed out",
        standard: "bsd"
      },
      {
        name: "SIGXFSZ",
        number: 25,
        action: "core",
        description: "File too big",
        standard: "bsd"
      },
      {
        name: "SIGVTALRM",
        number: 26,
        action: "terminate",
        description: "Timeout or timer",
        standard: "bsd"
      },
      {
        name: "SIGPROF",
        number: 27,
        action: "terminate",
        description: "Timeout or timer",
        standard: "bsd"
      },
      {
        name: "SIGWINCH",
        number: 28,
        action: "ignore",
        description: "Terminal window size changed",
        standard: "bsd"
      },
      {
        name: "SIGIO",
        number: 29,
        action: "terminate",
        description: "I/O is available",
        standard: "other"
      },
      {
        name: "SIGPOLL",
        number: 29,
        action: "terminate",
        description: "Watched event",
        standard: "other"
      },
      {
        name: "SIGINFO",
        number: 29,
        action: "ignore",
        description: "Request for process information",
        standard: "other"
      },
      {
        name: "SIGPWR",
        number: 30,
        action: "terminate",
        description: "Device running out of power",
        standard: "systemv"
      },
      {
        name: "SIGSYS",
        number: 31,
        action: "core",
        description: "Invalid system call",
        standard: "other"
      },
      {
        name: "SIGUNUSED",
        number: 31,
        action: "terminate",
        description: "Invalid system call",
        standard: "other"
      }
    ];
    exports2.SIGNALS = SIGNALS;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/realtime.js
var require_realtime = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/realtime.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.SIGRTMAX = exports2.getRealtimeSignals = void 0;
    var getRealtimeSignals = function() {
      const length = SIGRTMAX - SIGRTMIN + 1;
      return Array.from({ length }, getRealtimeSignal);
    };
    exports2.getRealtimeSignals = getRealtimeSignals;
    var getRealtimeSignal = function(value, index) {
      return {
        name: `SIGRT${index + 1}`,
        number: SIGRTMIN + index,
        action: "terminate",
        description: "Application-specific signal (realtime)",
        standard: "posix"
      };
    };
    var SIGRTMIN = 34;
    var SIGRTMAX = 64;
    exports2.SIGRTMAX = SIGRTMAX;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/signals.js
var require_signals = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/signals.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.getSignals = void 0;
    var _os = require("os");
    var _core = require_core();
    var _realtime = require_realtime();
    var getSignals = function() {
      const realtimeSignals = (0, _realtime.getRealtimeSignals)();
      const signals = [..._core.SIGNALS, ...realtimeSignals].map(normalizeSignal);
      return signals;
    };
    exports2.getSignals = getSignals;
    var normalizeSignal = function({
      name,
      number: defaultNumber,
      description,
      action,
      forced = false,
      standard
    }) {
      const {
        signals: { [name]: constantSignal }
      } = _os.constants;
      const supported = constantSignal !== void 0;
      const number = supported ? constantSignal : defaultNumber;
      return { name, number, description, supported, action, forced, standard };
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/main.js
var require_main = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/human-signals/build/src/main.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.signalsByNumber = exports2.signalsByName = void 0;
    var _os = require("os");
    var _signals = require_signals();
    var _realtime = require_realtime();
    var getSignalsByName = function() {
      const signals = (0, _signals.getSignals)();
      return signals.reduce(getSignalByName, {});
    };
    var getSignalByName = function(signalByNameMemo, { name, number, description, supported, action, forced, standard }) {
      return {
        ...signalByNameMemo,
        [name]: { name, number, description, supported, action, forced, standard }
      };
    };
    var signalsByName = getSignalsByName();
    exports2.signalsByName = signalsByName;
    var getSignalsByNumber = function() {
      const signals = (0, _signals.getSignals)();
      const length = _realtime.SIGRTMAX + 1;
      const signalsA = Array.from({ length }, (value, number) => getSignalByNumber(number, signals));
      return Object.assign({}, ...signalsA);
    };
    var getSignalByNumber = function(number, signals) {
      const signal = findSignalByNumber(number, signals);
      if (signal === void 0) {
        return {};
      }
      const { name, description, supported, action, forced, standard } = signal;
      return {
        [number]: {
          name,
          number,
          description,
          supported,
          action,
          forced,
          standard
        }
      };
    };
    var findSignalByNumber = function(number, signals) {
      const signal = signals.find(({ name }) => _os.constants.signals[name] === number);
      if (signal !== void 0) {
        return signal;
      }
      return signals.find((signalA) => signalA.number === number);
    };
    var signalsByNumber = getSignalsByNumber();
    exports2.signalsByNumber = signalsByNumber;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/error.js
var require_error = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/error.js"(exports2, module2) {
    "use strict";
    var { signalsByName } = require_main();
    var getErrorPrefix = ({ timedOut, timeout, errorCode, signal, signalDescription, exitCode, isCanceled }) => {
      if (timedOut) {
        return `timed out after ${timeout} milliseconds`;
      }
      if (isCanceled) {
        return "was canceled";
      }
      if (errorCode !== void 0) {
        return `failed with ${errorCode}`;
      }
      if (signal !== void 0) {
        return `was killed with ${signal} (${signalDescription})`;
      }
      if (exitCode !== void 0) {
        return `failed with exit code ${exitCode}`;
      }
      return "failed";
    };
    var makeError = ({
      stdout,
      stderr,
      all,
      error,
      signal,
      exitCode,
      command,
      escapedCommand,
      timedOut,
      isCanceled,
      killed,
      parsed: { options: { timeout } }
    }) => {
      exitCode = exitCode === null ? void 0 : exitCode;
      signal = signal === null ? void 0 : signal;
      const signalDescription = signal === void 0 ? void 0 : signalsByName[signal].description;
      const errorCode = error && error.code;
      const prefix = getErrorPrefix({ timedOut, timeout, errorCode, signal, signalDescription, exitCode, isCanceled });
      const execaMessage = `Command ${prefix}: ${command}`;
      const isError = Object.prototype.toString.call(error) === "[object Error]";
      const shortMessage = isError ? `${execaMessage}
${error.message}` : execaMessage;
      const message = [shortMessage, stderr, stdout].filter(Boolean).join("\n");
      if (isError) {
        error.originalMessage = error.message;
        error.message = message;
      } else {
        error = new Error(message);
      }
      error.shortMessage = shortMessage;
      error.command = command;
      error.escapedCommand = escapedCommand;
      error.exitCode = exitCode;
      error.signal = signal;
      error.signalDescription = signalDescription;
      error.stdout = stdout;
      error.stderr = stderr;
      if (all !== void 0) {
        error.all = all;
      }
      if ("bufferedData" in error) {
        delete error.bufferedData;
      }
      error.failed = true;
      error.timedOut = Boolean(timedOut);
      error.isCanceled = isCanceled;
      error.killed = killed && !timedOut;
      return error;
    };
    module2.exports = makeError;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/stdio.js
var require_stdio = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/stdio.js"(exports2, module2) {
    "use strict";
    var aliases = ["stdin", "stdout", "stderr"];
    var hasAlias = (options) => aliases.some((alias) => options[alias] !== void 0);
    var normalizeStdio = (options) => {
      if (!options) {
        return;
      }
      const { stdio } = options;
      if (stdio === void 0) {
        return aliases.map((alias) => options[alias]);
      }
      if (hasAlias(options)) {
        throw new Error(`It's not possible to provide \`stdio\` in combination with one of ${aliases.map((alias) => `\`${alias}\``).join(", ")}`);
      }
      if (typeof stdio === "string") {
        return stdio;
      }
      if (!Array.isArray(stdio)) {
        throw new TypeError(`Expected \`stdio\` to be of type \`string\` or \`Array\`, got \`${typeof stdio}\``);
      }
      const length = Math.max(stdio.length, aliases.length);
      return Array.from({ length }, (value, index) => stdio[index]);
    };
    module2.exports = normalizeStdio;
    module2.exports.node = (options) => {
      const stdio = normalizeStdio(options);
      if (stdio === "ipc") {
        return "ipc";
      }
      if (stdio === void 0 || typeof stdio === "string") {
        return [stdio, stdio, stdio, "ipc"];
      }
      if (stdio.includes("ipc")) {
        return stdio;
      }
      return [...stdio, "ipc"];
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/signal-exit/signals.js
var require_signals2 = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/signal-exit/signals.js"(exports2, module2) {
    module2.exports = [
      "SIGABRT",
      "SIGALRM",
      "SIGHUP",
      "SIGINT",
      "SIGTERM"
    ];
    if (process.platform !== "win32") {
      module2.exports.push(
        "SIGVTALRM",
        "SIGXCPU",
        "SIGXFSZ",
        "SIGUSR2",
        "SIGTRAP",
        "SIGSYS",
        "SIGQUIT",
        "SIGIOT"
        // should detect profiler and enable/disable accordingly.
        // see #21
        // 'SIGPROF'
      );
    }
    if (process.platform === "linux") {
      module2.exports.push(
        "SIGIO",
        "SIGPOLL",
        "SIGPWR",
        "SIGSTKFLT",
        "SIGUNUSED"
      );
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/signal-exit/index.js
var require_signal_exit = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/signal-exit/index.js"(exports2, module2) {
    var process2 = global.process;
    var processOk = function(process3) {
      return process3 && typeof process3 === "object" && typeof process3.removeListener === "function" && typeof process3.emit === "function" && typeof process3.reallyExit === "function" && typeof process3.listeners === "function" && typeof process3.kill === "function" && typeof process3.pid === "number" && typeof process3.on === "function";
    };
    if (!processOk(process2)) {
      module2.exports = function() {
        return function() {
        };
      };
    } else {
      assert = require("assert");
      signals = require_signals2();
      isWin = /^win/i.test(process2.platform);
      EE = require("events");
      if (typeof EE !== "function") {
        EE = EE.EventEmitter;
      }
      if (process2.__signal_exit_emitter__) {
        emitter = process2.__signal_exit_emitter__;
      } else {
        emitter = process2.__signal_exit_emitter__ = new EE();
        emitter.count = 0;
        emitter.emitted = {};
      }
      if (!emitter.infinite) {
        emitter.setMaxListeners(Infinity);
        emitter.infinite = true;
      }
      module2.exports = function(cb, opts) {
        if (!processOk(global.process)) {
          return function() {
          };
        }
        assert.equal(typeof cb, "function", "a callback must be provided for exit handler");
        if (loaded === false) {
          load();
        }
        var ev = "exit";
        if (opts && opts.alwaysLast) {
          ev = "afterexit";
        }
        var remove = function() {
          emitter.removeListener(ev, cb);
          if (emitter.listeners("exit").length === 0 && emitter.listeners("afterexit").length === 0) {
            unload();
          }
        };
        emitter.on(ev, cb);
        return remove;
      };
      unload = function unload2() {
        if (!loaded || !processOk(global.process)) {
          return;
        }
        loaded = false;
        signals.forEach(function(sig) {
          try {
            process2.removeListener(sig, sigListeners[sig]);
          } catch (er) {
          }
        });
        process2.emit = originalProcessEmit;
        process2.reallyExit = originalProcessReallyExit;
        emitter.count -= 1;
      };
      module2.exports.unload = unload;
      emit = function emit2(event, code, signal) {
        if (emitter.emitted[event]) {
          return;
        }
        emitter.emitted[event] = true;
        emitter.emit(event, code, signal);
      };
      sigListeners = {};
      signals.forEach(function(sig) {
        sigListeners[sig] = function listener() {
          if (!processOk(global.process)) {
            return;
          }
          var listeners = process2.listeners(sig);
          if (listeners.length === emitter.count) {
            unload();
            emit("exit", null, sig);
            emit("afterexit", null, sig);
            if (isWin && sig === "SIGHUP") {
              sig = "SIGINT";
            }
            process2.kill(process2.pid, sig);
          }
        };
      });
      module2.exports.signals = function() {
        return signals;
      };
      loaded = false;
      load = function load2() {
        if (loaded || !processOk(global.process)) {
          return;
        }
        loaded = true;
        emitter.count += 1;
        signals = signals.filter(function(sig) {
          try {
            process2.on(sig, sigListeners[sig]);
            return true;
          } catch (er) {
            return false;
          }
        });
        process2.emit = processEmit;
        process2.reallyExit = processReallyExit;
      };
      module2.exports.load = load;
      originalProcessReallyExit = process2.reallyExit;
      processReallyExit = function processReallyExit2(code) {
        if (!processOk(global.process)) {
          return;
        }
        process2.exitCode = code || /* istanbul ignore next */
        0;
        emit("exit", process2.exitCode, null);
        emit("afterexit", process2.exitCode, null);
        originalProcessReallyExit.call(process2, process2.exitCode);
      };
      originalProcessEmit = process2.emit;
      processEmit = function processEmit2(ev, arg) {
        if (ev === "exit" && processOk(global.process)) {
          if (arg !== void 0) {
            process2.exitCode = arg;
          }
          var ret = originalProcessEmit.apply(this, arguments);
          emit("exit", process2.exitCode, null);
          emit("afterexit", process2.exitCode, null);
          return ret;
        } else {
          return originalProcessEmit.apply(this, arguments);
        }
      };
    }
    var assert;
    var signals;
    var isWin;
    var EE;
    var emitter;
    var unload;
    var emit;
    var sigListeners;
    var loaded;
    var load;
    var originalProcessReallyExit;
    var processReallyExit;
    var originalProcessEmit;
    var processEmit;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/kill.js
var require_kill = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/kill.js"(exports2, module2) {
    "use strict";
    var os = require("os");
    var onExit = require_signal_exit();
    var DEFAULT_FORCE_KILL_TIMEOUT = 1e3 * 5;
    var spawnedKill = (kill, signal = "SIGTERM", options = {}) => {
      const killResult = kill(signal);
      setKillTimeout(kill, signal, options, killResult);
      return killResult;
    };
    var setKillTimeout = (kill, signal, options, killResult) => {
      if (!shouldForceKill(signal, options, killResult)) {
        return;
      }
      const timeout = getForceKillAfterTimeout(options);
      const t = setTimeout(() => {
        kill("SIGKILL");
      }, timeout);
      if (t.unref) {
        t.unref();
      }
    };
    var shouldForceKill = (signal, { forceKillAfterTimeout }, killResult) => {
      return isSigterm(signal) && forceKillAfterTimeout !== false && killResult;
    };
    var isSigterm = (signal) => {
      return signal === os.constants.signals.SIGTERM || typeof signal === "string" && signal.toUpperCase() === "SIGTERM";
    };
    var getForceKillAfterTimeout = ({ forceKillAfterTimeout = true }) => {
      if (forceKillAfterTimeout === true) {
        return DEFAULT_FORCE_KILL_TIMEOUT;
      }
      if (!Number.isFinite(forceKillAfterTimeout) || forceKillAfterTimeout < 0) {
        throw new TypeError(`Expected the \`forceKillAfterTimeout\` option to be a non-negative integer, got \`${forceKillAfterTimeout}\` (${typeof forceKillAfterTimeout})`);
      }
      return forceKillAfterTimeout;
    };
    var spawnedCancel = (spawned, context) => {
      const killResult = spawned.kill();
      if (killResult) {
        context.isCanceled = true;
      }
    };
    var timeoutKill = (spawned, signal, reject) => {
      spawned.kill(signal);
      reject(Object.assign(new Error("Timed out"), { timedOut: true, signal }));
    };
    var setupTimeout = (spawned, { timeout, killSignal = "SIGTERM" }, spawnedPromise) => {
      if (timeout === 0 || timeout === void 0) {
        return spawnedPromise;
      }
      let timeoutId;
      const timeoutPromise = new Promise((resolve, reject) => {
        timeoutId = setTimeout(() => {
          timeoutKill(spawned, killSignal, reject);
        }, timeout);
      });
      const safeSpawnedPromise = spawnedPromise.finally(() => {
        clearTimeout(timeoutId);
      });
      return Promise.race([timeoutPromise, safeSpawnedPromise]);
    };
    var validateTimeout = ({ timeout }) => {
      if (timeout !== void 0 && (!Number.isFinite(timeout) || timeout < 0)) {
        throw new TypeError(`Expected the \`timeout\` option to be a non-negative integer, got \`${timeout}\` (${typeof timeout})`);
      }
    };
    var setExitHandler = async (spawned, { cleanup, detached }, timedPromise) => {
      if (!cleanup || detached) {
        return timedPromise;
      }
      const removeExitHandler = onExit(() => {
        spawned.kill();
      });
      return timedPromise.finally(() => {
        removeExitHandler();
      });
    };
    module2.exports = {
      spawnedKill,
      spawnedCancel,
      setupTimeout,
      validateTimeout,
      setExitHandler
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/is-stream/index.js
var require_is_stream = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/is-stream/index.js"(exports2, module2) {
    "use strict";
    var isStream = (stream) => stream !== null && typeof stream === "object" && typeof stream.pipe === "function";
    isStream.writable = (stream) => isStream(stream) && stream.writable !== false && typeof stream._write === "function" && typeof stream._writableState === "object";
    isStream.readable = (stream) => isStream(stream) && stream.readable !== false && typeof stream._read === "function" && typeof stream._readableState === "object";
    isStream.duplex = (stream) => isStream.writable(stream) && isStream.readable(stream);
    isStream.transform = (stream) => isStream.duplex(stream) && typeof stream._transform === "function";
    module2.exports = isStream;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/get-stream/buffer-stream.js
var require_buffer_stream = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/get-stream/buffer-stream.js"(exports2, module2) {
    "use strict";
    var { PassThrough: PassThroughStream } = require("stream");
    module2.exports = (options) => {
      options = { ...options };
      const { array } = options;
      let { encoding } = options;
      const isBuffer = encoding === "buffer";
      let objectMode = false;
      if (array) {
        objectMode = !(encoding || isBuffer);
      } else {
        encoding = encoding || "utf8";
      }
      if (isBuffer) {
        encoding = null;
      }
      const stream = new PassThroughStream({ objectMode });
      if (encoding) {
        stream.setEncoding(encoding);
      }
      let length = 0;
      const chunks = [];
      stream.on("data", (chunk) => {
        chunks.push(chunk);
        if (objectMode) {
          length = chunks.length;
        } else {
          length += chunk.length;
        }
      });
      stream.getBufferedValue = () => {
        if (array) {
          return chunks;
        }
        return isBuffer ? Buffer.concat(chunks, length) : chunks.join("");
      };
      stream.getBufferedLength = () => length;
      return stream;
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/get-stream/index.js
var require_get_stream = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/get-stream/index.js"(exports2, module2) {
    "use strict";
    var { constants: BufferConstants } = require("buffer");
    var stream = require("stream");
    var { promisify } = require("util");
    var bufferStream = require_buffer_stream();
    var streamPipelinePromisified = promisify(stream.pipeline);
    var MaxBufferError = class extends Error {
      constructor() {
        super("maxBuffer exceeded");
        this.name = "MaxBufferError";
      }
    };
    async function getStream(inputStream, options) {
      if (!inputStream) {
        throw new Error("Expected a stream");
      }
      options = {
        maxBuffer: Infinity,
        ...options
      };
      const { maxBuffer } = options;
      const stream2 = bufferStream(options);
      await new Promise((resolve, reject) => {
        const rejectPromise = (error) => {
          if (error && stream2.getBufferedLength() <= BufferConstants.MAX_LENGTH) {
            error.bufferedData = stream2.getBufferedValue();
          }
          reject(error);
        };
        (async () => {
          try {
            await streamPipelinePromisified(inputStream, stream2);
            resolve();
          } catch (error) {
            rejectPromise(error);
          }
        })();
        stream2.on("data", () => {
          if (stream2.getBufferedLength() > maxBuffer) {
            rejectPromise(new MaxBufferError());
          }
        });
      });
      return stream2.getBufferedValue();
    }
    module2.exports = getStream;
    module2.exports.buffer = (stream2, options) => getStream(stream2, { ...options, encoding: "buffer" });
    module2.exports.array = (stream2, options) => getStream(stream2, { ...options, array: true });
    module2.exports.MaxBufferError = MaxBufferError;
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/merge-stream/index.js
var require_merge_stream = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/merge-stream/index.js"(exports2, module2) {
    "use strict";
    var { PassThrough } = require("stream");
    module2.exports = function() {
      var sources = [];
      var output = new PassThrough({ objectMode: true });
      output.setMaxListeners(0);
      output.add = add;
      output.isEmpty = isEmpty;
      output.on("unpipe", remove);
      Array.prototype.slice.call(arguments).forEach(add);
      return output;
      function add(source) {
        if (Array.isArray(source)) {
          source.forEach(add);
          return this;
        }
        sources.push(source);
        source.once("end", remove.bind(null, source));
        source.once("error", output.emit.bind(output, "error"));
        source.pipe(output, { end: false });
        return this;
      }
      function isEmpty() {
        return sources.length == 0;
      }
      function remove(source) {
        sources = sources.filter(function(it) {
          return it !== source;
        });
        if (!sources.length && output.readable) {
          output.end();
        }
      }
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/stream.js
var require_stream = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/stream.js"(exports2, module2) {
    "use strict";
    var isStream = require_is_stream();
    var getStream = require_get_stream();
    var mergeStream = require_merge_stream();
    var handleInput = (spawned, input) => {
      if (input === void 0 || spawned.stdin === void 0) {
        return;
      }
      if (isStream(input)) {
        input.pipe(spawned.stdin);
      } else {
        spawned.stdin.end(input);
      }
    };
    var makeAllStream = (spawned, { all }) => {
      if (!all || !spawned.stdout && !spawned.stderr) {
        return;
      }
      const mixed = mergeStream();
      if (spawned.stdout) {
        mixed.add(spawned.stdout);
      }
      if (spawned.stderr) {
        mixed.add(spawned.stderr);
      }
      return mixed;
    };
    var getBufferedData = async (stream, streamPromise) => {
      if (!stream) {
        return;
      }
      stream.destroy();
      try {
        return await streamPromise;
      } catch (error) {
        return error.bufferedData;
      }
    };
    var getStreamPromise = (stream, { encoding, buffer, maxBuffer }) => {
      if (!stream || !buffer) {
        return;
      }
      if (encoding) {
        return getStream(stream, { encoding, maxBuffer });
      }
      return getStream.buffer(stream, { maxBuffer });
    };
    var getSpawnedResult = async ({ stdout, stderr, all }, { encoding, buffer, maxBuffer }, processDone) => {
      const stdoutPromise = getStreamPromise(stdout, { encoding, buffer, maxBuffer });
      const stderrPromise = getStreamPromise(stderr, { encoding, buffer, maxBuffer });
      const allPromise = getStreamPromise(all, { encoding, buffer, maxBuffer: maxBuffer * 2 });
      try {
        return await Promise.all([processDone, stdoutPromise, stderrPromise, allPromise]);
      } catch (error) {
        return Promise.all([
          { error, signal: error.signal, timedOut: error.timedOut },
          getBufferedData(stdout, stdoutPromise),
          getBufferedData(stderr, stderrPromise),
          getBufferedData(all, allPromise)
        ]);
      }
    };
    var validateInputSync = ({ input }) => {
      if (isStream(input)) {
        throw new TypeError("The `input` option cannot be a stream in sync mode");
      }
    };
    module2.exports = {
      handleInput,
      makeAllStream,
      getSpawnedResult,
      validateInputSync
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/promise.js
var require_promise = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/promise.js"(exports2, module2) {
    "use strict";
    var nativePromisePrototype = (async () => {
    })().constructor.prototype;
    var descriptors = ["then", "catch", "finally"].map((property) => [
      property,
      Reflect.getOwnPropertyDescriptor(nativePromisePrototype, property)
    ]);
    var mergePromise = (spawned, promise) => {
      for (const [property, descriptor] of descriptors) {
        const value = typeof promise === "function" ? (...args) => Reflect.apply(descriptor.value, promise(), args) : descriptor.value.bind(promise);
        Reflect.defineProperty(spawned, property, { ...descriptor, value });
      }
      return spawned;
    };
    var getSpawnedPromise = (spawned) => {
      return new Promise((resolve, reject) => {
        spawned.on("exit", (exitCode, signal) => {
          resolve({ exitCode, signal });
        });
        spawned.on("error", (error) => {
          reject(error);
        });
        if (spawned.stdin) {
          spawned.stdin.on("error", (error) => {
            reject(error);
          });
        }
      });
    };
    module2.exports = {
      mergePromise,
      getSpawnedPromise
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/command.js
var require_command = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/lib/command.js"(exports2, module2) {
    "use strict";
    var normalizeArgs = (file, args = []) => {
      if (!Array.isArray(args)) {
        return [file];
      }
      return [file, ...args];
    };
    var NO_ESCAPE_REGEXP = /^[\w.-]+$/;
    var DOUBLE_QUOTES_REGEXP = /"/g;
    var escapeArg = (arg) => {
      if (typeof arg !== "string" || NO_ESCAPE_REGEXP.test(arg)) {
        return arg;
      }
      return `"${arg.replace(DOUBLE_QUOTES_REGEXP, '\\"')}"`;
    };
    var joinCommand = (file, args) => {
      return normalizeArgs(file, args).join(" ");
    };
    var getEscapedCommand = (file, args) => {
      return normalizeArgs(file, args).map((arg) => escapeArg(arg)).join(" ");
    };
    var SPACES_REGEXP = / +/g;
    var parseCommand = (command) => {
      const tokens = [];
      for (const token of command.trim().split(SPACES_REGEXP)) {
        const previousToken = tokens[tokens.length - 1];
        if (previousToken && previousToken.endsWith("\\")) {
          tokens[tokens.length - 1] = `${previousToken.slice(0, -1)} ${token}`;
        } else {
          tokens.push(token);
        }
      }
      return tokens;
    };
    module2.exports = {
      joinCommand,
      getEscapedCommand,
      parseCommand
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/index.js
var require_execa = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/execa/index.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var childProcess = require("child_process");
    var crossSpawn = require_cross_spawn();
    var stripFinalNewline = require_strip_final_newline();
    var npmRunPath = require_npm_run_path();
    var onetime = require_onetime();
    var makeError = require_error();
    var normalizeStdio = require_stdio();
    var { spawnedKill, spawnedCancel, setupTimeout, validateTimeout, setExitHandler } = require_kill();
    var { handleInput, getSpawnedResult, makeAllStream, validateInputSync } = require_stream();
    var { mergePromise, getSpawnedPromise } = require_promise();
    var { joinCommand, parseCommand, getEscapedCommand } = require_command();
    var DEFAULT_MAX_BUFFER = 1e3 * 1e3 * 100;
    var getEnv = ({ env: envOption, extendEnv, preferLocal, localDir, execPath }) => {
      const env = extendEnv ? { ...process.env, ...envOption } : envOption;
      if (preferLocal) {
        return npmRunPath.env({ env, cwd: localDir, execPath });
      }
      return env;
    };
    var handleArguments = (file, args, options = {}) => {
      const parsed = crossSpawn._parse(file, args, options);
      file = parsed.command;
      args = parsed.args;
      options = parsed.options;
      options = {
        maxBuffer: DEFAULT_MAX_BUFFER,
        buffer: true,
        stripFinalNewline: true,
        extendEnv: true,
        preferLocal: false,
        localDir: options.cwd || process.cwd(),
        execPath: process.execPath,
        encoding: "utf8",
        reject: true,
        cleanup: true,
        all: false,
        windowsHide: true,
        ...options
      };
      options.env = getEnv(options);
      options.stdio = normalizeStdio(options);
      if (process.platform === "win32" && path.basename(file, ".exe") === "cmd") {
        args.unshift("/q");
      }
      return { file, args, options, parsed };
    };
    var handleOutput = (options, value, error) => {
      if (typeof value !== "string" && !Buffer.isBuffer(value)) {
        return error === void 0 ? void 0 : "";
      }
      if (options.stripFinalNewline) {
        return stripFinalNewline(value);
      }
      return value;
    };
    var execa = (file, args, options) => {
      const parsed = handleArguments(file, args, options);
      const command = joinCommand(file, args);
      const escapedCommand = getEscapedCommand(file, args);
      validateTimeout(parsed.options);
      let spawned;
      try {
        spawned = childProcess.spawn(parsed.file, parsed.args, parsed.options);
      } catch (error) {
        const dummySpawned = new childProcess.ChildProcess();
        const errorPromise = Promise.reject(makeError({
          error,
          stdout: "",
          stderr: "",
          all: "",
          command,
          escapedCommand,
          parsed,
          timedOut: false,
          isCanceled: false,
          killed: false
        }));
        return mergePromise(dummySpawned, errorPromise);
      }
      const spawnedPromise = getSpawnedPromise(spawned);
      const timedPromise = setupTimeout(spawned, parsed.options, spawnedPromise);
      const processDone = setExitHandler(spawned, parsed.options, timedPromise);
      const context = { isCanceled: false };
      spawned.kill = spawnedKill.bind(null, spawned.kill.bind(spawned));
      spawned.cancel = spawnedCancel.bind(null, spawned, context);
      const handlePromise = async () => {
        const [{ error, exitCode, signal, timedOut }, stdoutResult, stderrResult, allResult] = await getSpawnedResult(spawned, parsed.options, processDone);
        const stdout = handleOutput(parsed.options, stdoutResult);
        const stderr = handleOutput(parsed.options, stderrResult);
        const all = handleOutput(parsed.options, allResult);
        if (error || exitCode !== 0 || signal !== null) {
          const returnedError = makeError({
            error,
            exitCode,
            signal,
            stdout,
            stderr,
            all,
            command,
            escapedCommand,
            parsed,
            timedOut,
            isCanceled: context.isCanceled,
            killed: spawned.killed
          });
          if (!parsed.options.reject) {
            return returnedError;
          }
          throw returnedError;
        }
        return {
          command,
          escapedCommand,
          exitCode: 0,
          stdout,
          stderr,
          all,
          failed: false,
          timedOut: false,
          isCanceled: false,
          killed: false
        };
      };
      const handlePromiseOnce = onetime(handlePromise);
      handleInput(spawned, parsed.options.input);
      spawned.all = makeAllStream(spawned, parsed.options);
      return mergePromise(spawned, handlePromiseOnce);
    };
    module2.exports = execa;
    module2.exports.sync = (file, args, options) => {
      const parsed = handleArguments(file, args, options);
      const command = joinCommand(file, args);
      const escapedCommand = getEscapedCommand(file, args);
      validateInputSync(parsed.options);
      let result;
      try {
        result = childProcess.spawnSync(parsed.file, parsed.args, parsed.options);
      } catch (error) {
        throw makeError({
          error,
          stdout: "",
          stderr: "",
          all: "",
          command,
          escapedCommand,
          parsed,
          timedOut: false,
          isCanceled: false,
          killed: false
        });
      }
      const stdout = handleOutput(parsed.options, result.stdout, result.error);
      const stderr = handleOutput(parsed.options, result.stderr, result.error);
      if (result.error || result.status !== 0 || result.signal !== null) {
        const error = makeError({
          stdout,
          stderr,
          error: result.error,
          signal: result.signal,
          exitCode: result.status,
          command,
          escapedCommand,
          parsed,
          timedOut: result.error && result.error.code === "ETIMEDOUT",
          isCanceled: false,
          killed: result.signal !== null
        });
        if (!parsed.options.reject) {
          return error;
        }
        throw error;
      }
      return {
        command,
        escapedCommand,
        exitCode: 0,
        stdout,
        stderr,
        failed: false,
        timedOut: false,
        isCanceled: false,
        killed: false
      };
    };
    module2.exports.command = (command, options) => {
      const [file, ...args] = parseCommand(command);
      return execa(file, args, options);
    };
    module2.exports.commandSync = (command, options) => {
      const [file, ...args] = parseCommand(command);
      return execa.sync(file, args, options);
    };
    module2.exports.node = (scriptPath, args, options = {}) => {
      if (args && !Array.isArray(args) && typeof args === "object") {
        options = args;
        args = [];
      }
      const stdio = normalizeStdio.node(options);
      const defaultExecArgv = process.execArgv.filter((arg) => !arg.startsWith("--inspect"));
      const {
        nodePath = process.execPath,
        nodeOptions = defaultExecArgv
      } = options;
      return execa(
        nodePath,
        [
          ...nodeOptions,
          scriptPath,
          ...Array.isArray(args) ? args : []
        ],
        {
          ...options,
          stdin: void 0,
          stdout: void 0,
          stderr: void 0,
          stdio,
          shell: false
        }
      );
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/envpath.js
var require_envpath = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/envpath.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var envpath_exports = {};
    __export(envpath_exports, {
      getEnvPath: () => getEnvPath,
      prependPathEntries: () => prependPathEntries,
      setEnvPath: () => setEnvPath,
      splitPath: () => splitPath
    });
    module2.exports = __toCommonJS(envpath_exports);
    var import_node_path = __toESM2(require("node:path"));
    function prependPathEntries(pathValue, directories) {
      const pathParts = pathValue.split(import_node_path.default.delimiter).filter(Boolean);
      const prepended = [];
      for (const directory of directories) {
        if (!pathParts.includes(directory) && !prepended.includes(directory)) {
          prepended.push(directory);
        }
      }
      if (prepended.length === 0) {
        return pathValue;
      }
      return pathValue === "" || pathValue === import_node_path.default.delimiter ? `${prepended.join(import_node_path.default.delimiter)}${pathValue}` : [...prepended, pathValue].join(import_node_path.default.delimiter);
    }
    function splitPath(pathValue) {
      return pathValue.split(import_node_path.default.delimiter).filter(Boolean);
    }
    function getEnvPath(env = process.env) {
      if (process.platform !== "win32") {
        return env.PATH ?? "";
      }
      const pathKeys = Object.keys(env).filter((key) => key.toLowerCase() === "path");
      for (let index = pathKeys.length - 1; index >= 0; index--) {
        const value = env[pathKeys[index]];
        if (value !== void 0) {
          return value;
        }
      }
      return "";
    }
    function setEnvPath(env = process.env, pathValue) {
      if (process.platform !== "win32") {
        return {
          ...env,
          PATH: pathValue
        };
      }
      const normalizedEnv = { ...env };
      for (const key of Object.keys(normalizedEnv)) {
        if (key !== "PATH" && key.toLowerCase() === "path") {
          delete normalizedEnv[key];
        }
      }
      normalizedEnv.PATH = pathValue;
      return normalizedEnv;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/errutils.js
var require_errutils = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/errutils.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var errutils_exports = {};
    __export(errutils_exports, {
      getErrorMessage: () => getErrorMessage,
      isMissingPathError: () => isMissingPathError
    });
    module2.exports = __toCommonJS(errutils_exports);
    function getErrorMessage(error) {
      if (error instanceof Error) {
        return error.message;
      }
      return String(error);
    }
    function isMissingPathError(error) {
      return typeof error === "object" && error !== null && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/fsutils.js
var require_fsutils = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/fsutils.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var fsutils_exports = {};
    __export(fsutils_exports, {
      getCanonicalPath: () => getCanonicalPath,
      getCommandBase: () => getCommandBase,
      getDirectoriesBetween: () => getDirectoriesBetween,
      isNodeScript: () => isNodeScript,
      isSubpath: () => isSubpath,
      statIfExists: () => statIfExists
    });
    module2.exports = __toCommonJS(fsutils_exports);
    var import_promises = require("node:fs/promises");
    var import_node_path = __toESM2(require("node:path"));
    var import_errutils = require_errutils();
    async function getCanonicalPath(filePath) {
      try {
        return await (0, import_promises.realpath)(filePath);
      } catch {
        return filePath;
      }
    }
    function getDirectoriesBetween(parent, child) {
      const directories = [];
      let current = import_node_path.default.resolve(child);
      const resolvedParent = import_node_path.default.resolve(parent);
      while (true) {
        directories.push(current);
        if (current === resolvedParent) {
          return directories.reverse();
        }
        const next = import_node_path.default.dirname(current);
        if (next === current) {
          return [];
        }
        current = next;
      }
    }
    async function statIfExists(filePath) {
      try {
        return { stats: await (0, import_promises.stat)(filePath) };
      } catch (error) {
        if ((0, import_errutils.isMissingPathError)(error)) {
          return { missing: true };
        }
        return { reason: `could not inspect: ${(0, import_errutils.getErrorMessage)(error)}` };
      }
    }
    function isNodeScript(filePath) {
      return [".js", ".cjs", ".mjs"].includes(import_node_path.default.extname(filePath));
    }
    function isSubpath(parent, child) {
      const relativePath = import_node_path.default.relative(parent, child);
      return relativePath === "" || relativePath !== "" && !relativePath.startsWith("..") && !import_node_path.default.isAbsolute(relativePath);
    }
    function getCommandBase(command) {
      const extension = import_node_path.default.extname(command).toLowerCase();
      if (process.platform === "win32" && [".cmd", ".exe"].includes(extension)) {
        return import_node_path.default.basename(command, extension);
      }
      return import_node_path.default.basename(command);
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/safety.js
var require_safety = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/safety.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var safety_exports = {};
    __export(safety_exports, {
      getSkippedNodeModulesReason: () => getSkippedNodeModulesReason,
      getUnsafeDirectoryReason: () => getUnsafeDirectoryReason,
      getUnsafePackageBinReason: () => getUnsafePackageBinReason,
      getUnsafePackageDirectoryReason: () => getUnsafePackageDirectoryReason,
      getUnsafePackageFileReason: () => getUnsafePackageFileReason,
      getUnsafeStatsReason: () => getUnsafeStatsReason
    });
    module2.exports = __toCommonJS(safety_exports);
    var import_promises = require("node:fs/promises");
    var import_node_path = __toESM2(require("node:path"));
    var import_errutils = require_errutils();
    var import_fsutils = require_fsutils();
    async function getSkippedNodeModulesReason(nodeModulesDirectory, parentDirectories) {
      const parentDirectory = import_node_path.default.dirname(nodeModulesDirectory);
      parentDirectories ??= [parentDirectory];
      for (const directory of parentDirectories) {
        let unsafeParentReason;
        try {
          unsafeParentReason = await getUnsafeDirectoryReason(directory);
        } catch (error) {
          unsafeParentReason = `could not inspect: ${(0, import_errutils.getErrorMessage)(error)}`;
        }
        if (unsafeParentReason) {
          return `${directory} is ${unsafeParentReason}`;
        }
      }
      const result = await (0, import_fsutils.statIfExists)(nodeModulesDirectory);
      if ("missing" in result) {
        return null;
      }
      if ("reason" in result) {
        return result.reason;
      }
      if (!result.stats.isDirectory()) {
        return "not a directory";
      }
      const unsafeNodeModulesReason = getUnsafeStatsReason(result.stats);
      if (unsafeNodeModulesReason) {
        return unsafeNodeModulesReason;
      }
      return await getSkippedLocalBinDirectoryReason(
        import_node_path.default.join(nodeModulesDirectory, ".bin")
      );
    }
    async function getSkippedLocalBinDirectoryReason(localBinDirectory) {
      const result = await (0, import_fsutils.statIfExists)(localBinDirectory);
      if ("missing" in result) {
        return null;
      }
      if ("reason" in result) {
        return `${localBinDirectory} ${result.reason}`;
      }
      if (!result.stats.isDirectory()) {
        return `${localBinDirectory} is not a directory`;
      }
      const unsafeLocalBinReason = getUnsafeStatsReason(result.stats);
      return unsafeLocalBinReason ? `${localBinDirectory} is ${unsafeLocalBinReason}` : null;
    }
    async function getUnsafePackageBinReason(nodeModulesDirectory, packageDirectory, binPath) {
      const unsafePackageDirectoryReason = await getUnsafePackageDirectoryReason(
        nodeModulesDirectory,
        packageDirectory
      );
      if (unsafePackageDirectoryReason) {
        return unsafePackageDirectoryReason;
      }
      return await getUnsafePackageFileReason(packageDirectory, binPath);
    }
    async function getUnsafePackageDirectoryReason(nodeModulesDirectory, packageDirectory) {
      const directoriesToCheck = (0, import_fsutils.getDirectoriesBetween)(
        nodeModulesDirectory,
        packageDirectory
      );
      if (directoriesToCheck.length === 0) {
        return `${packageDirectory} resolves outside local node_modules`;
      }
      for (const directory of directoriesToCheck) {
        const reason = await getUnsafeDirectoryReason(directory);
        if (reason) {
          return `${directory} is ${reason}`;
        }
      }
      return null;
    }
    async function getUnsafePackageFileReason(packageDirectory, filePath) {
      const directoriesToCheck = (0, import_fsutils.getDirectoriesBetween)(
        packageDirectory,
        import_node_path.default.dirname(filePath)
      );
      if (directoriesToCheck.length === 0) {
        return `${filePath} resolves outside package`;
      }
      for (const directory of directoriesToCheck) {
        const reason2 = await getUnsafeDirectoryReason(directory);
        if (reason2) {
          return `${directory} is ${reason2}`;
        }
      }
      const reason = await getUnsafeFileReason(filePath);
      return reason ? `${filePath} is ${reason}` : null;
    }
    async function getUnsafeDirectoryReason(directory) {
      const stats = await (0, import_promises.stat)(directory);
      if (!stats.isDirectory()) {
        return "not a directory";
      }
      return getUnsafeStatsReason(stats);
    }
    async function getUnsafeFileReason(filePath) {
      const stats = await (0, import_promises.stat)(filePath);
      if (!stats.isFile()) {
        return "not a file";
      }
      return getUnsafeStatsReason(stats);
    }
    function getUnsafeStatsReason(stats) {
      const getuid = process.geteuid ?? process.getuid;
      if (typeof getuid !== "function") {
        return null;
      }
      const uid = getuid();
      if ((stats.mode & 18) !== 0) {
        if ((stats.mode & 2) !== 0) {
          return "world-writable";
        }
        return "group-writable";
      }
      if (stats.uid !== uid) {
        return `owned by uid ${stats.uid}, current uid is ${uid}`;
      }
      return null;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/lookup.js
var require_lookup = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/lookup.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var lookup_exports = {};
    __export(lookup_exports, {
      clearCachedCliInvocation: () => clearCachedCliInvocation,
      clearVercelCliLookupCache: () => clearVercelCliLookupCache2,
      findVercelCli: () => findVercelCli2,
      getLocalBinSearch: () => getLocalBinSearch,
      resolveCachedCliInvocation: () => resolveCachedCliInvocation,
      stripCheckoutPathEntries: () => stripCheckoutPathEntries,
      toVercelCliInvocation: () => toVercelCliInvocation
    });
    module2.exports = __toCommonJS(lookup_exports);
    var import_promises = require("node:fs/promises");
    var import_node_path = __toESM2(require("node:path"));
    var import_envpath = require_envpath();
    var import_errutils = require_errutils();
    var import_fsutils = require_fsutils();
    var import_safety = require_safety();
    var cliInvocationCache = /* @__PURE__ */ new Map();
    async function findVercelCli2(options = {}) {
      const cwd = import_node_path.default.resolve(options.cwd ?? process.cwd());
      const pathValue = options.path ?? (0, import_envpath.getEnvPath)(process.env);
      const localBin = options.localBin !== false;
      const resolution = await resolveCachedCliInvocation(cwd, pathValue, localBin);
      return resolution.found ? toVercelCliInvocation(resolution) : null;
    }
    function resolveCachedCliInvocation(cwd, pathValue, localBin = true) {
      const cacheKey = getCliInvocationCacheKey(cwd, pathValue, localBin);
      if (cliInvocationCache.has(cacheKey)) {
        return cliInvocationCache.get(cacheKey);
      }
      const resolution = resolveCliInvocation(cwd, pathValue, localBin).catch(
        (error) => {
          cliInvocationCache.delete(cacheKey);
          throw error;
        }
      );
      cliInvocationCache.set(cacheKey, resolution);
      return resolution;
    }
    function toVercelCliInvocation(resolution) {
      return {
        command: resolution.command,
        commandArgs: resolution.commandArgs,
        source: resolution.source
      };
    }
    function clearVercelCliLookupCache2() {
      cliInvocationCache.clear();
    }
    function clearCachedCliInvocation(cwd, pathValue, localBin = true) {
      cliInvocationCache.delete(getCliInvocationCacheKey(cwd, pathValue, localBin));
    }
    async function resolveCliInvocation(cwd, pathValue, localBin) {
      const localBinSearch = await getLocalBinSearch(cwd);
      const trustedLocalBins = localBin ? localBinSearch : { directories: [], diagnostics: localBinSearch.diagnostics };
      const diagnostics = {
        localBinSearch: localBinSearch.diagnostics,
        skippedLocalBins: []
      };
      let resolvedPath = (0, import_envpath.prependPathEntries)(
        pathValue,
        trustedLocalBins.directories
      );
      if (!localBin) {
        const stripped = await stripCheckoutPathEntries(
          cwd,
          pathValue,
          localBinSearch.diagnostics
        );
        resolvedPath = stripped.pathValue;
        for (const skipped of stripped.skippedEntries) {
          recordSkippedLocalBin(diagnostics, skipped.directory, skipped.reason);
        }
      }
      for (const command of getVercelCommandNames()) {
        const resolvedCommand = await findCommandInPath(
          command,
          resolvedPath,
          cwd,
          trustedLocalBins,
          diagnostics
        );
        if (!resolvedCommand) {
          continue;
        }
        if ((0, import_fsutils.isNodeScript)(resolvedCommand.realPath)) {
          return {
            found: true,
            command: process.execPath,
            commandArgs: [resolvedCommand.realPath],
            source: resolvedCommand.source,
            diagnostics
          };
        }
        return {
          found: true,
          command: resolvedCommand.realPath,
          commandArgs: [],
          source: resolvedCommand.source,
          diagnostics
        };
      }
      return { found: false, diagnostics };
    }
    async function findCommandInPath(command, pathValue, cwd, localBinSearch, diagnostics) {
      for (const directory of (0, import_envpath.splitPath)(pathValue)) {
        const candidate = getPathCommandCandidate(directory, command, cwd);
        try {
          const canAccess = await canAccessCommandCandidate(
            candidate,
            localBinSearch,
            diagnostics
          );
          if (canAccess) {
            const resolvedCommand = await resolveCommandCandidate(
              command,
              candidate,
              localBinSearch,
              diagnostics
            );
            if (resolvedCommand) {
              return resolvedCommand;
            }
          }
        } catch {
        }
      }
      return null;
    }
    function getPathCommandCandidate(directory, command, cwd) {
      const candidateDirectory = import_node_path.default.isAbsolute(directory) ? directory : import_node_path.default.resolve(cwd, directory);
      return import_node_path.default.join(candidateDirectory, command);
    }
    async function canAccessCommandCandidate(candidate, localBinSearch, diagnostics) {
      try {
        await (0, import_promises.access)(
          candidate,
          process.platform === "win32" ? import_promises.constants.F_OK : import_promises.constants.F_OK | import_promises.constants.X_OK
        );
        return true;
      } catch (error) {
        if (!(0, import_errutils.isMissingPathError)(error)) {
          await recordInaccessibleLocalBinCandidate(
            candidate,
            error,
            localBinSearch,
            diagnostics
          );
        }
        return false;
      }
    }
    async function recordInaccessibleLocalBinCandidate(candidate, error, localBinSearch, diagnostics) {
      const localBinCandidate = await classifyPathLocalBinCandidate(
        candidate,
        localBinSearch.directories
      );
      if (!localBinCandidate) {
        return;
      }
      recordSkippedLocalBin(
        diagnostics,
        candidate,
        "reason" in localBinCandidate ? localBinCandidate.reason : `local bin is not accessible: ${(0, import_errutils.getErrorMessage)(error)}`
      );
    }
    async function resolveCommandCandidate(command, candidate, localBinSearch, diagnostics) {
      if (!(await (0, import_promises.stat)(candidate)).isFile()) {
        return null;
      }
      const realPath = await (0, import_promises.realpath)(candidate);
      const localBinCandidate = await classifyPathLocalBinCandidate(
        candidate,
        localBinSearch.directories
      );
      if (!localBinCandidate) {
        return { realPath, source: "path" };
      }
      if ("reason" in localBinCandidate) {
        recordSkippedLocalBin(diagnostics, candidate, localBinCandidate.reason);
        return null;
      }
      const localPackageBinResult = await getLocalVercelPackageBin(
        command,
        localBinCandidate.directory
      );
      if ("reason" in localPackageBinResult) {
        recordSkippedLocalBin(diagnostics, candidate, localPackageBinResult.reason);
        return null;
      }
      return { realPath: localPackageBinResult.binPath, source: "local-bin" };
    }
    function recordSkippedLocalBin(diagnostics, candidate, reason) {
      diagnostics.skippedLocalBins.push({ candidate, reason });
    }
    function getVercelCommandNames() {
      const commandBases = ["vercel"];
      if (process.platform !== "win32") {
        return commandBases;
      }
      const extensions = [".cmd", ".exe", ""];
      return commandBases.flatMap(
        (command) => extensions.map((extension) => `${command}${extension}`)
      );
    }
    async function getLocalBinSearch(cwd) {
      const searchRoot = await (0, import_fsutils.getCanonicalPath)(import_node_path.default.resolve(cwd));
      const ancestorSearch = await getAncestorDirectorySearch(searchRoot);
      const skippedNodeModules = [];
      const directories = [];
      for (const directory of ancestorSearch.directories) {
        const nodeModulesDirectory = import_node_path.default.join(directory, "node_modules");
        const parentDirectories = ancestorSearch.stopReason === "project-root-marker" ? (0, import_fsutils.getDirectoriesBetween)(ancestorSearch.stoppedAt, directory) : (0, import_fsutils.getDirectoriesBetween)(directory, searchRoot);
        const skippedReason = await (0, import_safety.getSkippedNodeModulesReason)(
          nodeModulesDirectory,
          parentDirectories
        );
        if (skippedReason) {
          skippedNodeModules.push({
            directory: nodeModulesDirectory,
            reason: skippedReason
          });
          continue;
        }
        directories.push(import_node_path.default.join(nodeModulesDirectory, ".bin"));
      }
      return {
        directories,
        diagnostics: {
          searchRoot,
          stoppedAt: ancestorSearch.stoppedAt,
          stopReason: ancestorSearch.stopReason,
          markerPath: ancestorSearch.markerPath,
          skippedNodeModules
        }
      };
    }
    async function stripCheckoutPathEntries(cwd, pathValue, diagnostics) {
      const checkoutRoot = diagnostics.stopReason === "project-root-marker" ? diagnostics.stoppedAt : diagnostics.searchRoot;
      const entries = [];
      const skippedEntries = [];
      for (const entry of (0, import_envpath.splitPath)(pathValue)) {
        const directory = import_node_path.default.resolve(cwd, entry);
        const canonicalDirectory = await (0, import_fsutils.getCanonicalPath)(directory);
        const reason = getSkippedPathEntryReason(
          entry,
          directory,
          canonicalDirectory,
          checkoutRoot
        );
        if (reason) {
          skippedEntries.push({ directory, reason });
        } else {
          entries.push(entry);
        }
      }
      return { pathValue: entries.join(import_node_path.default.delimiter), skippedEntries };
    }
    function getSkippedPathEntryReason(entry, directory, canonicalDirectory, checkoutRoot) {
      if ((0, import_fsutils.isSubpath)(checkoutRoot, canonicalDirectory)) {
        return "PATH entry is inside the project";
      }
      if (isNodeModulesBin(directory) || isNodeModulesBin(canonicalDirectory)) {
        return "PATH entry is a node_modules/.bin directory";
      }
      if (!import_node_path.default.isAbsolute(entry)) {
        return "PATH entry is relative";
      }
      return null;
    }
    function isNodeModulesBin(directory) {
      return import_node_path.default.basename(directory) === ".bin" && import_node_path.default.basename(import_node_path.default.dirname(directory)) === "node_modules";
    }
    async function getAncestorDirectorySearch(cwd) {
      const directories = [];
      let current = import_node_path.default.resolve(cwd);
      while (true) {
        directories.push(current);
        const marker = await getProjectRootMarker(current);
        if (marker) {
          return {
            directories,
            stoppedAt: current,
            stopReason: "project-root-marker",
            markerPath: marker.path
          };
        }
        const parent = import_node_path.default.dirname(current);
        if (parent === current) {
          return {
            directories,
            stoppedAt: current,
            stopReason: "filesystem-root"
          };
        }
        current = parent;
      }
    }
    async function getProjectRootMarker(directory) {
      const gitPath = import_node_path.default.join(directory, ".git");
      try {
        await (0, import_promises.stat)(gitPath);
        return { path: gitPath };
      } catch {
      }
      return null;
    }
    async function getLocalBinDirectory(filePath, localBinDirectories) {
      const resolvedFilePath = import_node_path.default.resolve(filePath);
      let canonicalFilePath = resolvedFilePath;
      try {
        canonicalFilePath = import_node_path.default.join(
          await (0, import_promises.realpath)(import_node_path.default.dirname(resolvedFilePath)),
          import_node_path.default.basename(resolvedFilePath)
        );
      } catch {
      }
      for (let localBinDirectory of localBinDirectories) {
        try {
          localBinDirectory = await (0, import_promises.realpath)(localBinDirectory);
        } catch {
        }
        if (canonicalFilePath.startsWith(`${localBinDirectory}${import_node_path.default.sep}`)) {
          return localBinDirectory;
        }
      }
      return null;
    }
    async function getNodeModulesBinDirectory(filePath) {
      const candidateDirectory = import_node_path.default.resolve(import_node_path.default.dirname(filePath));
      const directories = [candidateDirectory];
      try {
        const canonicalDirectory = await (0, import_promises.realpath)(candidateDirectory);
        if (!directories.includes(canonicalDirectory)) {
          directories.push(canonicalDirectory);
        }
      } catch {
      }
      for (const directory of directories) {
        if (import_node_path.default.basename(directory) === ".bin" && import_node_path.default.basename(import_node_path.default.dirname(directory)) === "node_modules") {
          return directory;
        }
      }
      return null;
    }
    async function classifyPathLocalBinCandidate(filePath, localBinDirectories) {
      const localBinDirectory = await getLocalBinDirectory(
        filePath,
        localBinDirectories
      );
      if (localBinDirectory) {
        return { directory: localBinDirectory };
      }
      const nodeModulesBinDirectory = await getNodeModulesBinDirectory(filePath);
      if (!nodeModulesBinDirectory) {
        return null;
      }
      const nodeModulesDirectory = import_node_path.default.dirname(nodeModulesBinDirectory);
      const skippedReason = await (0, import_safety.getSkippedNodeModulesReason)(nodeModulesDirectory);
      if (skippedReason) {
        return { reason: `local node_modules is ${skippedReason}` };
      }
      return { reason: "local bin is outside project lookup boundary" };
    }
    async function getLocalVercelPackageBin(command, localBinDirectory) {
      const commandBase = (0, import_fsutils.getCommandBase)(command);
      const nodeModulesDirectory = import_node_path.default.dirname(localBinDirectory);
      if (commandBase !== "vercel" || import_node_path.default.basename(nodeModulesDirectory) !== "node_modules") {
        return { reason: "not a local vercel bin" };
      }
      try {
        const localPackage = await getLocalVercelPackage(nodeModulesDirectory);
        if ("reason" in localPackage) {
          return localPackage;
        }
        const packageJsonResult = await readLocalVercelPackageJson(
          localPackage.realPackageDirectory
        );
        if ("reason" in packageJsonResult) {
          return packageJsonResult;
        }
        localPackage.packageJson = packageJsonResult.packageJson;
        return await getDeclaredLocalVercelPackageBin(localPackage, commandBase);
      } catch (error) {
        return {
          reason: `could not validate local vercel package: ${(0, import_errutils.getErrorMessage)(error)}`
        };
      }
    }
    async function getLocalVercelPackage(nodeModulesDirectory) {
      const packageDirectory = import_node_path.default.join(nodeModulesDirectory, "vercel");
      const realNodeModulesDirectory = await (0, import_promises.realpath)(nodeModulesDirectory);
      const realPackageDirectory = await (0, import_promises.realpath)(packageDirectory);
      if (!(0, import_fsutils.isSubpath)(realNodeModulesDirectory, realPackageDirectory)) {
        return {
          reason: "local vercel package resolves outside local node_modules"
        };
      }
      const unsafePackageDirectoryReason = await (0, import_safety.getUnsafePackageDirectoryReason)(
        realNodeModulesDirectory,
        realPackageDirectory
      );
      if (unsafePackageDirectoryReason) {
        return {
          reason: `local vercel package is unsafe: ${unsafePackageDirectoryReason}`
        };
      }
      return {
        realNodeModulesDirectory,
        realPackageDirectory,
        packageJson: {}
      };
    }
    async function readLocalVercelPackageJson(realPackageDirectory) {
      const packageJsonPath = import_node_path.default.join(realPackageDirectory, "package.json");
      const realPackageJsonPath = await (0, import_promises.realpath)(packageJsonPath);
      if (!(0, import_fsutils.isSubpath)(realPackageDirectory, realPackageJsonPath)) {
        return { reason: "local vercel package.json resolves outside package" };
      }
      const unsafePackageJsonReason = await (0, import_safety.getUnsafePackageFileReason)(
        realPackageDirectory,
        realPackageJsonPath
      );
      if (unsafePackageJsonReason) {
        return {
          reason: `local vercel package.json is unsafe: ${unsafePackageJsonReason}`
        };
      }
      const packageJson = JSON.parse(
        await (0, import_promises.readFile)(realPackageJsonPath, "utf8")
      );
      if (packageJson.name !== "vercel") {
        return {
          reason: 'local vercel package.json does not have name "vercel"'
        };
      }
      return { packageJson };
    }
    async function getDeclaredLocalVercelPackageBin(localPackage, commandBase) {
      const { packageJson, realNodeModulesDirectory, realPackageDirectory } = localPackage;
      const binTarget = getPackageBinTarget(packageJson, commandBase);
      if (!binTarget) {
        return { reason: "local vercel package does not declare bin.vercel" };
      }
      const declaredBinPath = import_node_path.default.resolve(realPackageDirectory, binTarget);
      const realDeclaredBinPath = await (0, import_promises.realpath)(declaredBinPath);
      if (!(0, import_fsutils.isSubpath)(realPackageDirectory, realDeclaredBinPath)) {
        return { reason: "local vercel package bin resolves outside package" };
      }
      const unsafePackageBinReason = await (0, import_safety.getUnsafePackageBinReason)(
        realNodeModulesDirectory,
        realPackageDirectory,
        realDeclaredBinPath
      );
      if (unsafePackageBinReason) {
        return {
          reason: `local vercel package bin is unsafe: ${unsafePackageBinReason}`
        };
      }
      if (process.platform !== "win32" && !(0, import_fsutils.isNodeScript)(realDeclaredBinPath)) {
        try {
          await (0, import_promises.access)(realDeclaredBinPath, import_promises.constants.F_OK | import_promises.constants.X_OK);
        } catch (error) {
          return {
            reason: `local vercel package bin is not executable: ${(0, import_errutils.getErrorMessage)(error)}`
          };
        }
      }
      return { binPath: realDeclaredBinPath };
    }
    function getPackageBinTarget(packageJson, command) {
      const bin = packageJson.bin;
      if (typeof bin === "string") {
        return command === "vercel" ? bin : null;
      }
      if (bin && typeof bin === "object") {
        const target = bin[command];
        if (typeof target === "string") {
          return target;
        }
      }
      return null;
    }
    function getCliInvocationCacheKey(cwd, pathValue, localBin) {
      return `${cwd}\0${pathValue}\0${localBin ? "local-bin" : "path-only"}`;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/exec.js
var require_exec = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/exec.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var exec_exports = {};
    __export(exec_exports, {
      execVercelCli: () => execVercelCli2
    });
    module2.exports = __toCommonJS(exec_exports);
    var import_node_path = __toESM2(require("node:path"));
    var import_execa = __toESM2(require_execa());
    var import_envpath = require_envpath();
    var import_errors = require_errors();
    var import_lookup = require_lookup();
    async function execVercelCli2(args, options = {}) {
      const cwd = import_node_path.default.resolve(options.cwd ?? process.cwd());
      await (0, import_errors.assertValidCwd)(cwd);
      const env = mergeExecEnv(options.env);
      const pathValue = (0, import_envpath.getEnvPath)(env);
      const localBin = options.localBin !== false;
      try {
        return await execResolvedVercelCli(
          args,
          options,
          cwd,
          env,
          pathValue,
          localBin
        );
      } catch (error) {
        if (error instanceof import_errors.VercelCliError && error.code === "VERCEL_CLI_NOT_FOUND") {
          (0, import_lookup.clearCachedCliInvocation)(cwd, pathValue, localBin);
          return await execResolvedVercelCli(
            args,
            options,
            cwd,
            env,
            pathValue,
            localBin
          );
        }
        throw error;
      }
    }
    async function execResolvedVercelCli(args, options, cwd, env, pathValue, localBin) {
      const invocation = await resolveInvocationOrThrow(cwd, pathValue, localBin);
      try {
        const execaOptions = {
          input: options.input,
          stdio: options.stdio,
          stdin: options.stdin,
          stdout: options.stdout,
          stderr: options.stderr,
          timeout: options.timeout,
          cwd,
          env: await buildChildEnvPath(cwd, env, localBin),
          windowsHide: true
        };
        if (options.signal) {
          execaOptions.signal = options.signal;
        }
        const { stdout, stderr } = await (0, import_execa.default)(
          invocation.command,
          [...invocation.commandArgs, ...args],
          execaOptions
        );
        return { stdout, stderr, invocation };
      } catch (error) {
        throw (0, import_errors.toVercelCliError)(invocation, error);
      }
    }
    async function resolveInvocationOrThrow(cwd, pathValue, localBin) {
      const resolution = await (0, import_lookup.resolveCachedCliInvocation)(cwd, pathValue, localBin);
      if (!resolution.found) {
        throw new import_errors.VercelCliError({
          code: "VERCEL_CLI_NOT_FOUND",
          message: (0, import_errors.getCliNotFoundMessage)(resolution.diagnostics)
        });
      }
      return (0, import_lookup.toVercelCliInvocation)(resolution);
    }
    function mergeExecEnv(env) {
      if (!env) {
        return process.env;
      }
      return { ...process.env, ...env };
    }
    async function buildChildEnvPath(cwd, env = process.env, localBin = true) {
      const localPath = await buildChildPathValue(cwd, (0, import_envpath.getEnvPath)(env), localBin);
      return (0, import_envpath.setEnvPath)(
        env,
        (0, import_envpath.prependPathEntries)(localPath, [import_node_path.default.dirname(process.execPath)])
      );
    }
    async function buildChildPathValue(cwd, pathValue = "", localBin = true) {
      const localBinSearch = await (0, import_lookup.getLocalBinSearch)(cwd);
      if (localBin) {
        return (0, import_envpath.prependPathEntries)(pathValue, localBinSearch.directories);
      }
      const stripped = await (0, import_lookup.stripCheckoutPathEntries)(
        cwd,
        pathValue,
        localBinSearch.diagnostics
      );
      return stripped.pathValue;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/index.js
var require_dist = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-exec/dist/index.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var src_exports = {};
    __export(src_exports, {
      VercelCliError: () => import_errors.VercelCliError,
      clearVercelCliLookupCache: () => import_lookup.clearVercelCliLookupCache,
      execVercelCli: () => import_exec.execVercelCli,
      findVercelCli: () => import_lookup.findVercelCli
    });
    module2.exports = __toCommonJS(src_exports);
    var import_errors = require_errors();
    var import_exec = require_exec();
    var import_lookup = require_lookup();
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/os-paths/src/lib/index.js
var require_lib = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/os-paths/src/lib/index.js"(exports2, module2) {
    "use strict";
    var os = require("os");
    var paths = require("path");
    var isWinOS = /^win/i.test(process.platform);
    function normalize_path(path) {
      return paths.normalize(paths.join(path, "."));
    }
    var base = () => {
      const { env } = process;
      const object = {};
      object.home = () => normalize_path(os.homedir ? os.homedir() : env.HOME);
      object.temp = () => normalize_path(os.tmpdir ? os.tmpdir() : env.TMPDIR || env.TEMP || env.TMP);
      return object;
    };
    var windows = () => {
      const { env } = process;
      const object = {};
      object.home = () => normalize_path(
        os.homedir ? os.homedir() : env.USERPROFILE || paths.join(env.HOMEDRIVE, env.HOMEPATH) || env.HOME
      );
      object.temp = () => normalize_path(
        os.tmpdir ? os.tmpdir() : env.TEMP || env.TMP || paths.join(env.LOCALAPPDATA || env.SystemRoot || env.windir, "Temp")
      );
      return object;
    };
    var _OSPaths = class __OSPaths {
      constructor() {
        const OSPaths = function() {
          return new __OSPaths();
        };
        this._fn = OSPaths;
        const extension = isWinOS ? windows() : base();
        Object.keys(extension).forEach((key) => {
          this._fn[key] = extension[key];
        });
        return this._fn;
      }
    };
    module2.exports = new _OSPaths();
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/xdg-portable/src/lib/index.js
var require_lib2 = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/xdg-portable/src/lib/index.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var osPaths = require_lib();
    var linux = () => {
      const object = {};
      object.cache = () => process.env.XDG_CACHE_HOME || path.join(osPaths.home() || osPaths.temp(), ".cache");
      object.config = () => process.env.XDG_CONFIG_HOME || path.join(osPaths.home() || osPaths.temp(), ".config");
      object.data = () => process.env.XDG_DATA_HOME || path.join(osPaths.home() || osPaths.temp(), ".local", "share");
      object.runtime = () => process.env.XDG_RUNTIME_DIR || void 0;
      object.state = () => process.env.XDG_STATE_HOME || path.join(osPaths.home() || osPaths.temp(), ".local", "state");
      return object;
    };
    var macos = () => {
      const object = {};
      object.cache = () => process.env.XDG_CACHE_HOME || path.join(path.join(osPaths.home() || osPaths.temp(), "Library"), "Caches");
      object.config = () => process.env.XDG_CONFIG_HOME || path.join(path.join(osPaths.home() || osPaths.temp(), "Library"), "Preferences");
      object.data = () => process.env.XDG_DATA_HOME || path.join(path.join(osPaths.home() || osPaths.temp(), "Library"), "Application Support");
      object.runtime = () => process.env.XDG_RUNTIME_DIR || void 0;
      object.state = () => process.env.XDG_STATE_HOME || path.join(path.join(osPaths.home() || osPaths.temp(), "Library"), "State");
      return object;
    };
    var windows = () => {
      const object = {};
      object.cache = () => {
        const localAppData = process.env.LOCALAPPDATA || path.join(osPaths.home() || osPaths.temp(), "AppData", "Local");
        return process.env.XDG_CACHE_HOME || path.join(localAppData, "xdg.cache");
      };
      object.config = () => {
        const appData = process.env.APPDATA || path.join(osPaths.home() || osPaths.temp(), "AppData", "Roaming");
        return process.env.XDG_CONFIG_HOME || path.join(appData, "xdg.config");
      };
      object.data = () => {
        const appData = process.env.APPDATA || path.join(osPaths.home() || osPaths.temp(), "AppData", "Roaming");
        return process.env.XDG_DATA_HOME || path.join(appData, "xdg.data");
      };
      object.runtime = () => process.env.XDG_RUNTIME_DIR || void 0;
      object.state = () => {
        const localAppData = process.env.LOCALAPPDATA || path.join(osPaths.home() || osPaths.temp(), "AppData", "Local");
        return process.env.XDG_STATE_HOME || path.join(localAppData, "xdg.state");
      };
      return object;
    };
    var _XDGPortable = () => {
      const XDGPortable = function() {
        return _XDGPortable();
      };
      let extension = {};
      if (/^darwin$/i.test(process.platform)) {
        extension = macos();
      } else if (/^win/i.test(process.platform)) {
        extension = windows();
      } else {
        extension = linux();
      }
      extension.configDirs = () => {
        const dirs = [];
        dirs.push(extension.config());
        if (process.env.XDG_CONFIG_DIRS) {
          dirs.push(...process.env.XDG_CONFIG_DIRS.split(path.delimiter));
        }
        return dirs;
      };
      extension.dataDirs = () => {
        const dirs = [];
        dirs.push(extension.data());
        if (process.env.XDG_DATA_DIRS) {
          dirs.push(...process.env.XDG_DATA_DIRS.split(path.delimiter));
        }
        return dirs;
      };
      Object.keys(extension).forEach((key) => {
        XDGPortable[key] = extension[key];
      });
      return XDGPortable;
    };
    module2.exports = _XDGPortable();
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/xdg-app-paths/index.js
var require_xdg_app_paths = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/xdg-app-paths/index.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var os = require("os");
    var xdg = require_lib2();
    var isWinOS = /^win/i.test(process.platform);
    function _normalizeOptions(options, isolated) {
      options = options || {};
      if (typeof options !== "object") {
        options = { isolated: options };
      }
      options.isolated = options.isolated === void 0 || options.isolated === null ? isolated : options.isolated;
      if (typeof options.isolated !== "boolean") {
        throw new TypeError(`Expected boolean for "isolated" argument, got ${typeof options.isolated}`);
      }
      return options;
    }
    var base = (name, isolated) => {
      const object = {};
      object.cache = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return path.join(xdg.cache(), options.isolated ? name : "");
      };
      object.config = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return path.join(xdg.config(), options.isolated ? name : "");
      };
      object.data = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return path.join(xdg.data(), options.isolated ? name : "");
      };
      object.runtime = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return xdg.runtime() ? path.join(xdg.runtime(), options.isolated ? name : "") : void 0;
      };
      object.state = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return path.join(xdg.state(), options.isolated ? name : "");
      };
      object.configDirs = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return xdg.configDirs().map((s) => path.join(s, options.isolated ? name : ""));
      };
      object.dataDirs = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return xdg.dataDirs().map((s) => path.join(s, options.isolated ? name : ""));
      };
      return object;
    };
    var windows = (name, isolated) => {
      const { env } = process;
      const homedir = os.homedir();
      const tmpdir = os.tmpdir();
      const appData = env.APPDATA || path.join(homedir || tmpdir, "AppData", "Roaming");
      const localAppData = env.LOCALAPPDATA || path.join(homedir || tmpdir, "AppData", "Local");
      const object = {};
      object.cache = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return !options.isolated || env.XDG_CACHE_HOME ? path.join(xdg.cache(), options.isolated ? name : "") : path.join(localAppData, options.isolated ? name : "", "Cache");
      };
      object.config = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        const config = !options.isolated || env.XDG_CONFIG_HOME ? path.join(xdg.config(), options.isolated ? name : "") : path.join(appData, options.isolated ? name : "", "Config");
        return config;
      };
      object.data = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        const data = !options.isolated || env.XDG_DATA_HOME ? path.join(xdg.data(), options.isolated ? name : "") : path.join(appData, options.isolated ? name : "", "Data");
        return data;
      };
      object.runtime = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return xdg.runtime() ? path.join(xdg.runtime(), options.isolated ? name : "") : void 0;
      };
      object.state = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        return !options.isolated || env.XDG_STATE_HOME ? path.join(xdg.state(), options.isolated ? name : "") : path.join(localAppData, options.isolated ? name : "", "State");
      };
      object.configDirs = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        const dirs = [object.config(options)];
        if (env.XDG_CONFIG_DIRS) {
          dirs.push(...env.XDG_CONFIG_DIRS.split(path.delimiter).map((s) => path.join(s, options.isolated ? name : "")));
        }
        return dirs;
      };
      object.dataDirs = (options = { isolated: null }) => {
        options = _normalizeOptions(options, isolated);
        const dirs = [object.data(options)];
        if (env.XDG_DATA_DIRS) {
          dirs.push(...env.XDG_DATA_DIRS.split(path.delimiter).map((s) => path.join(s, options.isolated ? name : "")));
        }
        return dirs;
      };
      return object;
    };
    var _XDGAppPaths = class __XDGAppPaths {
      constructor(options = { name: null, suffix: null, isolated: true }) {
        const XDGAppPaths = function(options2 = { name: null, suffix: null, isolated: true }) {
          return new __XDGAppPaths(options2);
        };
        this._fn = XDGAppPaths;
        options = options || {};
        if (typeof options !== "object") {
          options = { name: options };
        }
        let name = options.name || "";
        if (typeof name !== "string") {
          throw new TypeError(`Expected string for "name" argument, got ${typeof name}`);
        }
        const suffix = options.suffix || "";
        if (typeof suffix !== "string") {
          throw new TypeError(`Expected string for "suffix" argument, got ${typeof suffix}`);
        }
        const isolated = options.isolated === void 0 || options.isolated === null ? true : options.isolated;
        if (typeof isolated !== "boolean") {
          throw new TypeError(`Expected boolean for "isolated" argument, got ${typeof isolated}`);
        }
        if (!name) {
          name = path.parse(process.pkg ? process.execPath : require.main ? require.main.filename : process.argv[0]).name;
        }
        if (suffix) {
          name += suffix;
        }
        this._fn.$name = () => name;
        this._fn.$isolated = () => isolated;
        const extension = isWinOS ? windows(name, isolated) : base(name, isolated);
        Object.keys(extension).forEach((key) => {
          this._fn[key] = extension[key];
        });
        return this._fn;
      }
    };
    module2.exports = new _XDGAppPaths();
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-config/dist/paths.js
var require_paths = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/cli-config/dist/paths.js"(exports2) {
    "use strict";
    var __importDefault = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.getDataPath = getDataPath;
    exports2.getCachePath = getCachePath;
    exports2.getGlobalPathConfig = getGlobalPathConfig;
    exports2.getConfigFilePath = getConfigFilePath;
    exports2.getAuthConfigFilePath = getAuthConfigFilePath;
    exports2.getDpopAuthConfigFilePath = getDpopAuthConfigFilePath;
    exports2.readGlobalConfigFlag = readGlobalConfigFlag;
    var node_fs_1 = __importDefault(require("node:fs"));
    var node_path_1 = __importDefault(require("node:path"));
    var node_os_1 = require("node:os");
    function isReadableDirectory(targetPath) {
      try {
        return node_fs_1.default.lstatSync(targetPath).isDirectory();
      } catch (_) {
        return false;
      }
    }
    function getAppPaths(appName) {
      const XDGAppPaths = require_xdg_app_paths();
      return XDGAppPaths(appName);
    }
    function getDataDirectories(appName) {
      return getAppPaths(appName).dataDirs();
    }
    function getDataPath() {
      return getDataDirectories("com.vercel.cli")[0];
    }
    function getCachePath() {
      const xdgCacheHome = process.env.XDG_CACHE_HOME;
      if (xdgCacheHome)
        return node_path_1.default.join(xdgCacheHome, "com.vercel.cli");
      return getAppPaths("com.vercel.cli").cache();
    }
    function getLegacyWindowsDataDirectory() {
      if (process.platform !== "win32" || process.env.XDG_DATA_HOME) {
        return void 0;
      }
      const appData = process.env.APPDATA || node_path_1.default.join((0, node_os_1.homedir)(), "AppData", "Roaming");
      return node_path_1.default.join(appData, "xdg.data", "com.vercel.cli");
    }
    function getGlobalPathConfig() {
      const vercelDirectories = getDataDirectories("com.vercel.cli");
      const legacyWindowsDirectory = getLegacyWindowsDataDirectory();
      const possibleConfigPaths = [
        ...vercelDirectories,
        // latest vercel directory
        // config and auth written through xdg-app-paths 5.5 on Windows
        ...legacyWindowsDirectory ? [legacyWindowsDirectory] : [],
        node_path_1.default.join((0, node_os_1.homedir)(), ".now"),
        // legacy config in user's home directory
        ...getDataDirectories("now")
        // legacy XDG directory
      ];
      return possibleConfigPaths.find((configPath) => isReadableDirectory(configPath)) || vercelDirectories[0];
    }
    function getConfigFilePath(configDir) {
      return node_path_1.default.join(configDir, "config.json");
    }
    function getAuthConfigFilePath(configDir) {
      return node_path_1.default.join(configDir, "auth.json");
    }
    function getDpopAuthConfigFilePath(configDir) {
      return node_path_1.default.join(configDir, "credentials.json");
    }
    function readGlobalConfigFlag(configPath, key) {
      try {
        const content = node_fs_1.default.readFileSync(configPath, "utf8").replace(/^\uFEFF/, "");
        const parsed = JSON.parse(content);
        if (parsed && typeof parsed === "object") {
          return parsed[key];
        }
      } catch {
      }
      return void 0;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/cli-files.js
var require_cli_files = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/cli-files.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var cli_files_exports = {};
    __export(cli_files_exports, {
      CRED_STORAGE_VALUES: () => CRED_STORAGE_VALUES,
      getConfigFilePath: () => getConfigFilePath,
      getGlobalPathConfig: () => getGlobalPathConfig,
      getLikelyEffectiveCredStorage: () => getLikelyEffectiveCredStorage,
      readGlobalConfigFile: () => readGlobalConfigFile,
      tryReadAuthConfig: () => tryReadAuthConfig,
      writeAuthConfig: () => writeAuthConfig
    });
    module2.exports = __toCommonJS(cli_files_exports);
    var import_node_fs = __toESM2(require("node:fs"));
    var import_node_path = __toESM2(require("node:path"));
    var cliConfigPaths = require_paths();
    var CRED_STORAGE_VALUES = [
      "auto",
      "file",
      "keyring"
    ];
    var DEFAULT_CRED_STORAGE = "file";
    var TOKEN_STORAGE_ENV = "VERCEL_TOKEN_STORAGE";
    function getGlobalPathConfig() {
      return cliConfigPaths.getGlobalPathConfig();
    }
    function getConfigFilePath(configDir) {
      return cliConfigPaths.getConfigFilePath(configDir);
    }
    var BYTE_ORDER_MARK = String.fromCharCode(65279);
    function readJsonFile(filePath) {
      const content = import_node_fs.default.readFileSync(filePath, "utf8");
      return JSON.parse(
        content.startsWith(BYTE_ORDER_MARK) ? content.slice(1) : content
      );
    }
    function isRecord(value) {
      return typeof value === "object" && value !== null && !Array.isArray(value);
    }
    function isOptionalString(value) {
      return typeof value === "undefined" || typeof value === "string";
    }
    function hasValidTokenFields(value) {
      return isOptionalString(value.token) && isOptionalString(value.refreshToken) && (typeof value.expiresAt === "undefined" || // JSON can hold a number too large for a double, which reads as Infinity.
      typeof value.expiresAt === "number" && Number.isFinite(value.expiresAt));
    }
    function isErrnoException(error) {
      return typeof error === "object" && error !== null && "code" in error;
    }
    function tryReadAuthConfig(configDir) {
      try {
        const value = readJsonFile(cliConfigPaths.getAuthConfigFilePath(configDir));
        return isRecord(value) && hasValidTokenFields(value) ? value : null;
      } catch {
        return null;
      }
    }
    function writeAuthConfig(configDir, authConfig) {
      if (!hasValidTokenFields({ ...authConfig })) {
        throw new TypeError("The login to save has a field of the wrong type.");
      }
      const content = {
        token: authConfig.token,
        refreshToken: authConfig.refreshToken,
        expiresAt: authConfig.expiresAt
      };
      const filePath = cliConfigPaths.getAuthConfigFilePath(configDir);
      const tempFilePath = import_node_path.default.join(
        configDir,
        `.${import_node_path.default.basename(filePath)}.${process.pid}.${Date.now()}.tmp`
      );
      import_node_fs.default.mkdirSync(configDir, { recursive: true });
      try {
        import_node_fs.default.writeFileSync(tempFilePath, `${JSON.stringify(content, null, 2)}
`, {
          encoding: "utf8",
          mode: 384
        });
        import_node_fs.default.renameSync(tempFilePath, filePath);
      } catch (error) {
        try {
          import_node_fs.default.rmSync(tempFilePath, { force: true });
        } catch {
        }
        throw error;
      }
    }
    function readGlobalConfigFile(configPath) {
      const value = readJsonFile(configPath);
      if (!isRecord(value)) {
        throw new TypeError("Expected the CLI config file to hold a JSON object.");
      }
      if (typeof value.dpopLogin !== "undefined" && typeof value.dpopLogin !== "boolean") {
        throw new TypeError(
          `Invalid value for \`dpopLogin\`: ${JSON.stringify(value.dpopLogin)}. Expected a boolean.`
        );
      }
      return value;
    }
    function parseCredStorage(value, source) {
      if (typeof value === "undefined") {
        return void 0;
      }
      if (CRED_STORAGE_VALUES.includes(value)) {
        return value;
      }
      throw new Error(
        `Invalid value for \`${source}\`: ${JSON.stringify(value)}. Expected one of: ${CRED_STORAGE_VALUES.map((storage) => JSON.stringify(storage)).join(", ")}.`
      );
    }
    function hasUsableTokenData(authConfig) {
      return Boolean(authConfig?.token || authConfig?.refreshToken);
    }
    function getLikelyEffectiveCredStorage(configDir) {
      let credStorage = parseCredStorage(
        process.env[TOKEN_STORAGE_ENV],
        TOKEN_STORAGE_ENV
      );
      if (typeof process.env[TOKEN_STORAGE_ENV] === "undefined") {
        try {
          credStorage = parseCredStorage(
            readGlobalConfigFile(getConfigFilePath(configDir)).credStorage,
            "credStorage"
          );
        } catch (error) {
          if (!(isErrnoException(error) && error.code === "ENOENT")) {
            throw error;
          }
        }
      }
      if (credStorage === "keyring") {
        return "keyring";
      }
      if (credStorage !== "auto") {
        return DEFAULT_CRED_STORAGE;
      }
      return hasUsableTokenData(tryReadAuthConfig(configDir)) ? "file" : "keyring";
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token-io.js
var require_token_io = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token-io.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var token_io_exports = {};
    __export(token_io_exports, {
      findRootDir: () => findRootDir,
      getUserDataDir: () => getUserDataDir
    });
    module2.exports = __toCommonJS(token_io_exports);
    var import_path = __toESM2(require("path"));
    var import_fs = __toESM2(require("fs"));
    var import_os = __toESM2(require("os"));
    var import_token_error = require_token_error();
    function findRootDir() {
      try {
        let dir = process.cwd();
        while (dir !== import_path.default.dirname(dir)) {
          const pkgPath = import_path.default.join(dir, ".vercel");
          if (import_fs.default.existsSync(pkgPath)) {
            return dir;
          }
          dir = import_path.default.dirname(dir);
        }
      } catch (_e) {
        throw new import_token_error.VercelOidcTokenError(
          "Token refresh only supported in node server environments"
        );
      }
      return null;
    }
    function getUserDataDir() {
      if (process.env.XDG_DATA_HOME) {
        return process.env.XDG_DATA_HOME;
      }
      switch (import_os.default.platform()) {
        case "darwin":
          return import_path.default.join(import_os.default.homedir(), "Library/Application Support");
        case "linux":
          return import_path.default.join(import_os.default.homedir(), ".local/share");
        case "win32":
          if (process.env.LOCALAPPDATA) {
            return process.env.LOCALAPPDATA;
          }
          return null;
        default:
          return null;
      }
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/oauth.js
var require_oauth = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/oauth.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var oauth_exports = {};
    __export(oauth_exports, {
      processTokenResponse: () => processTokenResponse,
      refreshTokenRequest: () => refreshTokenRequest
    });
    module2.exports = __toCommonJS(oauth_exports);
    var import_os = require("os");
    var VERCEL_ISSUER = "https://vercel.com";
    var VERCEL_CLI_CLIENT_ID = "cl_HYyOPBNtFMfHhaUn9L4QPfTZz6TP47bp";
    var userAgent = `@vercel/oidc node-${process.version} ${(0, import_os.platform)()} (${(0, import_os.arch)()}) ${(0, import_os.hostname)()}`;
    var _tokenEndpoint = null;
    async function getTokenEndpoint() {
      if (_tokenEndpoint) {
        return _tokenEndpoint;
      }
      const discoveryUrl = `${VERCEL_ISSUER}/.well-known/openid-configuration`;
      const response = await fetch(discoveryUrl, {
        headers: { "user-agent": userAgent }
      });
      if (!response.ok) {
        throw new Error("Failed to discover OAuth endpoints");
      }
      const metadata = await response.json();
      if (!metadata || typeof metadata.token_endpoint !== "string") {
        throw new Error("Invalid OAuth discovery response");
      }
      const endpoint = metadata.token_endpoint;
      _tokenEndpoint = endpoint;
      return endpoint;
    }
    async function refreshTokenRequest(options) {
      const tokenEndpoint = await getTokenEndpoint();
      return await fetch(tokenEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "user-agent": userAgent
        },
        body: new URLSearchParams({
          client_id: VERCEL_CLI_CLIENT_ID,
          grant_type: "refresh_token",
          ...options
        })
      });
    }
    async function processTokenResponse(response) {
      const json = await response.json();
      if (!response.ok) {
        const errorMsg = typeof json === "object" && json && "error" in json ? String(json.error) : "Token refresh failed";
        return [new Error(errorMsg)];
      }
      if (typeof json !== "object" || json === null) {
        return [new Error("Invalid token response")];
      }
      if (typeof json.access_token !== "string") {
        return [new Error("Missing access_token in response")];
      }
      if (json.token_type !== "Bearer") {
        return [new Error("Invalid token_type in response")];
      }
      if (typeof json.expires_in !== "number") {
        return [new Error("Missing expires_in in response")];
      }
      return [null, json];
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/auth-errors.js
var require_auth_errors = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/auth-errors.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var auth_errors_exports = {};
    __export(auth_errors_exports, {
      AccessTokenMissingError: () => AccessTokenMissingError2,
      RefreshAccessTokenFailedError: () => RefreshAccessTokenFailedError2,
      VercelAppTokenError: () => VercelAppTokenError2
    });
    module2.exports = __toCommonJS(auth_errors_exports);
    var AccessTokenMissingError2 = class extends Error {
      constructor() {
        super(
          "No authentication found. Please log in with the Vercel CLI (vercel login)."
        );
        this.name = "AccessTokenMissingError";
      }
    };
    var RefreshAccessTokenFailedError2 = class extends Error {
      constructor(cause) {
        super("Failed to refresh authentication token.");
        this.name = "RefreshAccessTokenFailedError";
        if (cause !== void 0) {
          this.cause = cause;
        }
      }
    };
    var VercelAppTokenError2 = class extends Error {
      constructor(message, options = {}) {
        super(message);
        this.name = "VercelAppTokenError";
        this.code = options.code;
        this.status = options.status;
        this.retryAfterMs = options.retryAfterMs;
      }
    };
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token-util.js
var require_token_util = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token-util.js"(exports2, module2) {
    "use strict";
    var __create2 = Object.create;
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __getProtoOf2 = Object.getPrototypeOf;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps2(
      // If the importer is in node compatibility mode or this is not an ESM
      // file that has been converted to a CommonJS file using a Babel-
      // compatible transform (i.e. "__esModule" has not been set), then set
      // "default" to the CommonJS "module.exports" for node compatibility.
      isNodeMode || !mod || !mod.__esModule ? __defProp2(target, "default", { value: mod, enumerable: true }) : target,
      mod
    ));
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var token_util_exports = {};
    __export(token_util_exports, {
      assertVercelOidcTokenResponse: () => assertVercelOidcTokenResponse,
      findProjectInfo: () => findProjectInfo,
      getTokenPayload: () => getTokenPayload,
      getVercelOidcToken: () => getVercelOidcToken3,
      getVercelOidcTokenFromCli: () => getVercelOidcTokenFromCli,
      getVercelToken: () => getVercelToken2,
      isExpired: () => isExpired,
      loadToken: () => loadToken,
      saveToken: () => saveToken
    });
    module2.exports = __toCommonJS(token_util_exports);
    var path = __toESM2(require("path"));
    var fs = __toESM2(require("fs"));
    var import_cli_exec = require_dist();
    var import_cli_files = require_cli_files();
    var import_token_error = require_token_error();
    var import_token_io = require_token_io();
    var import_oauth = require_oauth();
    var import_auth_errors = require_auth_errors();
    async function getVercelToken2(options) {
      const configDir = (0, import_cli_files.getGlobalPathConfig)();
      const authConfig = (0, import_cli_files.tryReadAuthConfig)(configDir);
      if (!authConfig || !authConfig.token && !authConfig.refreshToken) {
        throw new import_auth_errors.AccessTokenMissingError();
      }
      if (isValidAccessToken(authConfig, options?.expirationBufferMs)) {
        return authConfig.token;
      }
      if (!authConfig.refreshToken) {
        (0, import_cli_files.writeAuthConfig)(configDir, {});
        throw new import_auth_errors.RefreshAccessTokenFailedError("No refresh token available");
      }
      try {
        const tokenResponse = await (0, import_oauth.refreshTokenRequest)({
          refresh_token: authConfig.refreshToken
        });
        const [tokensError, tokens] = await (0, import_oauth.processTokenResponse)(tokenResponse);
        if (tokensError || !tokens) {
          (0, import_cli_files.writeAuthConfig)(configDir, {});
          throw new import_auth_errors.RefreshAccessTokenFailedError(tokensError);
        }
        const updatedConfig = {
          token: tokens.access_token,
          expiresAt: Math.floor(Date.now() / 1e3) + tokens.expires_in,
          refreshToken: tokens.refresh_token || authConfig.refreshToken
        };
        (0, import_cli_files.writeAuthConfig)(configDir, updatedConfig);
        return updatedConfig.token;
      } catch (error) {
        (0, import_cli_files.writeAuthConfig)(configDir, {});
        if (error instanceof import_auth_errors.AccessTokenMissingError || error instanceof import_auth_errors.RefreshAccessTokenFailedError) {
          throw error;
        }
        throw new import_auth_errors.RefreshAccessTokenFailedError(error);
      }
    }
    function isValidAccessToken(authConfig, expirationBufferMs = 0) {
      if (!authConfig.token)
        return false;
      if (typeof authConfig.expiresAt !== "number")
        return true;
      const nowInSeconds = Math.floor(Date.now() / 1e3);
      const bufferInSeconds = expirationBufferMs / 1e3;
      return authConfig.expiresAt >= nowInSeconds + bufferInSeconds;
    }
    var CLI_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
    function assertCliId(value, kind) {
      if (!CLI_ID_PATTERN.test(value)) {
        throw new import_token_error.VercelOidcTokenError(
          `Failed to refresh OIDC token: ${JSON.stringify(value)} is not a valid ${kind} ID or name. Try re-linking your project with \`vc link\``
        );
      }
    }
    async function getVercelOidcTokenFromCli(projectId, teamId) {
      assertCliId(projectId, "project");
      if (teamId) {
        assertCliId(teamId, "team");
      }
      const args = ["project", "token", projectId, "--format=json"];
      if (teamId) {
        args.push("--scope", teamId);
      }
      try {
        const { stdout } = await (0, import_cli_exec.execVercelCli)(args, { localBin: false });
        let parsedOutput;
        if (typeof stdout !== "string") {
          throw new import_token_error.VercelOidcTokenError(
            "Failed to refresh OIDC token: `vercel project token` did not return stdout"
          );
        }
        try {
          parsedOutput = JSON.parse(stdout);
        } catch {
          throw new import_token_error.VercelOidcTokenError(
            "Failed to refresh OIDC token: `vercel project token` returned invalid JSON: " + stdout
          );
        }
        assertVercelOidcTokenResponse(parsedOutput);
        return parsedOutput;
      } catch (error) {
        if (error instanceof import_token_error.VercelOidcTokenError) {
          throw error;
        }
        let message = error instanceof Error ? error.message : "";
        const stderr = error instanceof import_cli_exec.VercelCliError ? error.stderr?.trim() : void 0;
        if (stderr && !message.includes(stderr)) {
          message = `${message}
${stderr}`.trim();
        }
        throw new import_token_error.VercelOidcTokenError(
          message ? `Failed to refresh OIDC token with the Vercel CLI: ${message}` : "Failed to refresh OIDC token with the Vercel CLI",
          error
        );
      }
    }
    async function getVercelOidcToken3(authToken, projectId, teamId) {
      const url = `https://api.vercel.com/v1/projects/${projectId}/token?source=vercel-oidc-refresh${teamId ? `&teamId=${teamId}` : ""}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authToken}`
        }
      });
      if (!res.ok) {
        throw new import_token_error.VercelOidcTokenError(
          `Failed to refresh OIDC token: ${res.statusText}`
        );
      }
      const tokenRes = await res.json();
      assertVercelOidcTokenResponse(tokenRes);
      return tokenRes;
    }
    function assertVercelOidcTokenResponse(res) {
      if (!res || typeof res !== "object") {
        throw new TypeError("Vercel OIDC token is malformed. Expected an object.");
      }
      if (!("token" in res) || typeof res.token !== "string") {
        throw new TypeError(
          "Vercel OIDC token is malformed. Expected a string-valued token property."
        );
      }
    }
    function findProjectInfo() {
      const dir = (0, import_token_io.findRootDir)();
      if (!dir) {
        throw new import_token_error.VercelOidcTokenError(
          "Unable to find project root directory. Have you linked your project with `vc link?`"
        );
      }
      const prjPath = path.join(dir, ".vercel", "project.json");
      if (!fs.existsSync(prjPath)) {
        throw new import_token_error.VercelOidcTokenError(
          "project.json not found, have you linked your project with `vc link?`"
        );
      }
      const prj = JSON.parse(fs.readFileSync(prjPath, "utf8"));
      if (typeof prj.projectId !== "string" && typeof prj.orgId !== "string") {
        throw new TypeError(
          "Expected a string-valued projectId property. Try running `vc link` to re-link your project."
        );
      }
      return { projectId: prj.projectId, teamId: prj.orgId };
    }
    function getTokenCachePath(dir, projectId) {
      assertCliId(projectId, "project");
      return path.join(dir, "com.vercel.token", `${projectId}.json`);
    }
    function saveToken(token, projectId) {
      const dir = (0, import_token_io.getUserDataDir)();
      if (!dir) {
        throw new import_token_error.VercelOidcTokenError(
          "Unable to find user data directory. Please reach out to Vercel support."
        );
      }
      const tokenPath = getTokenCachePath(dir, projectId);
      const tokenJson = JSON.stringify(token);
      fs.mkdirSync(path.dirname(tokenPath), { mode: 504, recursive: true });
      fs.writeFileSync(tokenPath, tokenJson);
      fs.chmodSync(tokenPath, 432);
      return;
    }
    function loadToken(projectId) {
      const dir = (0, import_token_io.getUserDataDir)();
      if (!dir) {
        throw new import_token_error.VercelOidcTokenError(
          "Unable to find user data directory. Please reach out to Vercel support."
        );
      }
      const tokenPath = getTokenCachePath(dir, projectId);
      if (!fs.existsSync(tokenPath)) {
        return null;
      }
      const token = JSON.parse(fs.readFileSync(tokenPath, "utf8"));
      assertVercelOidcTokenResponse(token);
      return token;
    }
    function getTokenPayload(token) {
      const tokenParts = token.split(".");
      if (tokenParts.length !== 3) {
        throw new import_token_error.VercelOidcTokenError("Invalid token.");
      }
      const base64 = tokenParts[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = base64.padEnd(
        base64.length + (4 - base64.length % 4) % 4,
        "="
      );
      return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
    }
    function isExpired(token, bufferMs = 0) {
      return token.exp * 1e3 < Date.now() + bufferMs;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token.js
var require_token = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/token.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var token_exports = {};
    __export(token_exports, {
      refreshToken: () => refreshToken
    });
    module2.exports = __toCommonJS(token_exports);
    var import_cli_files = require_cli_files();
    var import_cli_exec = require_dist();
    var import_token_error = require_token_error();
    var import_token_util = require_token_util();
    async function refreshToken(options) {
      let projectId = options?.project;
      let teamId = options?.team;
      if (!projectId && !teamId) {
        const projectInfo = (0, import_token_util.findProjectInfo)();
        projectId = projectInfo.projectId;
        teamId = projectInfo.teamId;
      } else if (!projectId || !teamId) {
        const projectInfo = (0, import_token_util.findProjectInfo)();
        projectId = projectId ?? projectInfo.projectId;
        teamId = teamId ?? projectInfo.teamId;
      }
      if (!projectId) {
        throw new import_token_error.VercelOidcTokenError(
          "Failed to refresh OIDC token: No project specified. Try re-linking your project with `vc link`"
        );
      }
      let maybeToken = (0, import_token_util.loadToken)(projectId);
      if (!maybeToken || (0, import_token_util.isExpired)((0, import_token_util.getTokenPayload)(maybeToken.token), options?.expirationBufferMs)) {
        try {
          maybeToken = await (0, import_token_util.getVercelOidcTokenFromCli)(projectId, teamId);
        } catch (error) {
          if (!isCliCompatibilityFailure(error) || requiresCliLogin()) {
            throw error;
          }
          const authToken = await (0, import_token_util.getVercelToken)({
            expirationBufferMs: options?.expirationBufferMs
          });
          maybeToken = await (0, import_token_util.getVercelOidcToken)(authToken, projectId, teamId);
        }
        if (!maybeToken) {
          throw new import_token_error.VercelOidcTokenError("Failed to refresh OIDC token");
        }
        (0, import_token_util.saveToken)(maybeToken, projectId);
      }
      process.env.VERCEL_OIDC_TOKEN = maybeToken.token;
      return;
    }
    function isCliCompatibilityFailure(error) {
      return error instanceof import_token_error.VercelOidcTokenError && error.cause instanceof import_cli_exec.VercelCliError && (error.cause.code === "VERCEL_CLI_NOT_FOUND" || error.cause.code === "VERCEL_CLI_ERRORED");
    }
    function requiresCliLogin() {
      const configDir = (0, import_cli_files.getGlobalPathConfig)();
      if (process.env.__VERCEL_FF_DPOP === "1" || (0, import_cli_files.getLikelyEffectiveCredStorage)(configDir) === "keyring") {
        return true;
      }
      if (process.env.__VERCEL_FF_DPOP === "0") {
        return false;
      }
      try {
        return (0, import_cli_files.readGlobalConfigFile)((0, import_cli_files.getConfigFilePath)(configDir)).dpopLogin === true;
      } catch (error) {
        if (error.code === "ENOENT") {
          return false;
        }
        throw error;
      }
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-with-refresh.js
var require_get_vercel_oidc_token_with_refresh = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-with-refresh.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var get_vercel_oidc_token_with_refresh_exports = {};
    __export(get_vercel_oidc_token_with_refresh_exports, {
      getVercelOidcToken: () => getVercelOidcToken3
    });
    module2.exports = __toCommonJS(get_vercel_oidc_token_with_refresh_exports);
    var import_promises = require("node:fs/promises");
    var import_exchange_vercel_oidc_token = require_exchange_vercel_oidc_token();
    var import_get_context = require_get_context();
    var import_get_vercel_oidc_token_sync = require_get_vercel_oidc_token_sync();
    var import_token_error = require_token_error();
    async function getVercelOidcToken3(options) {
      let token = "";
      let err;
      const tokenFromFile = (0, import_get_context.getContext)().headers?.["x-vercel-oidc-token"] ? null : await tryOidcTokenFromFile();
      try {
        token = tokenFromFile ?? (0, import_get_vercel_oidc_token_sync.getVercelOidcTokenSync)();
      } catch (error) {
        err = error;
      }
      try {
        const [{ getTokenPayload, isExpired }, { refreshToken }] = await Promise.all([
          await Promise.resolve().then(() => __toESM(require_token_util())),
          await Promise.resolve().then(() => __toESM(require_token()))
        ]);
        if (!token || isExpired(getTokenPayload(token), options?.expirationBufferMs)) {
          await refreshToken(options);
          token = (0, import_get_vercel_oidc_token_sync.getVercelOidcTokenSync)();
        }
      } catch (error) {
        let message = err instanceof Error ? err.message : "";
        if (error instanceof Error) {
          message = `${message}
${error.message}`;
        }
        if (message) {
          throw new import_token_error.VercelOidcTokenError(message);
        }
        throw error;
      }
      if (options?.audience) {
        token = await (0, import_exchange_vercel_oidc_token.exchangePlatformVercelOidcToken)({
          token,
          audience: options.audience,
          jti: options.jti,
          skipCache: options.skipCache,
          signal: options.signal,
          expirationBufferMs: options.expirationBufferMs
        });
      }
      return token;
    }
    async function tryOidcTokenFromFile() {
      const tokenFile = process.env.VERCEL_OIDC_TOKEN_FILE;
      if (!tokenFile) {
        return null;
      }
      const token = (await (0, import_promises.readFile)(tokenFile, "utf8")).trim();
      if (!token) {
        throw new import_token_error.VercelOidcTokenError(
          `The Vercel OIDC token file is empty: ${tokenFile}`
        );
      }
      return token;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/create-vercel-app-token-provider.js
var require_create_vercel_app_token_provider = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/create-vercel-app-token-provider.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var create_vercel_app_token_provider_exports = {};
    __export(create_vercel_app_token_provider_exports, {
      createVercelAppAuthHeaders: () => createVercelAppAuthHeaders2,
      createVercelAppTokenProvider: () => createVercelAppTokenProvider2
    });
    module2.exports = __toCommonJS(create_vercel_app_token_provider_exports);
    var import_auth_errors = require_auth_errors();
    var import_until_aborted = require_until_aborted();
    var import_version = require_version();
    var TOKEN_ENDPOINT = "https://api.vercel.com/login/oauth/token";
    var OIDC_BEARER_ASSERTION_TYPE = "urn:vercel:params:oauth:client-assertion-type:oidc-bearer";
    var DEFAULT_EXPIRATION_BUFFER_MS = 6e4;
    var REQUEST_TIMEOUT_MS = 3e4;
    var RETRY_DELAY_MS = 5e3;
    var MAX_RETRY_DELAY_MS = 3e4;
    var MAX_RETRY_AFTER_MS = 3e5;
    function createVercelAppTokenProvider2(options) {
      const { clientId, teamId } = options;
      if (!clientId) {
        throw new TypeError("`clientId` is required.");
      }
      if (options.oidcToken === void 0 === (options.clientSecret === void 0)) {
        throw new TypeError("Pass exactly one of `oidcToken` or `clientSecret`.");
      }
      if (options.clientSecret !== void 0 && !options.clientSecret) {
        throw new TypeError("`clientSecret` must not be empty.");
      }
      if (options.oidcToken === "") {
        throw new TypeError("`oidcToken` must not be empty.");
      }
      const bufferMs = options.expirationBufferMs ?? DEFAULT_EXPIRATION_BUFFER_MS;
      if (!(bufferMs >= 0)) {
        throw new TypeError("`expirationBufferMs` must be 0 or more.");
      }
      let cached;
      let pending;
      let failure;
      let failures = 0;
      async function getNewToken() {
        try {
          const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
          const auth = options.clientSecret !== void 0 ? { clientSecret: options.clientSecret } : {
            oidcToken: await (0, import_until_aborted.untilAborted)(
              readOidcToken(options.oidcToken),
              signal
            )
          };
          const requestedAt = Date.now();
          const { accessToken, expiresIn } = await requestVercelAppToken({
            clientId,
            teamId: teamId || ("oidcToken" in auth ? getOwnerId(auth.oidcToken) : void 0),
            auth,
            signal
          });
          const lifetimeMs = expiresIn * 1e3;
          const expiresAt = requestedAt + lifetimeMs;
          const refreshMs = Math.min(bufferMs, lifetimeMs / 2);
          cached = {
            token: accessToken,
            expiresAt,
            refreshAt: expiresAt - refreshMs,
            waitAt: expiresAt - refreshMs / 2
          };
          failure = void 0;
          failures = 0;
          return accessToken;
        } catch (error) {
          failures += 1;
          failure = {
            error,
            retryAt: Date.now() + getRetryDelayMs(failures, error)
          };
          if (cached !== void 0 && Date.now() < cached.expiresAt) {
            return cached.token;
          }
          throw error;
        }
      }
      return () => {
        const now = Date.now();
        if (cached !== void 0 && now < cached.refreshAt) {
          return Promise.resolve(cached.token);
        }
        const validToken = cached !== void 0 && now < cached.expiresAt ? cached.token : void 0;
        if (pending === void 0 && failure !== void 0 && now < failure.retryAt) {
          return validToken !== void 0 ? Promise.resolve(validToken) : Promise.reject(failure.error);
        }
        if (pending === void 0) {
          pending = getNewToken().finally(() => {
            pending = void 0;
          });
          pending.catch(() => {
          });
        }
        if (cached === void 0 || now >= cached.expiresAt) {
          return pending;
        }
        if (now < cached.waitAt) {
          return Promise.resolve(cached.token);
        }
        return waitAtMost(pending, (cached.expiresAt - now) / 2, cached.token);
      };
    }
    function createVercelAppAuthHeaders2(options) {
      const getVercelAppToken = createVercelAppTokenProvider2(options);
      return async () => ({
        authorization: `Bearer ${await getVercelAppToken()}`
      });
    }
    function getRetryDelayMs(failures, error) {
      const backoffMs = Math.min(RETRY_DELAY_MS * 2 ** (failures - 1), MAX_RETRY_DELAY_MS) * (0.5 + Math.random());
      const retryAfterMs = error instanceof import_auth_errors.VercelAppTokenError && error.retryAfterMs !== void 0 ? Math.min(error.retryAfterMs, MAX_RETRY_AFTER_MS) : 0;
      return Math.max(backoffMs, retryAfterMs);
    }
    function parseRetryAfterMs(value) {
      if (value === null || !value.trim()) {
        return void 0;
      }
      const seconds = Number(value);
      if (Number.isFinite(seconds)) {
        return Math.max(0, seconds * 1e3);
      }
      const date = Date.parse(value);
      return Number.isNaN(date) ? void 0 : Math.max(0, date - Date.now());
    }
    var VERCEL_OIDC_ISSUER = "https://oidc.vercel.com";
    function getOwnerId(oidcToken) {
      const payload = oidcToken.split(".")[1];
      if (!payload) {
        return void 0;
      }
      try {
        const claims = asRecord(
          JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))
        );
        const iss = asString(claims?.iss);
        if (iss !== VERCEL_OIDC_ISSUER && !iss?.startsWith(`${VERCEL_OIDC_ISSUER}/`)) {
          return void 0;
        }
        const ownerId = asString(claims?.owner_id);
        return ownerId?.startsWith("team_") ? ownerId : void 0;
      } catch {
        return void 0;
      }
    }
    function waitAtMost(promise, ms, fallback) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(fallback), ms);
        promise.then(
          (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          (error) => {
            clearTimeout(timer);
            reject(error);
          }
        );
      });
    }
    async function readOidcToken(oidcToken) {
      const token = typeof oidcToken === "function" ? await oidcToken() : oidcToken;
      if (typeof token !== "string" || !token.trim()) {
        throw new import_auth_errors.VercelAppTokenError("The OIDC token is empty.");
      }
      return token.trim();
    }
    async function requestVercelAppToken({
      clientId,
      teamId,
      auth,
      signal
    }) {
      const form = new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId
      });
      if ("clientSecret" in auth) {
        form.set("client_secret", auth.clientSecret);
      } else {
        form.set("client_assertion_type", OIDC_BEARER_ASSERTION_TYPE);
        form.set("client_assertion", auth.oidcToken);
      }
      if (teamId) {
        form.set("team_id", teamId);
      }
      const response = await fetch(TOKEN_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": `@vercel/oidc@${import_version.version}`
        },
        body: form,
        signal
      });
      let data;
      try {
        data = await response.json();
      } catch (error) {
        if (response.ok && !(error instanceof SyntaxError)) {
          throw error;
        }
        data = void 0;
      }
      if (!response.ok) {
        throw createErrorFromResponse(response, data);
      }
      if (!data || typeof data !== "object") {
        throw new import_auth_errors.VercelAppTokenError(
          "Failed to get a Vercel App token: response was not a JSON object",
          { status: response.status }
        );
      }
      const body = data;
      if (typeof body.access_token !== "string" || !body.access_token) {
        throw new import_auth_errors.VercelAppTokenError(
          "Failed to get a Vercel App token: response did not contain an access token",
          { status: response.status }
        );
      }
      if (typeof body.token_type !== "string" || body.token_type.toLowerCase() !== "bearer") {
        throw new import_auth_errors.VercelAppTokenError(
          "Failed to get a Vercel App token: response did not contain a Bearer token",
          { status: response.status }
        );
      }
      const expiresIn = typeof body.expires_in === "number" && Number.isFinite(body.expires_in) && body.expires_in > 0 ? body.expires_in : 0;
      return { accessToken: body.access_token, expiresIn };
    }
    function createErrorFromResponse(response, data) {
      const body = asRecord(data);
      const apiError = asRecord(body?.error);
      const code = asString(body?.error) ?? asString(apiError?.code);
      const description = asString(body?.error_description) ?? asString(apiError?.message);
      const reason = [code, description].filter(Boolean).join(": ") || response.statusText || "unknown error";
      return new import_auth_errors.VercelAppTokenError(
        `Failed to get a Vercel App token (HTTP ${response.status}): ${reason}`,
        {
          code,
          status: response.status,
          retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after"))
        }
      );
    }
    function asRecord(value) {
      return value && typeof value === "object" ? value : void 0;
    }
    function asString(value) {
      return typeof value === "string" ? value : void 0;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/oidc-token-file.js
var require_oidc_token_file = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/oidc-token-file.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var oidc_token_file_exports = {};
    __export(oidc_token_file_exports, {
      oidcTokenFromFile: () => oidcTokenFromFile2
    });
    module2.exports = __toCommonJS(oidc_token_file_exports);
    var import_promises = require("node:fs/promises");
    var import_auth_errors = require_auth_errors();
    function oidcTokenFromFile2(filePath) {
      if (!filePath) {
        throw new TypeError("`filePath` is required.");
      }
      let pendingRead;
      return () => {
        pendingRead ??= readTokenFile(filePath).finally(() => {
          pendingRead = void 0;
        });
        return pendingRead;
      };
    }
    async function readTokenFile(filePath) {
      const token = (await (0, import_promises.readFile)(filePath, "utf8")).trim();
      if (!token) {
        throw new import_auth_errors.VercelAppTokenError(`The OIDC token file is empty: ${filePath}`);
      }
      return token;
    }
  }
});

// ../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/index.js
var require_dist2 = __commonJS({
  "../../workspace/stack_deploy/vc31/apibuild/node_modules/@vercel/oidc/dist/index.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var src_exports = {};
    __export(src_exports, {
      AccessTokenMissingError: () => import_auth_errors.AccessTokenMissingError,
      RefreshAccessTokenFailedError: () => import_auth_errors.RefreshAccessTokenFailedError,
      VercelAppTokenError: () => import_auth_errors.VercelAppTokenError,
      createVercelAppAuthHeaders: () => import_create_vercel_app_token_provider.createVercelAppAuthHeaders,
      createVercelAppTokenProvider: () => import_create_vercel_app_token_provider.createVercelAppTokenProvider,
      exchangeVercelOidcToken: () => import_exchange_vercel_oidc_token.exchangeVercelOidcToken,
      getContext: () => import_get_context.getContext,
      getVercelOidcToken: () => import_get_vercel_oidc_token_with_refresh.getVercelOidcToken,
      getVercelOidcTokenSync: () => import_get_vercel_oidc_token_sync.getVercelOidcTokenSync,
      getVercelToken: () => import_token_util.getVercelToken,
      oidcTokenFromFile: () => import_oidc_token_file.oidcTokenFromFile
    });
    module2.exports = __toCommonJS(src_exports);
    var import_get_vercel_oidc_token_with_refresh = require_get_vercel_oidc_token_with_refresh();
    var import_get_vercel_oidc_token_sync = require_get_vercel_oidc_token_sync();
    var import_get_context = require_get_context();
    var import_auth_errors = require_auth_errors();
    var import_exchange_vercel_oidc_token = require_exchange_vercel_oidc_token();
    var import_token_util = require_token_util();
    var import_create_vercel_app_token_provider = require_create_vercel_app_token_provider();
    var import_oidc_token_file = require_oidc_token_file();
  }
});

// api_src/connect4-rules.js
var require_connect4_rules = __commonJS({
  "api_src/connect4-rules.js"(exports2, module2) {
    "use strict";
    function emptyBoard() {
      return Array.from({ length: 7 }, () => []);
    }
    function linesThrough(board2, col, row) {
      const who = board2[col][row];
      const winning = [];
      const seen = /* @__PURE__ */ new Set();
      for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        const line = [[col, row]];
        for (const dir of [-1, 1]) {
          let c = col + dc * dir;
          let r = row + dr * dir;
          while (c >= 0 && c < 7 && r >= 0 && r < 6 && board2[c][r] === who) {
            line.push([c, r]);
            c += dc * dir;
            r += dr * dir;
          }
        }
        if (line.length >= 4) {
          for (const cell of line) {
            const k = cell.join(",");
            if (!seen.has(k)) {
              seen.add(k);
              winning.push(cell);
            }
          }
        }
      }
      return winning;
    }
    function replay2(moves, color, resigned = false) {
      if (typeof moves !== "string" || moves.length > 42 || !/^[1-7]*$/.test(moves)) return null;
      const board2 = emptyBoard();
      let winner = null;
      let line = [];
      for (let i = 0; i < moves.length; i++) {
        if (winner !== null) return null;
        const c = moves.charCodeAt(i) - 49;
        if (board2[c].length >= 6) return null;
        const who = i % 2 === 0 ? 0 : 1;
        board2[c].push(who);
        line = linesThrough(board2, c, board2[c].length - 1);
        if (line.length) winner = who;
      }
      let result = null;
      if (winner !== null) result = winner === color ? "win" : "loss";
      else if (moves.length === 42) result = "draw";
      else if (resigned) result = "loss";
      return { board: board2, result, line, winner, turn: moves.length % 2 };
    }
    module2.exports = { replay: replay2, linesThrough };
  }
});

// api_src/connect4-engine.js
var require_connect4_engine = __commonJS({
  "api_src/connect4-engine.js"(exports2, module2) {
    "use strict";
    var zlib = require("node:zlib");
    var wasm = "AGFzbQEAAAABFwVgAABgAX8Bf2AAAX9gAAF8YAJ/fwF/AwkIAAECAwIEAgIEBQFwAQEBBQMBAAIGCAF/AUGAgAQLBz0HBm1lbW9yeQIABXJlc2V0AAAEcGxheQABBXZhbHVlAAIFY291bnQAAwZjaG9vc2UABghldmFsdWF0ZQAHCrYgCOsBAQF/AkBBAC0AoICEgAANAEGACEAAIQBBAEKAgICAgIA/NwPggISAAEEAQoCAgICAPzcD2ICEgABBAEKAgICAPzcD0ICEgABBAEKAgIA/NwPIgISAAEEAQoCAPzcDwICEgABBAEKAPzcDuICEgABBAEI/NwOwgISAAEEAQQE6AKCAhIAAQQAgAEEQdDYCpICEgABBAEEAKQPogISAAEKBgYGBgYEBhDcD6ICEgABBAEEAKQPwgISAAEK/v7+/v78/hDcD8ICEgAALQQBCADcDgIGEgABBAEIANwP4gISAAEEAQQA2AoiBhIAAC+oBAgJ/A35BACEBAkAgAEEGSw0AQQAoAoiBhIAAIgJBKUoNAEEAIQFBACkDgIGEgAAiA0EAKQP4gISAAIUiBEIBiCAEgyIFQgKIIAWDQgBSDQAgBEIHiCAEgyIFQg6IIAWDQgBSDQAgBEIGiCAEgyIFQgyIIAWDQgBSDQAgBEIIiCAEgyIFQhCIIAWDQgBSDQBBACEBQQApA+iAhIAAIAN8QQApA/CAhIAAgyAAQQN0KQOwgISAAIMiBVANAEEAIAQ3A/iAhIAAQQAgBSADhDcDgIGEgABBASEBQQAgAkEBajYCiIGEgAALIAELCwBBACgCjIGEgAALDABBACkDkIGEgAC5C/ENBQF/Bn4DfwF+A39BAEIANwOQgYSAAAJAAkBBACgCiIGEgAAiAEEpSg0AQQApA4CBhIAAIgFBACkD+ICEgAAiAoUiA0IBiCADgyIEQgKIIASDQgBSDQAgA0IHiCADgyIEQg6IIASDQgBSDQAgA0IGiCADgyIEQgyIIASDQgBSDQAgA0IIiCADgyIDQhCIIAODQgBSDQACQAJAAkACQAJAQQApA+iAhIAAIgUgAXxBACkD8ICEgAAiBoMiBEEAKQPIgISAAIMiA1ANAEEDIQcgAyAChCIDQgGIIAODIgFCAoggAYNCAFINASADQgeIIAODIgFCDoggAYNCAFINASADQgaIIAODIgFCDIggAYNCAFINASADQgiIIAODIgNCEIggA4NCAFINAQsCQCAEQQApA8CAhIAAgyIDUA0AQQIhByADIAKEIgNCAYggA4MiAUICiCABg0IAUg0BIANCB4ggA4MiAUIOiCABg0IAUg0BIANCBoggA4MiAUIMiCABg0IAUg0BIANCCIggA4MiA0IQiCADg0IAUg0BCwJAIARBACkD0ICEgACDIgNQDQBBBCEHIAMgAoQiA0IBiCADgyIBQgKIIAGDQgBSDQEgA0IHiCADgyIBQg6IIAGDQgBSDQEgA0IGiCADgyIBQgyIIAGDQgBSDQEgA0IIiCADgyIDQhCIIAODQgBSDQELAkAgBEEAKQO4gISAAIMiA1ANAEEBIQcgAyAChCIDQgGIIAODIgFCAoggAYNCAFINASADQgeIIAODIgFCDoggAYNCAFINASADQgaIIAODIgFCDIggAYNCAFINASADQgiIIAODIgNCEIggA4NCAFINAQsCQCAEQQApA9iAhIAAgyIDUA0AQQUhByADIAKEIgNCAYggA4MiAUICiCABg0IAUg0BIANCB4ggA4MiAUIOiCABg0IAUg0BIANCBoggA4MiAUIMiCABg0IAUg0BIANCCIggA4MiA0IQiCADg0IAUg0BCwJAIARBACkDsICEgACDIgNQDQBBACEHIAMgAoQiA0IBiCADgyIBQgKIIAGDQgBSDQEgA0IHiCADgyIBQg6IIAGDQgBSDQEgA0IGiCADgyIBQgyIIAGDQgBSDQEgA0IIiCADgyIDQhCIIAODQgBSDQELAkAgBEEAKQPggISAAIMiA1ANAEEGIQcgAyAChCIDQgGIIAODIgRCAoggBINCAFINASADQgeIIAODIgRCDoggBINCAFINASADQgaIIAODIgRCDIggBINCAFINASADQgiIIAODIgNCEIggA4NCAFINAQtBASEHQQBBARCFgICAAEEATA0BQSsgAGtBAXYhCAwCC0EAQSsgAGtBAXY2AoyBhIAAIAcPC0EAIQdBfyEIQX9BABCFgICAAEF/Sg0BQQBBKiAAa0EBdmshBwsgByAITg0AA0AgCCAHa0EBdiAHaiIAIABBAWoQhYCAgAAiCSAHIAkgAEoiABsiByAIIAkgABsiCEgNAAsLQQAgBzYCjIGEgAACQEEAKAKkgISAACAFQQApA4CBhIAAIgp8IgRBACkD+ICEgAAiBXwiA0IchkKAgICAgP8AgyADQoCAgP8Ag4QgA0IqhkKAgICAgID/AIOEIANCDoZCgICAgP8Ag4QgA0IOiEKAgP8Ag4QgA0IciEKA/wCDhCADQiqIQv8Ag4QiAiADIAIgA1QiCBsiA0KV+Kn6l7fem55/fkIqiKdBBHRqIgApAwAgA1INAEEGIAAsAAoiAGsgACAAQX9KGyAAIAgbIgBBBksNACAEIABBA3QpA7CAhIAAgyAGgyIDUA0AQQAgBSAKhTcD+ICEgABBACADIAqENwOAgYSAAEEAQQAoAoiBhIAAIghBAWo2AoiBhIAAQQAgB2siCUEBIAdrEIWAgIAAIQtBACAKNwOAgYSAAEEAIAU3A/iAhIAAQQAgCDYCiIGEgAAgCyAJTA0CCyAEIAaDIQEgBSAKhSEGQQEgB2shC0EAIAdrIQlBZCEIA0ACQCAIQZyAhIAAaigCACIAQQN0QbCAhIAAaikDACABgyIEUA0AAkACQCAFIASEIgNCAYggA4MiAkICiCACg0IAUg0AIANCB4ggA4MiAkIOiCACg0IAUg0AIANCBoggA4MiAkIMiCACg0IAUg0AIANCCIggA4MiA0IQiCADg1ANAQtBK0EAKAKIgYSAAGtBAm0gB0gNAQwEC0EAIAY3A/iAhIAAQQAgBCAKhDcDgIGEgABBAEEAKAKIgYSAACIMQQFqNgKIgYSAACAJIAsQhYCAgAAhDUEAIAo3A4CBhIAAQQAgBTcD+ICEgABBACAMNgKIgYSAACANIAlMDQMLIAhBBGoiCA0ACwtBfyEACyAAC5wNBwN/DX4EfwF+AX8Bfgl/I4CAgIAAQYABayICJICAgIAAQQAhA0EAQQApA5CBhIAAQgF8NwOQgYSAAAJAQQAoAoiBhIAAIgRBKkYNAEEAIQMCQEEAKQPwgISAACIFQQApA4CBhIAAIgaFIgdBACkD+ICEgAAiCEIOiCAIQgeIIgmDIgogCEIViIMgCEIBhiAIQgKGgyAIQgOGg4QgCEIMiCAIQgaIIguDIgwgCEISiIOEIAhCEIggCEIIiCINgyIOIAhCGIiDhCAIQhWGIAmEIAhCDoaDIAqEIAhCB4aDhCAIQhKGIAuEIAhCDIaDIAyEIAhCBoaDhCAIQhiGIA2EIAhCEIaDIA6EIAhCCIaDhINBACkD6ICEgAAgBnwiDSAFgyIJg1ANAEErIARrQQJtIQMMAQsgCCAGhSIKQg6IIApCB4giC4MiDCAKQhWIgyAKQgGGIApCAoaDIApCA4aDhCAKQgyIIApCBogiDoMiDyAKQhKIg4QgCkIQiCAKQgiIIhCDIhEgCkIYiIOEIApCFYYgC4QgCkIOhoMgDIQgCkIHhoOEIApCEoYgDoQgCkIMhoMgD4QgCkIGhoOEIApCGIYgEIQgCkIQhoMgEYQgCkIIhoOEIAeDIQxBACESAkAgBEEoSg0AQQAhEkEAQSogBGtBAXZrIQMgBEEoRg0AQSkgBGtBAXYhEgsCQCAMIAmDIgtQDQAgCyEJIAsgC0J/fINCAFINAQsgCSAMQgGIQn+FgyIMUA0AAkAgEiAASg0AIBIhAwwBCyADIAFODQAgASASIAEgEkgbIRMgACADIAAgA0obIRQCQAJAQQAoAqSAhIAAIA0gCHwiCUIchkKAgICAgP8AgyAJQoCAgP8Ag4QgCUIqhkKAgICAgID/AIOEIAlCDoZCgICAgP8Ag4QgCUIOiEKAgP8Ag4QgCUIciEKA/wCDhCAJQiqIQv8Ag4QiCyAJIAsgCVQiFRsiFkKV+Kn6l7fem55/fkIqiKdBBHRqIhcpAwAiGCAWUQ0AQX8hGQwBCyATIBcsAAgiA0wNAQJAIBQgFywACSIASA0AIAAhAwwCC0EGIBctAArAIgFrIAEgAUF/ShsgASAVGyEZIBMgACATIABIGyETIBQgAyAUIANKGyEUCyACQSBqQXxqIRogAkHAAGpBeGohGyACQXxqIRxBACEdQQAhHgNAAkAgHUECdCgCgICEgAAiH0EDdEGwgISAAGopAwAgDIMiC1ANAEEAIAY3A4CBhIAAIAYgC4QgBYUgCyAIhCIJQg6IIAlCB4giDYMiDiAJQhWIgyAJQgGGIAlCAoaDIAlCA4aDhCAJQgyIIAlCBogiB4MiDyAJQhKIg4QgCUIQiCAJQgiIIhCDIhEgCUIYiIOEIAlCFYYgDYQgCUIOhoMgDoQgCUIHhoOEIAlCEoYgB4QgCUIMhoMgD4QgCUIGhoOEIAlCGIYgEIQgCUIQhoMgEYQgCUIIhoOEg3unIgNB5ABqIAMgHyAZRhshICAeIRICQCAeQQFIDQAgGiAeQQJ0IgFqIQMgGyAeQQN0aiEAIBwgAWohASAeIRIDQCADKAIAIiEgIE4NASAAQQhqIAApAwA3AwAgA0EEaiAhNgIAIAFBBGogASgCADYCACADQXxqIQMgAEF4aiEAIAFBfGohASASQX9qIhJBAWpBAUsNAAtBACESCyAeQQFqIR4gAkEgaiASQQJ0IgNqICA2AgAgAkHAAGogEkEDdGogCzcDACACIANqIB82AgALIB1BAWoiHUEHRw0ACyACKAIAIR8CQAJAIB5BAU4NAEGcfyEDDAELIB5Bf2ohICAEQQFqIR5BACATayEdQZx/IQMgAkHAAGohASACISEgFCEAA0AgICESQQAgCjcD+ICEgABBACAeNgKIgYSAAEEAIAEpAwAgBoQ3A4CBhIAAIB1BACAAaxCFgICAACEgQQAgBjcDgIGEgABBACAINwP4gISAAEEAIAQ2AoiBhIAAAkAgA0EAICBrIiBODQAgISgCACEfICAhAwsCQCADIAAgAyAAShsiACATTg0AICFBBGohISABQQhqIQEgEkF/aiEgIBINAQsLIBcpAwAhGAsCQCAYIBZRDQAgF0GcyQE7AQggFyAWNwMACyAXIAQ6AAsCQCADIBRMDQAgAyAXLAAITA0AIBcgAzoACAsCQCADIBNODQAgAyAXLAAJTg0AIBcgAzoACQsgF0EGIB9rIB8gFRs6AAoLIAJBgAFqJICAgIAAIAMLCAAQhICAgAALpwEBBH9BACEAAkBBACgCiIGEgAAiAUEqRg0AQSsgAWtBAm0hAkEBIQACQEEAQQEQhYCAgABBAEoNAEF/IQICQEF/QQAQhYCAgABBf0wNAEEADwtBAEEAQSogAWtBAXZrIAFBKEobIQALIAAgAk4NAANAIAIgAGtBAXYgAGoiASABQQFqEIWAgIAAIgMgACADIAFKIgEbIgAgAiADIAEbIgJIDQALCyAACwskAQBBgIAECxwDAAAAAgAAAAQAAAABAAAABQAAAAAAAAAGAAAAAHsEbmFtZQAKCWNvcmUud2FzbQFICAAFcmVzZXQBCHBsYXlNb3ZlAgV2YWx1ZQMFY291bnQEBmNob29zZQUGc2VhcmNoBgxjaG9vc2VFeHBvcnQHCGV2YWx1YXRlBxIBAA9fX3N0YWNrX3BvaW50ZXIJCgEABy5yb2RhdGEAeglwcm9kdWNlcnMBDHByb2Nlc3NlZC1ieQEFY2xhbmdaMjIuMS42IChodHRwczovL2NvZGViZXJnLm9yZy9Zb1dBU1AvbGx2bS1wcm9qZWN0IGE4OTgyZDMwM2M0OWE5ZTlmMGVjNjZmZDJhYjZkZTIxODBmNThjY2MpAJQBD3RhcmdldF9mZWF0dXJlcwgrC2J1bGstbWVtb3J5Kw9idWxrLW1lbW9yeS1vcHQrFmNhbGwtaW5kaXJlY3Qtb3ZlcmxvbmcrCm11bHRpdmFsdWUrD211dGFibGUtZ2xvYmFscysTbm9udHJhcHBpbmctZnB0b2ludCsPcmVmZXJlbmNlLXR5cGVzKwhzaWduLWV4dA==";
    var packedBook = "H4sIAAAAAAAC/3VbSWItOQq8y1/XwoHtWtTVmr5710sxRISyvbJ4gJCEEFP+508+f3/++f7r8y/2fwwcjIP6P/79P5oAf/0JpU7EDqJ++X14IWM5I3n072B44BnKbx+2z8woJlmjmoIxMfIGVmIMHc5vJDNqPYV5ptsZHtw///w8v9Easpk2HcmSPcWOwCviTUKPzgw9itrNoYtHrh0+o6BhXL9+xKth3LSfpfWv6EP8CBEIPtPY7cIZpsz7sIpFzp23GQchP2dNMvORfRgHadyHU8gwdqeiJ3q2P2berw/nFaN1NHaBH9JQpaUTCdl2zLysnssMBciaeodoVUfe9KS2WH4g+lK6+n12CUcLmZ/yPwcv4+EfxG/kK3Zg+WBXFcZvlbTp5Rr2/v3O2H+X9Vz0gTP+IfyV90FX/GfRQs/riTYhh19AxtjfZ32PEgz+ub0zhuzfHAfvb9GvOQsxYWSaRh12Py5+0ffvjM8l0d/JZPVx2u81/4ecjehhBxuzeTzTIdUkIvb8zvmQqYXzX/kOOsQYw8wxzCCj6ftROhR0fnR94WO67TFj4VcrXnqbv6yY0IP4n+PjcelnPxoHZdfj8tr+HHWj+2X0ajVHg479yLkgaz/699m/wOzfEOz5gvATak8Set8TZF/a/kQKvoxXAXecwq/Ui5/1HSfUXuUq8OyHyLsKSY8x46f+DrVXbU7lMQ+ovDLGbd8R9KjD7SHmd7Q+sr0+5BD3wfXX7Fc/o/2ewPajf49af4+/ej1rXw+7ekvbHrb8MQ5MqHy8388Q6vC4y7PvSZSfw35POODRCPeMyM9YFuPhGI/HJL/xMJfpBozkTbKAETSMx8pRs4a6beIixSuJe3rhniDLsZeM5RCS0OXnIAQBSE9mf+IiYe+utJ/3dH2l3ePdoGOKUd5CtC86gPY3BcAGdyhCSR5DXe7f8LTFPYA4Lu+Lh4w4i4txisW1jXW5sRisDlimx7Gmt/Uw1cd9KWKY2nNWAD5bSDzTO8YOfDjAPOBhEeLkI8zrd8/eTz/Iu69ZnIQ8/IkdIPHBWREf5cVDtDCKic2iIQmr5UIsOqLA5EyqgGCM5lEqNat9mP6ulRpDHWNXoRfZAeuLtJW6MBIcFT2SGkDjJkTduZ+OjZ4tDQ0sA33Vhyv7UHJv+82DRmfoWXKuix1D9AZ1BBfkWT0vSSCN6b79kUISE8pJDOlhY9D7FivqOKCHZKNF1/Xjsvl+CEa8kMw1/SEekeYHrqMzMWzMMdS8hhHr28cGyQtYq432bUN2LMv/K4yNnT+A4GD6yIEV7JsBow7Q6HzUeK8piGnt2C7uefd3mrbaZ0/X8teuI8XkrC/SNgjqCDTJrsVsUPTr8ZjgMy0sH7C2MNolevbjZzHISjULsTBh7wtjHOOg0xqgx2GAdZ3S5AhxvmJIFhCZ8bbazUc0iw34sVrYIfZ5SiUpEpbmaO8ibpwN1StWujlv+I1z3pYAgVI1GxDk4pwX1bGcL3w4mfCgXOkhnSsXh1JEm5/CZH3aaSFxoIkmuplkZCl4ewAgnEKB40wKokAvMnNaY7aHExmSeunQ88y1yS9O3+xUuq42QZxic5mzwtgQyCXPStggSc4sZ6b6HPYkXEw3Wln2BDuq9DTesQVKxaHfy642400HmUatOnPKDyahax1dAuxr4am/KJWaYBPh6bbjxLH2DpK8Q7MKTBJP0nJwTdjd0NQfn+BeHVxzORWn/HDvj2ldX24OrOF7ONsMX8We1x7Fytxuy/KJ3fmvgqTfC6IKwnmh4lW87zPr4aqGQsBJvJkcnMZ9m0v2+brLx3/3dDNz7oyypcih9ud4THa/8JKYFs0cxpBktd4m40Miy83Fdb8cEm+JcdWfgCfLI9lFGcie+2bMg1P+CpmsVWiaXXFiU+tBqfjxykFILqEk2DeSo9mvJL7c7pi8P3h2TdXDd36OCxcOdC65yxuwa5EDkbJ2s7SEw6UcTTZG2UCGXDiVPTGqTUq38ZMyxlmEFCoCCX+pbe1nC7W8EUS1RKCSS0xY9Lv7Y7oRFZMx5NjSfU9jihfoYsdAym8JGE5WkkYhJwLk9wJ+c0dCyAtrpZzyAZjzec3R5RMrwGXggqTrRqS/RLSu3yoc6Uqbin2Sa/YM6G70hsH4gOcC79jvlKFgs1c6ie18Zcfp5tYTsnt4Uc062CdpyNpnhpADi9Fe240cGZUqRZ6WiLy4fmG35OU4+8aNFZ13Z/0W40OOlUMoHGY+EJzdH7xI+CZPF8K+CUf4EA4ER8p5XCADXWUqgUlRDeTIGB8pLPfkpPNl1HmuyXIGQYzzlKQUIkXPKaP9LE7CqcpmCuTms+Wu3bALZzXzyYB50bTyXltW3cLr9xRadQ8Rm68VHNafkIJrF9jKav1UCVbm6sm1DOuFyBHQ5kJacVg0qsuBAZ1LS7xUtJ2iL64yMEweLc02RIvbhw+Vi09GalPLVb+TkmhokXYg3kVDnHczVEItzs6RQsvd8YKzJVzEVWSONJ2fwlksVYqO0XHpCaZ5RM927I7VYzCcu6Ngz7Q6qBiHkKTniiHk5BKOrALk+rEdc6p22eh+YTRTcOS+I8j+HLM6nDHNBKqHxpnEASc91R6SM9r5R25EmIzkCb969mj/+ZoL1HjUrtaeTpGFck7tTjOdP/ckfK7UiEMhu83gPPNrgwNCZ/cmBngbw4Y3q4cLiaWiYnHJrNGWQnrtDskAN0Ecl4jmKg8otDFKIRSW7NpXZoyG87pIOUjmLcKDIJJvCaRFiKGleAaRhmu5HzcOz/7Vu/qKo/K8NgawzueJZFR/hGohcBxoN6XH1HFr79V4Q7nmbXUB73PJDJaHsv5gCLe8zJtGtSXPePR2cBeotDrsxnPHJyTD2e0crJnma1WN4WoqciuBzdNicNizoiMUPuIjUeqt3x32D8FU2mQ08mAg2rg0gabYhL5xX3TuNld6g8tSgc79OlOJlyutRlQM+aJWty3eQCCg9i2E6qG2FMU0SGyWL6Yt6ofmuhvF2B4y1Wmm2QQrQeA44LlyUq4vs1PUFtvoFQQB2zriM1TQdrF7do9BaDLXZ9de8XZe4oL/p6uqG8p5AiCol4KwpkfKbyQERzRTbAvSm1FXx9pnk4a63GoXrYKoBgdpb0q3ESxn2Clv2YypLKauVIW9g/zqVY4hrGk45dUbRuzlqjyU6uIc/gtO5bWwDYQs4RwFttqVFw72vPZdZkhOYkssv+9GnTLlIbH70zmrPdNvgoB1Xs+0Ml0O0VOuinbo64Cr8ihWggHYJkahSniNI+E1oITXOBJe40h4dSk5VbF2YyHCx9tCFWduqkJw46inZ6+wVRkSUr/gVYiHNgEX1XPjbl0NjdruKszE2dLQajtmnF/rTZFeXZLcYMJxEvdcLk9CZKaWWo2OK4qD4Uhja+BtpXbuYe2zVuPYuBfa0guT8P4MQKhAqQJrxV3ILN3muvVHW4gNMqWAO/NPkA3orbVXIFonSg6P9YMPa2HGXYuE6yqs0ZlwgnGgO0Z+VHIILRUWXC3SFHE0ynzG0Ti4JORMThbAPt6AfwvlDdZmo8aMcWsY1Zu+uaLhVNK6fFkkr9nlmCjFMY2yis8Wt2mfWcIYHQvxqHkuqXpQrokhWHk4Aro6DTpUUOvnENw4DYBD9kWLtDg3cEESNyS1DttsQB0vZy5cOORdWOw5VNSb8RLrHYhQhckjsV4IhGviiJdm/leZtQHfqpzw16EWMbuxh4N0PkZl1f/XuTaGnROkPsLABbna/MM+FFg2vvaMS0Kqcu7kJ/tdFU/pwcMNMXliiMA4IuHikH9YsSg+vXq/88bRBxL1xvEnEAWg7s1BgeqPvzLSSFpvpX7TyDhf9DmRvHGEU5oZ0sbIlwA91zad8IcdLfPX4ChnxsHMTivNvsmy9tnWP//8TffUP2vpiiGYSj8dOWVN0Wd649DfkwR9UMjZg5/95ETfU6LC1D21E2NQIJ+uhOao5fOUxemb29kweQdDG1MHIrkvvHJOjq1AzcubA9HPdXpyzK4yTuwnN6LPhQK1oiqzdX4OH/tYaSH//R834w6zWD4AAA==";
    var instance = null;
    var book = null;
    function load() {
      if (!instance) {
        instance = new WebAssembly.Instance(new WebAssembly.Module(Buffer.from(wasm, "base64")), {}).exports;
        book = JSON.parse(zlib.gunzipSync(Buffer.from(packedBook, "base64")).toString("utf8"));
      }
    }
    function choose(moves) {
      load();
      const cols = Array.from({ length: 7 }, () => []);
      for (let i = 0; i < moves.length; i++) cols[Number(moves[i]) - 1].push(i % 2 === 0 ? 1 : 2);
      const a = cols.map((c) => c.join("")).join("|");
      const m = cols.slice().reverse().map((c) => c.join("")).join("|");
      const key = a <= m ? a : m;
      if (Object.prototype.hasOwnProperty.call(book, key)) {
        const c = book[key];
        return a <= m ? c : 6 - c;
      }
      instance.reset();
      for (let i = 0; i < moves.length; i++) {
        if (!instance.play(Number(moves[i]) - 1)) throw new Error("Invalid position");
      }
      return instance.choose();
    }
    module2.exports = { choose };
  }
});

// api_src/connect4-wheel.js
var require_connect4_wheel = __commonJS({
  "api_src/connect4-wheel.js"(exports2, module2) {
    "use strict";
    var crypto3 = require("node:crypto");
    var WEDGES = [
      { value: 1e3, weight: 2500 },
      { value: 1e6, weight: 1, kind: "jackpot" },
      { value: 2e3, weight: 1800 },
      { value: 6e3, weight: 700 },
      { value: 8e3, weight: 400 },
      { value: 3e3, weight: 1400 },
      { value: 7e3, weight: 600 },
      { value: 4e3, weight: 1100 },
      { value: 9e3, weight: 300 },
      { value: 5e3, weight: 900 },
      { value: 1e4, weight: 299 }
    ];
    var PEGS = 1e4;
    var ENDS = [];
    var running = 0;
    for (const w of WEDGES) {
      running += w.weight;
      ENDS.push(running);
    }
    if (running !== PEGS) throw new Error("Wheel weights must total " + PEGS);
    function validPeg(peg) {
      return Number.isInteger(peg) && peg >= 0 && peg < PEGS;
    }
    function outcome(peg) {
      if (!validPeg(peg)) throw new Error("Invalid wheel peg");
      let wedge = 0;
      while (peg >= ENDS[wedge]) wedge++;
      const w = WEDGES[wedge];
      return { peg, wedge, kind: w.kind || "cash", payout: w.value };
    }
    function roll() {
      return crypto3.randomInt(0, PEGS);
    }
    function firstPeg(value) {
      const i = WEDGES.findIndex((w) => w.value === value);
      if (i < 0) throw new Error("Unknown wheel value");
      return i === 0 ? 0 : ENDS[i - 1];
    }
    var PAYOUTS = new Set(WEDGES.map((w) => w.value));
    module2.exports = { WEDGES, PEGS, PAYOUTS, validPeg, outcome, roll, firstPeg };
  }
});

// api_src/bank-sessions.js
var require_bank_sessions = __commonJS({
  "api_src/bank-sessions.js"(exports2, module2) {
    "use strict";
    var crypto3 = require("node:crypto");
    var REMEMBER_MS = 30 * 24 * 60 * 60 * 1e3;
    var SHORT_MS = 12 * 60 * 60 * 1e3;
    var SLIDE_AFTER_MS = 12 * 60 * 60 * 1e3;
    var MAX_DEVICES = 12;
    function kindOf(token) {
      if (typeof token !== "string" || !/^[rs]_[A-Za-z0-9_-]{43}$/.test(token)) return null;
      return token[0] === "r" ? "remember" : "short";
    }
    function hashOf(token) {
      return crypto3.createHash("sha256").update("stackmarket-device-v1:" + token).digest("hex");
    }
    function same(a, b) {
      const x = Buffer.from(String(a)), y = Buffer.from(String(b));
      return x.length === y.length && crypto3.timingSafeEqual(x, y);
    }
    function devices(secret2) {
      return secret2 && Array.isArray(secret2.devices) ? secret2.devices : [];
    }
    function find(secret2, token, now = Date.now()) {
      const kind = kindOf(token);
      if (!kind || !secret2 || secret2.adminLocked) return null;
      const h = hashOf(token);
      let hit = null;
      for (const d of devices(secret2)) {
        if (d && typeof d.h === "string" && same(d.h, h) && Number(d.exp) > now && (d.k === "short" ? "short" : "remember") === kind) hit = d;
      }
      return hit;
    }
    function bankExists(state, playerId) {
      const a = state && state.accounts && state.accounts[playerId];
      return !!a && typeof a === "object";
    }
    function valid(secret2, state, playerId, token, now = Date.now()) {
      if (!secret2 || typeof token !== "string" || !token) return false;
      if (kindOf(token)) return bankExists(state, playerId) && !!find(secret2, token, now);
      return !!secret2.nonce && same(secret2.nonce, token);
    }
    function prune(secret2, now = Date.now()) {
      return devices(secret2).filter((d) => d && Number(d.exp) > now);
    }
    function issue(secret2, kind, now = Date.now()) {
      const token = (kind === "short" ? "s_" : "r_") + crypto3.randomBytes(32).toString("base64url");
      const list = prune(secret2, now);
      const row = { h: hashOf(token), at: now, exp: now + (kind === "short" ? SHORT_MS : REMEMBER_MS) };
      if (kind === "short") row.k = "short";
      list.push(row);
      list.sort((a, b) => (a.at || 0) - (b.at || 0));
      secret2.devices = list.slice(-MAX_DEVICES);
      return token;
    }
    function revoke(secret2, token) {
      if (!secret2 || !kindOf(token)) return false;
      const h = hashOf(token);
      const before = devices(secret2);
      const after = before.filter((d) => !d || !same(d.h, h));
      if (after.length) secret2.devices = after;
      else delete secret2.devices;
      return after.length !== before.length;
    }
    function revokeAll(secret2) {
      if (secret2) delete secret2.devices;
    }
    function slideDue(row, now = Date.now()) {
      return !!row && row.k !== "short" && row.exp - now <= REMEMBER_MS - SLIDE_AFTER_MS;
    }
    function slide(row, now = Date.now()) {
      row.exp = now + REMEMBER_MS;
      row.at = now;
    }
    module2.exports = { REMEMBER_MS, SHORT_MS, SLIDE_AFTER_MS, kindOf, hashOf, find, valid, issue, revoke, revokeAll, slideDue, slide };
  }
});

// api_src/connect4.js
var crypto2 = require("node:crypto");
var { getVercelOidcToken: getVercelOidcToken2 } = require_dist2();
var { replay } = require_connect4_rules();
var engine = require_connect4_engine();
var wheel = require_connect4_wheel();
var ROSTER = {
  kermie: "Kermie",
  mattio: "Mattio",
  chin: "Chin",
  ian: "Ian",
  "coach-sully": "Coach Sully",
  ryan: "Ryan",
  norm: "Norm",
  kirsten: "Kirsten",
  doof: "Doof",
  izzi: "Izzi"
};
var MAX_AGE = 7 * 24 * 60 * 60 * 1e3;
var IDLE_MS = 24 * 60 * 60 * 1e3;
var MAX_USED = 5e3;
var DAILY_GAMES = 100;
var SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
var DRIVE_BASE = "https://api.vercel.com/v1/drives/";
var DRIVE_QUERY = "?projectId=prj_AkyUI80LU8w1eZZ655FIALS9TkiW&teamId=team_Vra1u7CvdZX7nEJtdhj7rIxy";
var DRIVE = "the-stack-flappy";
var BANK_DRIVE = "the-stack-data";
var BANK_FILE = "/stackmarket-bank.json";
var StorageUnavailable = class extends Error {
  constructor(message) {
    super(message);
    this.storage = true;
  }
};
function environment() {
  return process.env.VERCEL_ENV === "production" ? "production" : "preview";
}
function storageFile() {
  return environment() === "production" ? "/connect4_leaderboard.json" : "/connect4_leaderboard_preview.json";
}
function driveSleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
async function driveAuth() {
  let oidc = "";
  try {
    oidc = await getVercelOidcToken2();
  } catch (err) {
    throw new StorageUnavailable("Drive auth unavailable: " + (err && err.message));
  }
  if (!oidc) throw new StorageUnavailable("Drive auth unavailable (no OIDC token)");
  return { Authorization: "Bearer " + oidc };
}
function driveUrl(drive, op) {
  return DRIVE_BASE + drive + "/fs/" + op + DRIVE_QUERY;
}
async function driveFlush(drive) {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(driveUrl(drive, "flush"), { method: "POST", headers: await driveAuth() });
    if (res.ok) {
      const data = await res.json();
      return data && data.revision ? data.revision : null;
    }
    if (![409, 423, 429, 503].includes(res.status)) throw new StorageUnavailable("Drive flush failed: " + res.status);
    await driveSleep(150 * (i + 1));
  }
  throw new StorageUnavailable("Drive busy");
}
async function driveRead(drive, path) {
  let res;
  for (let i = 0; ; i++) {
    try {
      res = await fetch(driveUrl(drive, "read") + "&path=" + encodeURIComponent(path), { headers: await driveAuth(), cache: "no-store" });
    } catch (err) {
      if (err && err.storage) throw err;
      if (i < 2) {
        await driveSleep(120 * (i + 1));
        continue;
      }
      throw new StorageUnavailable("Drive read failed: " + (err && err.message));
    }
    if (i < 3 && [429, 500, 502, 503, 504].includes(res.status)) {
      try {
        await res.text();
      } catch {
      }
      await driveSleep(150 * (i + 1));
      continue;
    }
    break;
  }
  if (res.status === 404) {
    let revision = res.headers.get("drive-revision");
    if (!revision) revision = await driveFlush(drive);
    return { status: 404, revision, text: "" };
  }
  if (!res.ok) throw new StorageUnavailable("Drive read failed: " + res.status);
  return { status: 200, revision: res.headers.get("drive-revision"), text: await res.text() };
}
function revisionBefore(a, b) {
  if (!a || !b || a === b) return false;
  return /^0[0-9A-Z]{25}$/.test(a) && /^0[0-9A-Z]{25}$/.test(b) ? a < b : false;
}
async function driveReadFresh(drive, path, floor) {
  const waits = [0, 250, 500, 800, 1200, 1800, 2500, 3500, 5e3];
  let head = null, r = null;
  for (const w of waits) {
    if (w) await driveSleep(w);
    head = await driveFlush(drive);
    r = await driveRead(drive, path);
    if (revisionBefore(r.revision, floor)) {
      await driveSleep(200);
      r = await driveRead(drive, path);
    }
    if ((!head || r.revision === head || head && !revisionBefore(r.revision, head) && /^0[0-9A-Z]{25}$/.test(String(r.revision))) && !revisionBefore(r.revision, floor)) return r;
  }
  console.error("connect4 drive read stale:", JSON.stringify({ drive, head, read: r && r.revision }));
  throw new StorageUnavailable("Drive read behind head");
}
async function driveWrite(drive, path, text, revision) {
  if (!revision) throw new StorageUnavailable("Drive revision missing");
  for (let i = 0; ; i++) {
    const res = await fetch(driveUrl(drive, "batch"), {
      method: "POST",
      headers: { ...await driveAuth(), "Content-Type": "application/json" },
      body: JSON.stringify({ ops: [{ op: "write", path, content: Buffer.from(text).toString("base64") }], ifRevision: revision, flush: true })
    });
    if (res.status === 429 && i < 3) {
      try {
        await res.text();
      } catch {
      }
      await driveSleep(200 * (i + 1));
      continue;
    }
    if (res.status === 409) {
      let info = "";
      try {
        info = await res.text();
      } catch {
      }
      let parsed = null;
      try {
        parsed = JSON.parse(info);
      } catch {
      }
      const e = parsed && parsed.error || parsed || {};
      if (e.code === "drive_busy" && i < 3 && !Number(e.appliedOps)) {
        await driveSleep(120 * (i + 1));
        continue;
      }
      if (e.pending === true || e.code === "drive_busy" || Number(e.appliedOps) > 0) {
        try {
          await driveFlush(drive);
        } catch {
        }
      }
      return null;
    }
    if (!res.ok) {
      if (res.status === 503) {
        let info = null;
        try {
          info = await res.json();
        } catch {
        }
        const e = info && info.error || info || {};
        try {
          await driveFlush(drive);
        } catch {
        }
        if (e.appliedOps === 0) return null;
      }
      throw new StorageUnavailable("Drive write failed: " + res.status);
    }
    const data = await res.json().catch(() => null);
    if (data && typeof data.revision === "string" && data.revision) return { revision: data.revision };
    await driveFlush(drive);
    return { revision: null };
  }
}
function useLocal() {
  return process.env.CONNECT4_LOCAL_STORAGE && !process.env.VERCEL && !process.env.VERCEL_ENV;
}
function parseDoc(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new StorageUnavailable("Connect 4 file unreadable");
  }
  if (!parsed || !Array.isArray(parsed.entries) || !Array.isArray(parsed.usedRuns)) throw new StorageUnavailable("Connect 4 file invalid");
  const obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
  return {
    entries: parsed.entries,
    usedRuns: parsed.usedRuns,
    games: obj(parsed.games),
    limits: obj(parsed.limits),
    wheel: obj(parsed.wheel),
    version: Number(parsed.version) || 0,
    legacy: Object.prototype.hasOwnProperty.call(parsed, "kermieEasy")
  };
}
var cachedDoc = null;
var writeFloor = null;
async function loadDoc(fresh, cached, pre) {
  const file = storageFile();
  if (useLocal()) {
    const fs = require("node:fs");
    let text = '{"entries":[],"usedRuns":[]}';
    try {
      text = fs.readFileSync(process.env.CONNECT4_LOCAL_STORAGE, "utf8");
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    return { ...parseDoc(text), revision: null };
  }
  if (cached && cachedDoc && Date.now() - cachedDoc.at < 6e4) return { ...parseDoc(cachedDoc.text), revision: cachedDoc.revision, fromCache: true };
  const r = pre ? await pre : fresh ? await driveReadFresh(DRIVE, file, writeFloor) : await driveRead(DRIVE, file);
  if (r.status === 404) return { entries: [], usedRuns: [], games: {}, limits: {}, wheel: {}, version: 0, revision: r.revision };
  const parsed = parseDoc(r.text);
  if (cachedDoc && parsed.version < cachedDoc.version) return { ...parseDoc(cachedDoc.text), revision: cachedDoc.revision, fromCache: true };
  if (!parsed.legacy) cachedDoc = { text: r.text, revision: r.revision, version: parsed.version, at: Date.now() };
  return { ...parsed, revision: r.revision };
}
async function updateDoc(mutate, freshFirst = false, allowCache = false, pre = null) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const loaded = await loadDoc(freshFirst && !(allowCache && cachedDoc && attempt === 0) || attempt > 0, allowCache && attempt === 0, attempt === 0 ? pre : null);
    const settledIdle = settleIdle(loaded);
    const result = await mutate(loaded);
    if (settledIdle && !result.write && !result.retry) {
      result.write = true;
      if (result.body) result.body.entries = sorted(loaded.entries);
    }
    if ((result.retry || loaded.fromCache && !result.write && !result.settled) && attempt === 0) continue;
    if (!result.write) return result;
    const doc = {
      entries: loaded.entries,
      usedRuns: loaded.usedRuns,
      games: loaded.games,
      limits: loaded.limits,
      version: loaded.version + 1
    };
    if (loaded.wheel && Object.keys(loaded.wheel).length) doc.wheel = loaded.wheel;
    const text = JSON.stringify(doc);
    if (useLocal()) {
      require("node:fs").writeFileSync(process.env.CONNECT4_LOCAL_STORAGE, text);
    } else {
      const w = await driveWrite(DRIVE, storageFile(), text, loaded.revision);
      if (!w) {
        cachedDoc = null;
        await driveSleep(60 + Math.floor(Math.random() * 140));
        continue;
      }
      cachedDoc = w.revision ? { text, revision: w.revision, version: doc.version, at: Date.now() } : null;
      writeFloor = w.revision || writeFloor;
    }
    boardCache = { at: Date.now(), entries: sorted(doc.entries), version: doc.version };
    return result;
  }
  throw new StorageUnavailable("Drive busy, try again");
}
function sorted(entries) {
  return [...entries].sort((a, b) => b.wins - a.wins || b.draws - a.draws || a.losses - b.losses || a.player.localeCompare(b.player));
}
var boardCache = null;
var scrubbing = null;
async function board() {
  if (boardCache && Date.now() - boardCache.at < 1e4) return boardCache.entries;
  const doc = await loadDoc(false);
  const needsScrub = (d) => d.legacy || Object.entries(d.games || {}).some(([pid, g]) => idleSettleable(pid, g, Date.now()));
  if (needsScrub(doc) && !scrubbing) {
    scrubbing = updateDoc(async (d) => ({ write: d.legacy }), true).catch((err) => console.error("connect4 cleanup failed:", err && err.message)).finally(() => {
      scrubbing = null;
    });
    await scrubbing;
    if (boardCache && boardCache.version >= doc.version && Date.now() - boardCache.at < 1e4) return boardCache.entries;
  }
  if (boardCache && doc.version < boardCache.version) return boardCache.entries;
  boardCache = { at: Date.now(), entries: sorted(doc.entries), version: doc.version };
  return boardCache.entries;
}
function secret() {
  const s = process.env.STACK_SIGNING_SECRET || (environment() === "preview" ? process.env.STACK_ENCRYPTION_SECRET : "");
  if (!s) throw new Error("Game signing is not configured");
  return s;
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto2.timingSafeEqual(x, y);
}
function signature(payload) {
  return crypto2.createHmac("sha256", "chin-connect4-v2:" + secret()).update(payload).digest("base64url");
}
function tokenFor(pid, g) {
  const p = Buffer.from(JSON.stringify({ v: 2, env: environment(), id: g.id, pid, seq: g.seq, at: g.at })).toString("base64url");
  return p + "." + signature(p);
}
function readToken(token) {
  if (typeof token !== "string" || token.length > 1500) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !safeEqual(parts[1], signature(parts[0]))) return null;
  try {
    const t = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (!t || t.v !== 2 || t.env !== environment() || typeof t.id !== "string" || typeof t.pid !== "string" || !Number.isSafeInteger(t.seq) || !Number.isFinite(t.at)) return null;
    return t;
  } catch {
    return null;
  }
}
var bankSessions = require_bank_sessions();
function cookieValue(req, name) {
  const raw = req.headers && req.headers.cookie;
  if (typeof raw !== "string") return "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1 || part.slice(0, idx).trim() !== name) continue;
    const val = part.slice(idx + 1).trim();
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  }
  return "";
}
function sessionClaims(req) {
  const token = cookieValue(req, "stack_bank_session");
  if (!token || token.length > 512) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const payload = Buffer.from(parts[0].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  const bits = payload.split(".");
  if (bits.length !== 3 || !Object.prototype.hasOwnProperty.call(ROSTER, bits[0])) return null;
  const signing = process.env.STACK_SIGNING_SECRET;
  if (!signing) return null;
  const sig = crypto2.createHmac("sha256", "stackmarket-session-v1:" + signing).update(payload).digest("base64url");
  if (!safeEqual(sig, parts[1])) return null;
  const issuedAt = Number(bits[2]);
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) return null;
  return { pid: bits[0], nonce: bits[1] };
}
function decryptSecrets(parsed) {
  if (!parsed || !parsed.secretsEnc) return parsed && parsed.secrets || {};
  const enc = parsed.secretsEnc;
  const material = process.env.STACK_ENCRYPTION_SECRET;
  if (!material) throw new StorageUnavailable("Encryption unavailable");
  const key = crypto2.createHash("sha256").update("stackmarket-secrets-v1:" + material).digest();
  const d = crypto2.createDecipheriv("aes-256-gcm", key, Buffer.from(enc.iv, "base64"));
  d.setAuthTag(Buffer.from(enc.tag, "base64"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(enc.data, "base64")), d.final()]).toString("utf8"));
}
async function readBankSecrets(fresh) {
  let text;
  if (useLocal() && process.env.CONNECT4_LOCAL_BANK) text = require("node:fs").readFileSync(process.env.CONNECT4_LOCAL_BANK, "utf8");
  else {
    const r = fresh ? await driveReadFresh(BANK_DRIVE, BANK_FILE) : await driveRead(BANK_DRIVE, BANK_FILE);
    if (r.status !== 200) throw new StorageUnavailable("Bank unavailable");
    text = r.text;
  }
  try {
    const parsed = JSON.parse(text);
    observeBankLedger(parsed && parsed.state);
    return { secrets: decryptSecrets(parsed), state: parsed && parsed.state };
  } catch {
    throw new StorageUnavailable("Bank unreadable");
  }
}
function gameIdle(g, now) {
  return now - (Number(g.lastAt) || g.at) > IDLE_MS || now - g.at > MAX_AGE;
}
function idleSettleable(pid, g, now) {
  if (!g || g.posted || !Object.prototype.hasOwnProperty.call(ROSTER, pid) || !Number.isFinite(g.at) || typeof g.moves !== "string" || !gameIdle(g, now)) return null;
  const st = replay(g.moves, g.color, g.resigned);
  if (!st || !st.result && !playerMoved(g)) return null;
  return st;
}
function settleIdle(doc) {
  const now = Date.now();
  let n = 0;
  for (const [pid, g] of Object.entries(doc.games || {})) {
    const st = idleSettleable(pid, g, now);
    if (!st) continue;
    if (!st.result) g.resigned = true;
    g.seq = (Number(g.seq) || 0) + 1;
    record(doc, pid, g);
    n++;
  }
  return n;
}
async function sessionValid(claims) {
  let b = await readBankSecrets(false);
  if (bankSessions.valid(b.secrets[claims.pid], b.state, claims.pid, claims.nonce)) return true;
  b = await readBankSecrets(true);
  return bankSessions.valid(b.secrets[claims.pid], b.state, claims.pid, claims.nonce);
}
function addBotMove(g) {
  let state = replay(g.moves, g.color, g.resigned);
  if (!state || state.result || state.turn === g.color) return;
  const c = engine.choose(g.moves);
  const next = g.moves + String(c + 1);
  state = replay(next, g.color);
  if (!Number.isInteger(c) || c < 0 || c > 6 || !state) throw new Error("Bot could not move");
  g.moves = next;
}
function gameView(pid, g) {
  const s = replay(g.moves, g.color, g.resigned);
  return { id: g.id, color: g.color, moves: g.moves, result: s.result, resigned: !!g.resigned, line: s.line, posted: !!g.posted, token: tokenFor(pid, g) };
}
function view(pid, g, doc, extra = {}) {
  return { ok: true, player: ROSTER[pid], playerId: pid, game: g ? gameView(pid, g) : null, ...doc ? { entries: sorted(doc.entries), wheel: wheelView(doc, pid) } : {}, ...extra };
}
var playerMoved = (g) => g.moves.length > (g.color === 0 ? 0 : 1);
function record(doc, pid, g) {
  if (g.posted) return;
  const result = replay(g.moves, g.color, g.resigned).result;
  if (!result) return;
  const player = ROSTER[pid];
  const old = doc.entries.find((e) => e.player === player);
  const entry = {
    player,
    wins: (old ? old.wins : 0) + (result === "win" ? 1 : 0),
    losses: (old ? old.losses : 0) + (result === "loss" ? 1 : 0),
    draws: (old ? old.draws : 0) + (result === "draw" ? 1 : 0),
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  if (old && Number(old.wheel) > 0) entry.wheel = old.wheel;
  if (result === "win") grantSpin(doc, pid, g.id, g.at);
  doc.entries = sorted([...doc.entries.filter((e) => e.player !== player), entry]);
  const now = Date.now();
  doc.usedRuns = [...doc.usedRuns.filter((row) => row && typeof row.id === "string" && Number.isFinite(row.at) && now - row.at < MAX_AGE * 2), { id: g.id, at: g.at }].slice(-MAX_USED);
  g.posted = true;
}
function wheelOf(doc, pid) {
  if (!doc.wheel) doc.wheel = {};
  const w = doc.wheel[pid] && typeof doc.wheel[pid] === "object" ? doc.wheel[pid] : { seq: 0, pending: [], total: 0, spins: 0 };
  if (!Array.isArray(w.pending)) w.pending = [];
  return w;
}
var bankLedger = /* @__PURE__ */ new Map();
function rememberBankLedger(pid, seq, lastId) {
  seq = Number(seq) || 0;
  if (seq <= 0) return;
  const prev = bankLedger.get(pid);
  if (!prev || seq > prev.seq) bankLedger.set(pid, { seq, lastId: lastId || null });
}
function observeBankLedger(state) {
  const rows = state && state.connect4Wheel;
  if (!rows || typeof rows !== "object" || Array.isArray(rows)) return;
  for (const [pid, row] of Object.entries(rows)) if (row && typeof row === "object") rememberBankLedger(pid, row.seq, row.last && row.last.id);
}
function rebaseSpins(w, pid) {
  const bank = bankLedger.get(pid);
  const first = w.pending[0];
  if (!bank || !first || first.seq > bank.seq || first.id === bank.lastId) return false;
  let seq = bank.seq;
  w.pending = w.pending.map((s) => ({ ...s, seq: ++seq }));
  w.seq = seq;
  return true;
}
function grantSpin(doc, pid, id, at) {
  const w = wheelOf(doc, pid);
  if (w.pending.some((s) => s && s.id === id) || w.last && w.last.id === id) return;
  const seen = bankLedger.get(pid);
  w.seq = Math.max(Number(w.seq) || 0, seen ? seen.seq : 0) + 1;
  w.pending.push({ id, seq: w.seq, at });
  doc.wheel[pid] = w;
}
function wheelView(doc, pid) {
  const w = doc.wheel && doc.wheel[pid];
  const pending = w && Array.isArray(w.pending) ? w.pending : [];
  return {
    next: pending[0] ? pending[0].id : null,
    left: pending.length,
    total: w ? Number(w.total) || 0 : 0,
    spins: w ? Number(w.spins) || 0 : 0
  };
}
async function retryStorage(fn) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= 2 || !err || !(err.storage || err.conflict)) throw err;
      await driveSleep(600 * (i + 1) + Math.floor(Math.random() * 400));
    }
  }
}
async function handleWheel(req, res, credit) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  try {
    if (environment() !== "production" && BANK_FILE === "/stackmarket-bank.json") {
      send(res, 404, { ok: false, error: "The reward wheel pays StackCash only on the live site." });
      return;
    }
    if (limited(req)) {
      send(res, 429, { ok: false, error: "Too many requests, slow down" });
      return;
    }
    const claims = sessionClaims(req);
    if (!claims) {
      send(res, 401, { ok: false, signIn: true, error: "Sign in with your StackMarket PIN to spin." });
      return;
    }
    const body = req.wheelBody;
    if (body.pin !== void 0 && body.pin !== "" && body.pin !== null) {
      send(res, 400, { ok: false, error: "Invalid request" });
      return;
    }
    const pid = claims.pid;
    if (over("p:" + pid, 60) || over("w:" + pid, 20)) {
      send(res, 429, { ok: false, error: "Too many spins, slow down" });
      return;
    }
    if (!await retryStorage(() => sessionValid(claims))) {
      send(res, 401, { ok: false, signIn: true, error: "Sign in with your StackMarket PIN to spin." });
      return;
    }
    const spinId = body.spinId;
    if (typeof spinId !== "string" || !spinId || spinId.length > 64) {
      send(res, 400, { ok: false, error: "Win a game to earn a spin." });
      return;
    }
    const gone = (doc, w) => {
      const used = !!(w.last && w.last.id === spinId);
      return { status: used ? 409 : 403, body: {
        ok: false,
        replay: used,
        error: used ? "That spin was already used." : "No spin available. Win a game to earn one.",
        ...used ? { last: w.last } : {},
        wheel: wheelView(doc, pid),
        entries: sorted(doc.entries)
      } };
    };
    const peg = wheel.roll();
    let paid;
    for (let round = 0; ; round++) {
      const claim = await retryStorage(() => updateDoc(async (doc) => {
        const w = wheelOf(doc, pid);
        const s = w.pending[0];
        if (!s || s.id !== spinId) return { retry: true, ...gone(doc, w) };
        if (rebaseSpins(w, pid)) {
          doc.wheel[pid] = w;
          return { write: true, token: { id: s.id, seq: w.pending[0].seq } };
        }
        return { settled: true, token: { id: s.id, seq: s.seq } };
      }, true, round === 0));
      if (!claim.token) {
        send(res, claim.status, claim.body);
        return;
      }
      try {
        paid = await retryStorage(() => credit({ playerId: pid, session: cookieValue(req, "stack_bank_session"), spinId: claim.token.id, seq: claim.token.seq, peg }));
        break;
      } catch (err) {
        if (!err || !err.ledger || round >= 2) throw err;
        rememberBankLedger(pid, err.ledger.seq, err.ledger.lastId);
      }
    }
    if (paid.signIn) {
      send(res, 401, { ok: false, signIn: true, error: "Sign in with your StackMarket PIN to spin." });
      return;
    }
    const o = wheel.outcome(paid.peg);
    const done = await retryStorage(() => updateDoc(async (doc) => {
      const w = wheelOf(doc, pid);
      const s = w.pending[0];
      if (!s || s.id !== spinId) return { settled: true, ...gone(doc, w) };
      w.pending.shift();
      w.total = (Number(w.total) || 0) + o.payout;
      w.spins = (Number(w.spins) || 0) + 1;
      w.last = { id: s.id, ...o };
      doc.wheel[pid] = w;
      const player = ROSTER[pid];
      const entry = doc.entries.find((e) => e.player === player);
      if (entry && w.total > 0) entry.wheel = w.total;
      return { write: true, status: 200, body: { ok: true, spin: w.last, balance: paid.balance, wheel: wheelView(doc, pid), entries: sorted(doc.entries) } };
    }, true, true));
    send(res, done.status, done.body);
  } catch (err) {
    console.error("connect4 wheel error:", err && err.message);
    if (err && (err.storage || err.conflict)) send(res, 503, { ok: false, error: "The wheel is busy right now. Try again; your spin is saved." });
    else send(res, 500, { ok: false, error: "The wheel is unavailable right now. Your spin is saved." });
  }
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.end(JSON.stringify(body));
}
function allowed(req) {
  const origin = req.headers && req.headers.origin;
  if (!origin) return false;
  try {
    const u = new URL(origin);
    if (u.origin === "https://thestackisback.com" || u.origin === "https://www.thestackisback.com") return true;
    const host = req.headers.host;
    return typeof host === "string" && u.host === host && (u.protocol === "https:" || !process.env.VERCEL_ENV && u.protocol === "http:");
  } catch {
    return false;
  }
}
async function readBody(req) {
  let raw;
  if (req.body !== void 0 && req.body !== null) {
    raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  } else {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 8192) throw new Error("too large");
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.byteLength(raw) > 8192) throw new Error("too large");
  return JSON.parse(raw || "{}");
}
function clientIp(req) {
  const headers = req.headers || {};
  const pick = (name) => {
    let raw = headers[name];
    if (Array.isArray(raw)) raw = raw[raw.length - 1];
    return typeof raw === "string" ? raw.trim() : "";
  };
  const valid = (ip) => ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : "";
  const hops = pick("x-vercel-forwarded-for").split(",").map((p) => p.trim()).filter(Boolean);
  return valid(pick("x-real-ip")) || valid(hops[hops.length - 1] || "") || "unknown";
}
var hits = /* @__PURE__ */ new Map();
function over(key, max) {
  const now = Date.now();
  if (hits.size > 5e3) {
    for (const [k, v] of hits) if (now - v.at >= 6e4) hits.delete(k);
  }
  let row = hits.get(key);
  if (!row || now - row.at >= 6e4) {
    row = { at: now, n: 0 };
    hits.set(key, row);
  }
  return ++row.n > max;
}
var limited = (req) => over("ip:" + clientIp(req), 90);
function adminHeader(req) {
  const headers = req.headers || {};
  const key = Object.keys(headers).find((k) => k.toLowerCase() === "x-stackmarket-secret");
  if (!key) return void 0;
  return Array.isArray(headers[key]) ? headers[key][0] : headers[key];
}
function adminSecretOk(given) {
  const expected = process.env.STACKMARKET_ADMIN_SECRET;
  if (!expected || typeof given !== "string" || !given) return false;
  const a = crypto2.createHash("sha256").update(given).digest();
  const b = crypto2.createHash("sha256").update(String(expected)).digest();
  return crypto2.timingSafeEqual(a, b);
}
function adminPlayer(value) {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ROSTER, v)) return v;
  return Object.keys(ROSTER).find((id) => ROSTER[id].toLowerCase() === v) || null;
}
function adminGrantsOf(w) {
  return Array.isArray(w.adminGrants) ? w.adminGrants : [];
}
function adminSpinStatus(doc, pid, bankRow) {
  const w = wheelOf(doc, pid);
  const seq = Number(w.seq) || 0;
  const bankSeq = Number(bankRow && bankRow.seq) || 0;
  const bankLast = bankRow && bankRow.last ? bankRow.last.id : null;
  const pending = w.pending.map((s) => ({ id: s.id, seq: s.seq, at: s.at }));
  const consistent = seq >= bankSeq && pending.every((s, i) => Number.isSafeInteger(s.seq) && s.seq <= seq && (i === 0 || s.seq > pending[i - 1].seq) && (s.seq > bankSeq || i === 0 && s.seq === bankSeq && s.id === bankLast));
  return {
    ok: true,
    env: environment(),
    playerId: pid,
    player: ROSTER[pid],
    entry: doc.entries.find((e) => e.player === ROSTER[pid]) || null,
    wheel: { seq, pendingCount: pending.length, pending, spins: Number(w.spins) || 0, total: Number(w.total) || 0, lastId: w.last ? w.last.id : null },
    bank: { seq: bankSeq, spins: Number(bankRow && bankRow.spins) || 0, lastId: bankLast },
    consistent,
    adminGrants: adminGrantsOf(w)
  };
}
async function handleAdmin(req, res, given) {
  if (over("admin:" + clientIp(req), 20)) {
    send(res, 429, { ok: false, error: "Too many requests, slow down" });
    return;
  }
  if (!adminSecretOk(given)) {
    send(res, 401, { ok: false, error: "Unauthorized" });
    return;
  }
  let body;
  try {
    body = await readBody(req);
  } catch {
    send(res, 400, { ok: false, error: "Invalid request" });
    return;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    send(res, 400, { ok: false, error: "Invalid request" });
    return;
  }
  if (body.action !== "admin_grant_spin" && body.action !== "admin_spin_status") {
    send(res, 400, { ok: false, error: "Unknown action" });
    return;
  }
  const pid = adminPlayer(body.player);
  if (!pid) {
    send(res, 400, { ok: false, error: "Unknown player" });
    return;
  }
  const bank = await readBankSecrets(true);
  const state = bank.state || {};
  const bankRow = state.connect4Wheel && state.connect4Wheel[pid] || null;
  const account = state.accounts && state.accounts[pid];
  const hasAccount = !!(account && typeof account.cash === "number" && Number.isFinite(account.cash));
  const hasPin = !!(bank.secrets && bank.secrets[pid] && bank.secrets[pid].pinHash);
  if (body.action === "admin_spin_status") {
    const doc = await loadDoc(true);
    send(res, 200, { ...adminSpinStatus(doc, pid, bankRow), hasAccount, hasPin });
    return;
  }
  const grantId = body.grantId;
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
  if (typeof grantId !== "string" || !/^[a-zA-Z0-9_-]{4,48}$/.test(grantId) || !reason) {
    send(res, 400, { ok: false, error: "grantId and reason are required" });
    return;
  }
  if (!hasAccount) {
    send(res, 409, { ok: false, error: "Player has no bank account" });
    return;
  }
  const id = "admin-" + grantId;
  const at = Date.now();
  const outcome = await updateDoc(async (doc) => {
    const w = wheelOf(doc, pid);
    const grants = adminGrantsOf(w);
    const prior = grants.find((g) => g && g.id === id);
    if (prior) return { settled: true, status: 200, body: { ...adminSpinStatus(doc, pid, bankRow), alreadyGranted: true, grant: prior } };
    const bankSeq = Number(bankRow && bankRow.seq) || 0;
    if ((Number(w.seq) || 0) < bankSeq) {
      if (w.pending.length) return { settled: true, status: 409, body: { ...adminSpinStatus(doc, pid, bankRow), ok: false, error: "Wheel ledger is behind the bank" } };
      w.seq = bankSeq;
      doc.wheel[pid] = w;
    }
    const game = { id, color: 0, moves: "1212121", at, seq: 0, posted: false };
    record(doc, pid, game);
    const after = wheelOf(doc, pid);
    const spin = after.pending.find((s) => s && s.id === id);
    if (!game.posted || !spin) throw new Error("Admin grant was not recorded");
    const grant = { id, seq: spin.seq, at: new Date(at).toISOString(), reason, by: "admin" };
    after.adminGrants = [...grants, grant].slice(-50);
    doc.wheel[pid] = after;
    return { write: true, status: 200, body: { ...adminSpinStatus(doc, pid, bankRow), granted: true, grant } };
  }, true);
  if (outcome.body.granted) console.log("connect4 admin grant:", JSON.stringify({ pid, ...outcome.body.grant }));
  send(res, outcome.status, outcome.body);
}
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  try {
    if (req.method === "GET") {
      if (limited(req)) {
        send(res, 429, { ok: false, error: "Too many requests, slow down" });
        return;
      }
      send(res, 200, { ok: true, entries: await board() });
      return;
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      send(res, 405, { ok: false, error: "Method not allowed" });
      return;
    }
    if (!allowed(req)) {
      send(res, 403, { ok: false, error: "Forbidden origin" });
      return;
    }
    if (limited(req)) {
      send(res, 429, { ok: false, error: "Too many requests, slow down" });
      return;
    }
    const adminGiven = adminHeader(req);
    if (adminGiven !== void 0) {
      await handleAdmin(req, res, adminGiven);
      return;
    }
    const claims = sessionClaims(req);
    if (!claims) {
      send(res, 401, { ok: false, signIn: true, error: "Sign in with your StackMarket PIN to play." });
      return;
    }
    let body;
    try {
      body = await readBody(req);
    } catch {
      send(res, 400, { ok: false, error: "Invalid request" });
      return;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      send(res, 400, { ok: false, error: "Invalid request" });
      return;
    }
    if (!["start", "resume", "move", "resign", "submit"].includes(body.action)) {
      send(res, 400, { ok: false, error: "Unknown action" });
      return;
    }
    const pid = claims.pid;
    if (over("p:" + pid, 60)) {
      send(res, 429, { ok: false, error: "Too many moves, slow down" });
      return;
    }
    let tok = null;
    if (body.action !== "start" && body.action !== "resume") {
      tok = readToken(body.token);
      if (!tok) {
        send(res, 400, { ok: false, error: "Invalid game. Start a new game." });
        return;
      }
      if (tok.pid !== pid) {
        send(res, 403, { ok: false, error: "Invalid game. Start a new game." });
        return;
      }
      if (Date.now() - tok.at > MAX_AGE || tok.at - Date.now() > 6e4) {
        send(res, 400, { ok: false, error: "This game expired. Start a new game." });
        return;
      }
    }
    const useCache = body.action !== "resume";
    let pre = null;
    if (!useLocal() && !(useCache && cachedDoc && Date.now() - cachedDoc.at < 6e4)) {
      pre = useCache ? driveRead(DRIVE, storageFile()) : driveReadFresh(DRIVE, storageFile(), writeFloor);
      pre.catch(() => {
      });
    }
    if (!await sessionValid(claims)) {
      send(res, 401, { ok: false, signIn: true, error: "Sign in with your StackMarket PIN to play." });
      return;
    }
    const fresh = body.action === "start" ? { id: crypto2.randomBytes(12).toString("hex"), color: crypto2.randomInt(2), moves: "", at: Date.now(), seq: 0, posted: false } : null;
    if (fresh) addBotMove(fresh);
    let botCache = null;
    const outcome = await updateDoc(async (doc) => {
      const current = doc.games[pid] || null;
      if (body.action === "resume") {
        const live = current && Date.now() - current.at <= MAX_AGE ? current : null;
        return { status: 200, body: view(pid, live, doc) };
      }
      if (body.action === "start") {
        const now = Date.now();
        let lim = doc.limits[pid];
        if (!lim || now - lim.at >= 24 * 60 * 60 * 1e3) lim = { at: now, n: 0 };
        if (lim.n >= DAILY_GAMES) return { status: 429, body: { ok: false, error: "You reached today's game limit. Try again tomorrow." } };
        if (current && !current.posted) {
          const st = replay(current.moves, current.color, current.resigned);
          if (st && (st.result || playerMoved(current))) {
            if (!st.result) current.resigned = true;
            record(doc, pid, current);
          }
        }
        lim.n++;
        doc.limits[pid] = lim;
        for (const [k, g2] of Object.entries(doc.games)) if (k !== pid && g2 && g2.posted && now - g2.at > MAX_AGE) delete doc.games[k];
        doc.games[pid] = { ...fresh };
        return { write: true, status: 200, body: view(pid, doc.games[pid], doc) };
      }
      if (!current || current.id !== tok.id || current.seq < tok.seq) {
        return { retry: true, status: 409, body: { ...view(pid, current, doc), ok: false, stale: true, error: "Invalid game. Your latest game is shown." } };
      }
      if (current.seq !== tok.seq) {
        return { settled: true, status: 409, body: { ...view(pid, current, doc), ok: false, stale: true, error: "This move is out of date. Your latest game is shown." } };
      }
      const g = current;
      const state = replay(g.moves, g.color, g.resigned);
      if (!state) return { status: 400, body: { ok: false, error: "Invalid game" } };
      if (body.action === "move") {
        if (state.result) return { status: 400, body: { ok: false, error: "This game is already over" } };
        const c = body.column;
        if (state.turn !== g.color || !Number.isInteger(c) || c < 0 || c > 6 || state.board[c].length >= 6) {
          return { status: 400, body: { ok: false, error: "That column is not available" } };
        }
        g.moves += String(c + 1);
        const before = g.moves;
        if (botCache && botCache.before === before) g.moves = botCache.after;
        else {
          addBotMove(g);
          botCache = { before, after: g.moves };
        }
      } else if (body.action === "resign") {
        if (state.result) return { status: 400, body: { ok: false, error: "This game is already over" } };
        g.resigned = true;
      } else {
        if (!state.result) return { status: 400, body: { ok: false, error: "Finish the game before posting" } };
        if (body.moves !== void 0 && body.moves !== g.moves) return { status: 400, body: { ok: false, error: "Game moves do not match" } };
        if (body.result !== void 0 && body.result !== state.result) return { status: 400, body: { ok: false, error: "Game result does not match" } };
        if (g.posted) return { status: 200, body: view(pid, g, doc, { result: state.result, alreadyPosted: true }) };
        record(doc, pid, g);
        return { write: true, status: 200, body: view(pid, g, doc, { result: state.result }) };
      }
      g.seq += 1;
      g.lastAt = Date.now();
      const after = replay(g.moves, g.color, g.resigned);
      if (after.result) record(doc, pid, g);
      return { write: true, status: 200, body: view(pid, g, after.result ? doc : null, after.result ? { result: after.result } : {}) };
    }, body.action === "resume", useCache, pre);
    send(res, outcome.status, outcome.body);
  } catch (err) {
    console.error("connect4 error:", err && err.message);
    if (err && err.storage) send(res, 503, { ok: false, error: "Leaderboard temporarily unavailable. Try again." });
    else send(res, 500, { ok: false, error: "Stack 4 is unavailable right now. Try again." });
  }
};
module.exports.handleWheel = handleWheel;
