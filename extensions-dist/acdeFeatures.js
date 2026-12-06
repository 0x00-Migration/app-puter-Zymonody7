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

// puter-bridge:@heyputer/backend/src/extensions
var require_extensions = __commonJS({
  "puter-bridge:@heyputer/backend/src/extensions"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/extensions"] || {};
  }
});

// extensions/acdeFeatures.ts
var require_acdeFeatures = __commonJS({
  "extensions/acdeFeatures.ts"() {
    var import_core = __toESM(require_core());
    var import_extensions = __toESM(require_extensions());
    var clients = import_extensions.extension.import("client");
    var TEXT_EXTS = /* @__PURE__ */ new Set([
      "txt",
      "md",
      "markdown",
      "json",
      "js",
      "mjs",
      "cjs",
      "ts",
      "tsx",
      "jsx",
      "html",
      "htm",
      "css",
      "scss",
      "py",
      "rb",
      "go",
      "rs",
      "java",
      "c",
      "cpp",
      "h",
      "sh",
      "zsh",
      "bash",
      "yml",
      "yaml",
      "toml",
      "ini",
      "conf",
      "cfg",
      "xml",
      "csv",
      "tsv",
      "log",
      "sql",
      "env"
    ]);
    var IMAGE_EXTS = /* @__PURE__ */ new Set([
      "png",
      "jpg",
      "jpeg",
      "gif",
      "webp",
      "svg",
      "bmp",
      "ico",
      "avif",
      "tif",
      "tiff"
    ]);
    var MEDIA_EXTS = /* @__PURE__ */ new Set([
      "mp3",
      "wav",
      "ogg",
      "flac",
      "aac",
      "m4a",
      "opus",
      "mp4",
      "webm",
      "mov",
      "mkv",
      "avi"
    ]);
    function classifyEntry(name, isDir) {
      if (isDir) return "dir";
      const dot = name.lastIndexOf(".");
      const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
      if (TEXT_EXTS.has(ext)) return "text";
      if (IMAGE_EXTS.has(ext)) return "image";
      if (MEDIA_EXTS.has(ext)) return "media";
      return "other";
    }
    var activityTableReady = false;
    async function ensureActivityTable() {
      if (activityTableReady) return;
      await clients.db.write(`
        CREATE TABLE IF NOT EXISTS acde_activity_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            action TEXT NOT NULL,
            path TEXT NOT NULL,
            name TEXT NOT NULL,
            detail TEXT,
            created_at INTEGER NOT NULL
        )
    `);
      await clients.db.write(
        "CREATE INDEX IF NOT EXISTS idx_acde_activity_user ON acde_activity_log (user_id, id DESC)"
      );
      activityTableReady = true;
    }
    var routeOpts = {
      subdomain: "api",
      requireAuth: true,
      allowUnconfirmed: true
    };
    import_extensions.extension.get("/api/acde/search", routeOpts, async (req, res) => {
      const actor = import_core.Context.get("actor");
      if (!actor?.user?.id) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      const username = String(actor.user.username || "");
      const homePrefix = `/${username}`;
      const trashPrefix = `/${username}/trash`;
      const q = String(req.query.q ?? "").trim().toLowerCase();
      const typeFilter = String(req.query.type ?? "all").trim().toLowerCase();
      const limit = Math.min(Math.max(Number(req.query.limit) || 60, 1), 150);
      const rows = await clients.db.read(
        `SELECT uuid, name, path, is_dir, size, modified
         FROM fsentries
         WHERE user_id = ? AND path IS NOT NULL AND LOWER(path) != LOWER(?) AND LOWER(path) NOT LIKE ?
         ORDER BY is_dir DESC, modified DESC`,
        [actor.user.id, homePrefix, `${trashPrefix}%`]
      );
      const items = [];
      for (const row of rows) {
        const name = String(row.name ?? "");
        const p = String(row.path ?? "");
        const isDir = Boolean(row.is_dir);
        if (!name || name === ".uuid") continue;
        if (q && !name.toLowerCase().includes(q) && !p.toLowerCase().includes(q)) {
          continue;
        }
        const category = classifyEntry(name, isDir);
        if (typeFilter !== "all" && category !== typeFilter) {
          continue;
        }
        items.push({
          uid: String(row.uuid ?? ""),
          name,
          path: p,
          is_dir: isDir,
          category,
          size: Number(row.size ?? 0),
          modified: Number(row.modified ?? 0)
        });
        if (items.length >= limit) break;
      }
      res.json({ ok: true, items, total: items.length, query: q, type: typeFilter });
    });
    import_extensions.extension.get(
      "/api/acde/storage-summary",
      routeOpts,
      async (_req, res) => {
        const actor = import_core.Context.get("actor");
        if (!actor?.user?.id) {
          res.status(401).json({ error: "Authentication required" });
          return;
        }
        const username = String(actor.user.username || "");
        const homePrefix = `/${username}`;
        const trashPrefix = `/${username}/trash`;
        const rows = await clients.db.read(
          `SELECT uuid, name, path, is_dir, size, modified
             FROM fsentries
             WHERE user_id = ? AND path IS NOT NULL AND LOWER(path) != LOWER(?) AND LOWER(path) NOT LIKE ?`,
          [actor.user.id, homePrefix, `${trashPrefix}%`]
        );
        let totalFiles = 0;
        let totalFolders = 0;
        let totalBytes = 0;
        const buckets = {
          text: { key: "text", label: "Documents & Text", count: 0, bytes: 0 },
          image: { key: "image", label: "Images", count: 0, bytes: 0 },
          media: { key: "media", label: "Audio & Video", count: 0, bytes: 0 },
          other: { key: "other", label: "Other Files", count: 0, bytes: 0 }
        };
        const files = [];
        for (const row of rows) {
          const name = String(row.name ?? "");
          const p = String(row.path ?? "");
          const isDir = Boolean(row.is_dir);
          const size = Number(row.size ?? 0);
          if (isDir) {
            totalFolders += 1;
            continue;
          }
          totalFiles += 1;
          totalBytes += size;
          const cat = classifyEntry(name, false);
          if (cat !== "dir") {
            buckets[cat].count += 1;
            buckets[cat].bytes += size;
          }
          files.push({
            uid: String(row.uuid ?? ""),
            name,
            path: p,
            size,
            modified: Number(row.modified ?? 0),
            category: cat
          });
        }
        files.sort((a, b) => b.size - a.size);
        const quotaBytes = Number(
          actor.user.free_storage ?? import_extensions.extension.config.storage_capacity ?? 1073741824
        );
        res.json({
          ok: true,
          totalFiles,
          totalFolders,
          totalBytes,
          quotaBytes,
          usedPercent: quotaBytes > 0 ? Math.min(100, Number((totalBytes / quotaBytes * 100).toFixed(2))) : 0,
          categories: Object.values(buckets),
          largestFiles: files.slice(0, 5)
        });
      }
    );
    import_extensions.extension.get("/api/acde/activity", routeOpts, async (req, res) => {
      const actor = import_core.Context.get("actor");
      if (!actor?.user?.id) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      await ensureActivityTable();
      const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
      const rows = await clients.db.read(
        `SELECT id, action, path, name, detail, created_at
         FROM acde_activity_log
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT ?`,
        [actor.user.id, limit]
      );
      res.json({
        ok: true,
        entries: rows.map((r) => ({
          id: Number(r.id),
          action: String(r.action),
          path: String(r.path),
          name: String(r.name),
          detail: r.detail != null ? String(r.detail) : null,
          created_at: Number(r.created_at)
        }))
      });
    });
    import_extensions.extension.post("/api/acde/activity", routeOpts, async (req, res) => {
      const actor = import_core.Context.get("actor");
      if (!actor?.user?.id) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      await ensureActivityTable();
      const body = req.body ?? {};
      const action = String(body.action ?? "update").slice(0, 40);
      const targetPath = String(body.path ?? "").slice(0, 2048);
      const name = String(body.name ?? targetPath.split("/").pop() ?? "").slice(0, 512);
      const detail = body.detail != null ? String(body.detail).slice(0, 512) : null;
      if (!targetPath) {
        res.status(400).json({ error: "path is required" });
        return;
      }
      const createdAt = Math.floor(Date.now() / 1e3);
      const result = await clients.db.write(
        `INSERT INTO acde_activity_log (user_id, action, path, name, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [actor.user.id, action, targetPath, name, detail, createdAt]
      );
      res.json({
        ok: true,
        entry: {
          id: Number(result.insertId),
          action,
          path: targetPath,
          name,
          detail,
          created_at: createdAt
        }
      });
    });
    import_extensions.extension.delete("/api/acde/activity", routeOpts, async (_req, res) => {
      const actor = import_core.Context.get("actor");
      if (!actor?.user?.id) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      await ensureActivityTable();
      await clients.db.write("DELETE FROM acde_activity_log WHERE user_id = ?", [
        actor.user.id
      ]);
      res.json({ ok: true });
    });
    import_extensions.extension.get(
      "/marketplace/subscriptions/current",
      routeOpts,
      (_req, res) => {
        res.json({ subscription: null, plan: "local" });
      }
    );
  }
});
export default require_acdeFeatures();
