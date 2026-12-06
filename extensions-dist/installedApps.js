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

// puter-bridge:@heyputer/backend/src/extensions
var require_extensions = __commonJS({
  "puter-bridge:@heyputer/backend/src/extensions"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/extensions"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/stores/permission/PermissionStore.js
var require_PermissionStore = __commonJS({
  "puter-bridge:@heyputer/backend/src/stores/permission/PermissionStore.js"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/stores/permission/PermissionStore.js"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/util/appIcon.js
var require_appIcon = __commonJS({
  "puter-bridge:@heyputer/backend/src/util/appIcon.js"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/util/appIcon.js"] || {};
  }
});

// extensions/installedApps.ts
var import_core = __toESM(require_core());
var import_http = __toESM(require_http());
var import_extensions = __toESM(require_extensions());
var import_PermissionStore = __toESM(require_PermissionStore());
var import_appIcon = __toESM(require_appIcon());
var stores = import_extensions.extension.import("store");
var handleInstalledApps = async (req, res) => {
  const actor = import_core.Context.get("actor");
  const orderBy = String(
    req.query.orderBy ?? "installed_at"
  );
  if (!import_PermissionStore.INSTALLED_APPS_ORDERS.includes(orderBy)) {
    throw new import_http.HttpError(
      400,
      `Invalid orderBy. Allowed: ${import_PermissionStore.INSTALLED_APPS_ORDERS.join(", ")}`
    );
  }
  const requestedPage = Math.floor(Number(req.query.page));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(Math.max(requestedPage, 1), 1e6) : 1;
  const limit = Math.floor(
    Math.min(Math.max(Number(req.query.limit) || 100, 1), 100)
  );
  const offset = (page - 1) * limit;
  const installedApps = await stores.permission.listAppsGrantedByUser(
    actor.user.id,
    { orderBy, descending: Boolean(req.query.desc), limit, offset }
  );
  const apiBaseUrl = import_extensions.extension.config.api_base_url;
  res.json(
    installedApps.map((app) => {
      const { owner_user_id, ...rest } = app;
      const external = owner_user_id == null || owner_user_id === "";
      return {
        ...rest,
        iconUrl: (0, import_appIcon.getAppIconUrl)(app, { apiBaseUrl }),
        // Direct subdomain URL for the client to try before iconUrl.
        iconCdnUrl: (0, import_appIcon.getAppIconCdnUrl)(app, import_extensions.extension.config),
        external
      };
    })
  );
};
import_extensions.extension.get(
  "/installedApps",
  {
    subdomain: "api",
    requireUserActor: true,
    allowFullAccessToken: true,
    rateLimit: {
      scope: "installed-apps",
      limit: 120,
      window: 6e4,
      key: "user"
    }
  },
  handleInstalledApps
);
export {
  handleInstalledApps
};
