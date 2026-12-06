/*
 * Backend endpoints for Dopame OS Puter features:
 * - Quick recursive file search & type filter (/api/acde/search)
 * - Storage & file type breakdown summary (/api/acde/storage-summary)
 * - Persistent activity log & recent edits (/api/acde/activity)
 */

import { Context } from '@heyputer/backend/src/core';
import { extension } from '@heyputer/backend/src/extensions';
import type { Request, Response } from 'express';

const clients = extension.import('client');

const TEXT_EXTS = new Set([
    'txt', 'md', 'markdown', 'json', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
    'html', 'htm', 'css', 'scss', 'py', 'rb', 'go', 'rs', 'java', 'c', 'cpp',
    'h', 'sh', 'zsh', 'bash', 'yml', 'yaml', 'toml', 'ini', 'conf', 'cfg',
    'xml', 'csv', 'tsv', 'log', 'sql', 'env',
]);
const IMAGE_EXTS = new Set([
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif', 'tif', 'tiff',
]);
const MEDIA_EXTS = new Set([
    'mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'opus', 'mp4', 'webm', 'mov', 'mkv', 'avi',
]);

type FileCategory = 'dir' | 'text' | 'image' | 'media' | 'other';

function classifyEntry(name: string, isDir: boolean): FileCategory {
    if (isDir) return 'dir';
    const dot = name.lastIndexOf('.');
    const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
    if (TEXT_EXTS.has(ext)) return 'text';
    if (IMAGE_EXTS.has(ext)) return 'image';
    if (MEDIA_EXTS.has(ext)) return 'media';
    return 'other';
}

let activityTableReady = false;
async function ensureActivityTable(): Promise<void> {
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
        'CREATE INDEX IF NOT EXISTS idx_acde_activity_user ON acde_activity_log (user_id, id DESC)',
    );
    activityTableReady = true;
}

const routeOpts = {
    subdomain: 'api',
    requireAuth: true,
    allowUnconfirmed: true,
} as const;

extension.get('/api/acde/search', routeOpts, async (req: Request, res: Response) => {
    const actor = Context.get('actor');
    if (!actor?.user?.id) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }
    const username = String(actor.user.username || '');
    const homePrefix = `/${username}`;
    const trashPrefix = `/${username}/trash`;
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const typeFilter = String(req.query.type ?? 'all').trim().toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit) || 60, 1), 150);

    const rows = await clients.db.read(
        `SELECT uuid, name, path, is_dir, size, modified
         FROM fsentries
         WHERE user_id = ? AND path IS NOT NULL AND LOWER(path) != LOWER(?) AND LOWER(path) NOT LIKE ?
         ORDER BY is_dir DESC, modified DESC`,
        [actor.user.id, homePrefix, `${trashPrefix}%`],
    );

    const items = [];
    for (const row of rows) {
        const name = String(row.name ?? '');
        const p = String(row.path ?? '');
        const isDir = Boolean(row.is_dir);
        if (!name || name === '.uuid') continue;
        if (q && !name.toLowerCase().includes(q) && !p.toLowerCase().includes(q)) {
            continue;
        }
        const category = classifyEntry(name, isDir);
        if (typeFilter !== 'all' && category !== typeFilter) {
            continue;
        }
        items.push({
            uid: String(row.uuid ?? ''),
            name,
            path: p,
            is_dir: isDir,
            category,
            size: Number(row.size ?? 0),
            modified: Number(row.modified ?? 0),
        });
        if (items.length >= limit) break;
    }

    res.json({ ok: true, items, total: items.length, query: q, type: typeFilter });
});

