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

// puter-bridge:@heyputer/backend/src/extensions
var require_extensions = __commonJS({
  "puter-bridge:@heyputer/backend/src/extensions"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/extensions"] || {};
  }
});

// extensions/serverInfo.ts
var import_extensions = __toESM(require_extensions());
import fs from "fs/promises";
import os from "os";
var handleServerInfo = async (_req, res) => {
  const osData = {
    platform: os.platform(),
    type: os.type(),
    release: os.release(),
    pretty: `${os.type()} ${os.release()}`
  };
  const cpus = os.cpus();
  const cpuData = {
    model: cpus[0]?.model || "Unknown",
    cores: cpus.length
  };
  const ramData = {
    total: os.totalmem(),
    free: os.freemem(),
    totalGB: (os.totalmem() / 1073741824).toFixed(2),
    freeGB: (os.freemem() / 1073741824).toFixed(2)
  };
  const uptimeSeconds = os.uptime();
  const uptimeData = {
    seconds: uptimeSeconds,
    days: Math.floor(uptimeSeconds / 86400),
    hours: Math.floor(uptimeSeconds % 86400 / 3600),
    minutes: Math.floor(uptimeSeconds % 3600 / 60),
    pretty: `${Math.floor(uptimeSeconds / 86400)}d ${Math.floor(uptimeSeconds % 86400 / 3600)}h ${Math.floor(uptimeSeconds % 3600 / 60)}m`
  };
  let diskData = {
    total: "N/A",
    free: "N/A",
    used: "N/A"
  };
  try {
    const stats = await fs.statfs("/");
    const totalGB = stats.blocks * stats.bsize / 1073741824;
    const freeGB = stats.bfree * stats.bsize / 1073741824;
    const usedGB = (totalGB - freeGB).toFixed(2);
    diskData = {
      total: totalGB.toFixed(2),
      free: freeGB.toFixed(2),
      used: usedGB
    };
  } catch (err) {
    console.error("Disk stats error:", err);
  }
  res.json({
    os: osData,
    cpu: cpuData,
    ram: ramData,
    uptime: uptimeData,
    disk: diskData,
    loadavg: os.loadavg(),
    hostname: os.hostname()
  });
};
import_extensions.extension.get(
  "/serverInfo",
  { subdomain: "api", adminOnly: true },
  handleServerInfo
);
export {
  handleServerInfo
};
