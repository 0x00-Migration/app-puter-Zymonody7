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

// puter-bridge:@heyputer/backend/src/exports
var require_exports = __commonJS({
  "puter-bridge:@heyputer/backend/src/exports"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/exports"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/extensions
var require_extensions = __commonJS({
  "puter-bridge:@heyputer/backend/src/extensions"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/extensions"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/services/metering/consts
var require_consts = __commonJS({
  "puter-bridge:@heyputer/backend/src/services/metering/consts"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/services/metering/consts"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/services/metering/utils
var require_utils = __commonJS({
  "puter-bridge:@heyputer/backend/src/services/metering/utils"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/services/metering/utils"] || {};
  }
});

// extensions/metering.ts
var import_core = __toESM(require_core());
var import_http = __toESM(require_http());
var import_exports = __toESM(require_exports());
var import_extensions = __toESM(require_extensions());
var import_consts = __toESM(require_consts());
var import_utils = __toESM(require_utils());
var services = import_extensions.extension.import("service");
var stores = import_extensions.extension.import("store");
var ALL_COSTS_TTL_MS = 10 * 60 * 1e3;
var cachedAllCosts = null;
var allCostsExpireAt = 0;
function collectAllCosts() {
  const all = [];
  const collect = (source, kind) => {
    for (const [name, instance] of Object.entries(source)) {
      const fn = instance?.getReportedCosts;
      if (typeof fn !== "function") continue;
      try {
        const entries = fn.call(instance);
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          all.push({ ...entry, registry: kind, registryKey: name });
        }
      } catch (e) {
        console.warn(
          `[metering] getReportedCosts failed for ${kind}:${name}:`,
          e.message
        );
      }
    }
  };
  collect(import_exports.driversContainers, "driver");
  collect(import_exports.controllersContainers, "controller");
  collect(import_exports.servicesContainers, "service");
  return all;
}
var scaleUsageByType = (usage, multiplier) => {
  const out = {};
  for (const [key, value] of Object.entries(usage)) {
    if (key === "total" || key === "allowanceUsed" || key === "overdraftSettled") {
      out[key] = (0, import_utils.toCredits)(Number(value) || 0, multiplier);
    } else if (value && typeof value === "object" && typeof value.cost === "number") {
      out[key] = {
        ...value,
        cost: (0, import_utils.toCredits)(value.cost, multiplier)
      };
    } else {
      out[key] = value;
    }
  }
  return out;
};
var handleMeteringUsage = async (_req, res) => {
  const actor = import_core.Context.get("actor");
  const [actorUsage, allowanceInfo] = await Promise.all([
    services.metering.getActorCurrentMonthUsageDetails(actor),
    services.metering.getAllowedUsage(actor)
  ]);
  const multiplier = (0, import_utils.creditMultiplierFrom)(import_extensions.extension.config);
  if (!multiplier) {
    res.json({ ...actorUsage, allowanceInfo });
    return;
  }
  res.json({
    usage: scaleUsageByType(
      actorUsage.usage,
      multiplier
    ),
    appTotals: Object.fromEntries(
      Object.entries(actorUsage.appTotals).map(([appId, totals]) => [
        appId,
        { ...totals, total: (0, import_utils.toCredits)(totals.total, multiplier) }
      ])
    ),
    allowanceInfo: {
      ...allowanceInfo,
      remaining: (0, import_utils.toCredits)(allowanceInfo.remaining, multiplier),
      monthUsageAllowance: (0, import_utils.toCredits)(
        allowanceInfo.monthUsageAllowance,
        multiplier
      ),
      // Monetary addon fields scale; absent ones stay absent rather
      // than materializing as NaN/null. purchasedStorage is bytes.
      addons: Object.fromEntries(
        Object.entries(allowanceInfo.addons ?? {}).map(([k, v]) => [
          k,
          (k === "purchasedCredits" || k === "consumedPurchaseCredits" || k === "overdrawn") && typeof v === "number" ? (0, import_utils.toCredits)(v, multiplier) : v
        ])
      ),
      unit: "credits"
    }
  });
};
var handleMeteringUsageForApp = async (req, res) => {
  const actor = import_core.Context.get("actor");
  let appId = String(req.params.appIdOrName ?? "");
  if (!appId) throw new import_http.HttpError(400, "appId parameter is required");
  if (!appId.startsWith("app-") && appId !== import_consts.GLOBAL_APP_KEY) {
    const app = await stores.app.getByName(appId);
    if (!app) throw new import_http.HttpError(404, "App not found");
    appId = app.uid;
  }
  const appUsage = await services.metering.getActorCurrentMonthAppUsageDetails(
    actor,
    appId
  );
  const multiplier = (0, import_utils.creditMultiplierFrom)(import_extensions.extension.config);
  if (!multiplier) {
    res.json(appUsage);
    return;
  }
  res.json({
    ...scaleUsageByType(
      appUsage,
      multiplier
    ),
    unit: "credits"
  });
};
var handleMeteringGlobalUsage = async (_req, res) => {
  const globalUsage = await services.metering.getGlobalUsage();
  res.json(globalUsage);
};
var handleMeteringAllCosts = async (_req, res) => {
  if (!cachedAllCosts || Date.now() >= allCostsExpireAt) {
    allCostsExpireAt = (Math.floor(Date.now() / ALL_COSTS_TTL_MS) + 1) * ALL_COSTS_TTL_MS;
    const raw = collectAllCosts();
    const multiplier = (0, import_utils.creditMultiplierFrom)(import_extensions.extension.config);
    cachedAllCosts = multiplier ? raw.map(
      ({ ucentsPerUnit, costs_currency: _cc, ...rest }) => typeof ucentsPerUnit === "number" ? {
        ...rest,
        creditsPerUnit: (0, import_utils.toCredits)(
          ucentsPerUnit,
          multiplier
        )
      } : rest
    ) : raw;
  }
  res.json({ costs: cachedAllCosts });
};
var USAGE_READ_LIMIT = {
  scope: "metering-usage",
  limit: 120,
  window: 6e4,
  key: "user"
};
import_extensions.extension.get(
  "/metering/usage",
  { subdomain: "api", requireAuth: true, rateLimit: USAGE_READ_LIMIT },
  handleMeteringUsage
);
import_extensions.extension.get(
  "/metering/usage/:appIdOrName",
  { subdomain: "api", requireAuth: true, rateLimit: USAGE_READ_LIMIT },
  handleMeteringUsageForApp
);
import_extensions.extension.get(
  "/metering/globalUsage",
  {
    subdomain: "api",
    adminOnly: true,
    // Sums across every shard of the global aggregate. Admin-gated, so
    // this is loop protection — but one accidental poll is an
    // expensive minute.
    rateLimit: {
      scope: "metering-global-usage",
      limit: 10,
      window: 6e4,
      key: "user"
    }
  },
  handleMeteringGlobalUsage
);
import_extensions.extension.get(
  "/metering/allCosts",
  { subdomain: "api", requireAuth: true, rateLimit: USAGE_READ_LIMIT },
  handleMeteringAllCosts
);
export {
  handleMeteringAllCosts,
  handleMeteringGlobalUsage,
  handleMeteringUsage,
  handleMeteringUsageForApp
};