extension.get(
    '/api/acde/storage-summary',
    routeOpts,
    async (_req: Request, res: Response) => {
        const actor = Context.get('actor');
        if (!actor?.user?.id) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        const username = String(actor.user.username || '');
        const homePrefix = `/${username}`;
        const trashPrefix = `/${username}/trash`;

        const rows = await clients.db.read(
            `SELECT uuid, name, path, is_dir, size, modified
             FROM fsentries
             WHERE user_id = ? AND path IS NOT NULL AND LOWER(path) != LOWER(?) AND LOWER(path) NOT LIKE ?`,
            [actor.user.id, homePrefix, `${trashPrefix}%`],
        );

        let totalFiles = 0;
        let totalFolders = 0;
        let totalBytes = 0;
        const buckets: Record<'text' | 'image' | 'media' | 'other', { key: string; label: string; count: number; bytes: number }> = {
            text: { key: 'text', label: 'Documents & Text', count: 0, bytes: 0 },
            image: { key: 'image', label: 'Images', count: 0, bytes: 0 },
            media: { key: 'media', label: 'Audio & Video', count: 0, bytes: 0 },
            other: { key: 'other', label: 'Other Files', count: 0, bytes: 0 },
        };
        const files: Array<{ uid: string; name: string; path: string; size: number; modified: number; category: FileCategory }> = [];

        for (const row of rows) {
            const name = String(row.name ?? '');
            const p = String(row.path ?? '');
            const isDir = Boolean(row.is_dir);
            const size = Number(row.size ?? 0);
            if (isDir) {
                totalFolders += 1;
                continue;
            }
            totalFiles += 1;
            totalBytes += size;
            const cat = classifyEntry(name, false);
            if (cat !== 'dir') {
                buckets[cat].count += 1;
                buckets[cat].bytes += size;
            }
            files.push({
                uid: String(row.uuid ?? ''),
                name,
                path: p,
                size,
                modified: Number(row.modified ?? 0),
                category: cat,
            });
        }

        files.sort((a, b) => b.size - a.size);
        const quotaBytes = Number(
            actor.user.free_storage ?? extension.config.storage_capacity ?? 1073741824,
        );

        res.json({
            ok: true,
            totalFiles,
            totalFolders,
            totalBytes,
            quotaBytes,
            usedPercent: quotaBytes > 0 ? Math.min(100, Number(((totalBytes / quotaBytes) * 100).toFixed(2))) : 0,
            categories: Object.values(buckets),
            largestFiles: files.slice(0, 5),
        });
    },
);

extension.get('/api/acde/activity', routeOpts, async (req: Request, res: Response) => {
    const actor = Context.get('actor');
    if (!actor?.user?.id) {
        res.status(401).json({ error: 'Authentication required' });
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
        [actor.user.id, limit],
    );
    res.json({
        ok: true,
        entries: rows.map((r) => ({
            id: Number(r.id),
            action: String(r.action),
            path: String(r.path),
            name: String(r.name),
            detail: r.detail != null ? String(r.detail) : null,
            created_at: Number(r.created_at),
        })),
    });
});

extension.post('/api/acde/activity', routeOpts, async (req: Request, res: Response) => {
    const actor = Context.get('actor');
    if (!actor?.user?.id) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }
    await ensureActivityTable();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action ?? 'update').slice(0, 40);
    const targetPath = String(body.path ?? '').slice(0, 2048);
    const name = String(body.name ?? targetPath.split('/').pop() ?? '').slice(0, 512);
    const detail = body.detail != null ? String(body.detail).slice(0, 512) : null;
    if (!targetPath) {
        res.status(400).json({ error: 'path is required' });
        return;
    }
    const createdAt = Math.floor(Date.now() / 1000);
    const result = await clients.db.write(
        `INSERT INTO acde_activity_log (user_id, action, path, name, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [actor.user.id, action, targetPath, name, detail, createdAt],
    );
    res.json({
        ok: true,
        entry: {
            id: Number(result.insertId),
            action,
            path: targetPath,
            name,
            detail,
            created_at: createdAt,
        },
    });
});

extension.delete('/api/acde/activity', routeOpts, async (_req: Request, res: Response) => {
    const actor = Context.get('actor');
    if (!actor?.user?.id) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }
    await ensureActivityTable();
    await clients.db.write('DELETE FROM acde_activity_log WHERE user_id = ?', [
        actor.user.id,
    ]);
    res.json({ ok: true });
});

extension.get(
    '/marketplace/subscriptions/current',
    routeOpts,
    (_req: Request, res: Response) => {
        res.json({ subscription: null, plan: 'local' });
    },
);
