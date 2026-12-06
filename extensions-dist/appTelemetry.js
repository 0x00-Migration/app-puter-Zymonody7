import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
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

// puter-bridge:@heyputer/backend/src/core
var require_core = __commonJS({
  "puter-bridge:@heyputer/backend/src/core"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/core"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/core/http
var require_http = __commonJS({
  "puter-bridge:@heyputer/backend/src/core/http"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/core/http"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/drivers/types
var require_types = __commonJS({
  "puter-bridge:@heyputer/backend/src/drivers/types"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/drivers/types"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/services/metering/consts
var require_consts = __commonJS({
  "puter-bridge:@heyputer/backend/src/services/metering/consts"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/services/metering/consts"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/extensions
var require_extensions = __commonJS({
  "puter-bridge:@heyputer/backend/src/extensions"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/extensions"] || {};
  }
});

// extensions/appTelemetry.ts
var import_core = __toESM(require_core());
var import_http = __toESM(require_http());
var import_types = __toESM(require_types());
var import_consts = __toESM(require_consts());
var import_extensions = __toESM(require_extensions());
var DEFAULT_LIMIT = 100;
var MAX_LIMIT = 1e3;
var MAX_OFFSET = 1e5;
var parseIntParam = (value, {
  key,
  min,
  max,
  fallback
}) => {
  if (value === void 0 || value === null) return fallback;
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new import_http.HttpError(
      400,
      `${key} must be an integer between ${min} and ${max}`
    );
  }
  return parsed;
};
var AppTelemetryDriver = class extends import_types.PuterDriver {
  driverInterface = "app-telemetry";
  driverName = "app-telemetry";
  isDefault = true;
  // Declaring nothing here would leave both methods on the generic
  // 600/minute driver default, which does not fit a paginated scan that
  // can ask for MAX_LIMIT rows at MAX_OFFSET. This is a dashboard read —
  // nobody calls it in a loop.
  rateLimit = {
    default: {
      limit: 60,
      window: 6e4,
      bySubscription: {
        [import_consts.DEFAULT_FREE_SUBSCRIPTION]: 30,
        [import_consts.DEFAULT_TEMP_SUBSCRIPTION]: 10
      }
    }
  };
  concurrent = {
    default: {
      limit: 5,
      bySubscription: {
        [import_consts.DEFAULT_FREE_SUBSCRIPTION]: 2,
        [import_consts.DEFAULT_TEMP_SUBSCRIPTION]: 2
      }
    }
  };
  /** Users who have authenticated into the given app (owner-only). */
  async get_users({
    app_uuid,
    limit,
    offset
  } = {}) {
    if (!app_uuid) throw new import_http.HttpError(400, "Missing `app_uuid`");
    const safeLimit = parseIntParam(limit, {
      key: "limit",
      min: 1,
      max: MAX_LIMIT,
      fallback: DEFAULT_LIMIT
    });
    const safeOffset = parseIntParam(offset, {
      key: "offset",
      min: 0,
      max: MAX_OFFSET,
      fallback: 0
    });
    const app = await this.stores.app.getByUid(app_uuid);
    if (!app) throw new import_http.HttpError(404, "App not found");
    const ownerId = app.owner_user_id;
    if (!ownerId) throw new import_http.HttpError(404, "App owner not found");
    const owner = await this.stores.user.getById(ownerId);
    if (!owner?.uuid) throw new import_http.HttpError(404, "App owner not found");
    const actor = import_core.Context.get("actor");
    let ownsApp = false;
    try {
      ownsApp = await this.services.permission.check(
        actor,
        `apps-of-user:${owner.uuid}:write`
      );
    } catch {
    }
    if (!ownsApp) throw new import_http.HttpError(403, "Permission denied");
    const users = await this.stores.permission.listAppAuthenticatedUsers(
      app.id,
      { limit: safeLimit, offset: safeOffset }
    );
    return users.map(
      (u) => u.emailShared ? { user: u.username, user_uuid: u.uuid, user_email: u.email } : { user: u.username, user_uuid: u.uuid }
    );
  }
  /** Count of users who have authenticated into the given app. */
  async user_count({
    app_uuid
  } = {}) {
    if (!app_uuid) throw new import_http.HttpError(400, "Missing `app_uuid`");
    const app = await this.stores.app.getByUid(app_uuid);
    if (!app) throw new import_http.HttpError(404, "App not found");
    return this.stores.permission.countAppUsers(app.id);
  }
};
import_extensions.extension.registerDriver("appTelemetry", AppTelemetryDriver);
export {
  AppTelemetryDriver
};
