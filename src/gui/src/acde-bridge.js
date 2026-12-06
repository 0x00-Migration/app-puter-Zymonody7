/*
 * Dopame OS module bridge for Puter.
 * Exposes acde:open (multi-window launch) and acde:actions (Manager AI tool actions).
 */

import { actions } from 'acde:actions';
import { capabilities } from 'acde:capabilities';
import { open } from 'acde:open';

const normalizePuterPath = (rawPath) => {
    const p = String(rawPath || '').trim();
    const username = window.user?.username;
    if (!p || p === '~') {
        return username ? `/${username}` : '/';
    }
    if (p.startsWith('~/') && username) {
        return `/${username}/${p.slice(2)}`;
    }
    if (!p.startsWith('/') && username) {
        return `/${username}/${p}`;
    }
    return p;
};

const ensureSignedIn = () => {
    if (!window.puter?.fs || !window.user?.username) {
        return {
            ok: false,
            error: {
                code: 'unauthenticated',
                message: 'Please sign in or create an account in Puter first.',
            },
        };
    }
    return { ok: true };
};

const refreshOpenViews = async (affectedPath, kind = 'update') => {
    try {
        window.dispatchEvent(
            new CustomEvent('acde-fs-external-write', {
                detail: { path: affectedPath, kind },
            }),
        );
        const dash = window.dashboard_object;
        if (dash && dash.currentPath) {
            await dash.refresh?.();
        }
        window.dispatchEvent(new CustomEvent('acde-features-refresh'));
    } catch {
        // best-effort UI refresh
    }
};

window.__acdeOpenNewWindow = async () => {
    if (capabilities.mode !== 'standalone') {
        try {
            return await open('puter', { kind: 'open-window' });
        } catch {
            // Fall back to an in-app Explorer window when desktop launch is unavailable
        }
    }
    return window.acdeOpenExplorerWindow?.() || null;
};

actions.handle('list_files', async (args) => {
    const auth = ensureSignedIn();
    if (!auth.ok) return { error: auth.error };
    try {
        const targetPath = normalizePuterPath(args?.path || '~');
        const entries = await window.puter.fs.readdir(targetPath);
        return {
            ok: true,
            output: {
                path: targetPath,
                items: (entries || []).map((e) => ({
                    name: e.name,
                    path: e.path,
                    is_dir: Boolean(e.is_dir),
                    size: Number(e.size || 0),
                    modified: e.modified ?? null,
                })),
            },
        };
    } catch (err) {
        return {
            error: {
                code: 'fs_error',
                message: err?.message || String(err),
            },
        };
    }
});

actions.handle('create_folder', async (args) => {
    const auth = ensureSignedIn();
    if (!auth.ok) return { error: auth.error };
    const targetPath = normalizePuterPath(args?.path);
    if (!args?.path || targetPath === `/${window.user.username}`) {
        return { error: { code: 'invalid_args', message: 'A folder path is required.' } };
    }
    try {
        const created = await window.puter.fs.mkdir(targetPath, {
            createMissingParents: true,
            dedupeName: false,
        });
        await window.acdeRecordActivity?.('mkdir', created?.path || targetPath, 'AI action');
        await refreshOpenViews(created?.path || targetPath, 'mkdir');
        return {
            ok: true,
            output: {
                name: created?.name || targetPath.split('/').pop(),
                path: created?.path || targetPath,
                uid: created?.uid ?? null,
            },
        };
    } catch (err) {
        return {
            error: {
                code: 'fs_error',
                message: err?.message || String(err),
            },
        };
    }
});

actions.handle('read_file', async (args) => {
    const auth = ensureSignedIn();
    if (!auth.ok) return { error: auth.error };
    if (!args?.path) {
        return { error: { code: 'invalid_args', message: 'path is required.' } };
    }
    try {
        const targetPath = normalizePuterPath(args.path);
        const blob = await window.puter.fs.read(targetPath);
        const content = typeof blob === 'string' ? blob : await blob.text();
        return {
            ok: true,
            output: {
                path: targetPath,
                content,
                size: content.length,
            },
        };
    } catch (err) {
        return {
            error: {
                code: 'fs_error',
                message: err?.message || String(err),
            },
        };
    }
});

actions.handle('write_file', async (args) => {
    const auth = ensureSignedIn();
    if (!auth.ok) return { error: auth.error };
    if (!args?.path) {
        return { error: { code: 'invalid_args', message: 'path is required.' } };
    }
    try {
        const targetPath = normalizePuterPath(args.path);
        const content = String(args?.content ?? '');
        const written = await window.puter.fs.write(targetPath, content, {
            overwrite: true,
            createMissingParents: true,
        });
        await window.acdeRecordActivity?.('edit', written?.path || targetPath, 'AI action');
        await refreshOpenViews(written?.path || targetPath, 'write');
        return {
            ok: true,
            output: {
                path: written?.path || targetPath,
                name: written?.name || targetPath.split('/').pop(),
                size: content.length,
            },
        };
    } catch (err) {
        return {
            error: {
                code: 'fs_error',
                message: err?.message || String(err),
            },
        };
    }
});

actions.handle('rename_item', async (args) => {
    const auth = ensureSignedIn();
    if (!auth.ok) return { error: auth.error };
    if (!args?.path || !args?.newName) {
        return {
            error: { code: 'invalid_args', message: 'path and newName are required.' },
        };
    }
    try {
        const targetPath = normalizePuterPath(args.path);
        const renamed = await window.puter.fs.rename(targetPath, String(args.newName).trim());
        await window.acdeRecordActivity?.('rename', renamed?.path || targetPath, `-> ${args.newName}`);
        await refreshOpenViews(renamed?.path || targetPath, 'rename');
        return {
            ok: true,
            output: {
                oldPath: targetPath,
                path: renamed?.path || targetPath,
                name: renamed?.name || args.newName,
            },
        };
    } catch (err) {
        return {
            error: {
                code: 'fs_error',
                message: err?.message || String(err),
            },
        };
    }
});

actions.handle('delete_item', async (args) => {
    const auth = ensureSignedIn();
    if (!auth.ok) return { error: auth.error };
    if (!args?.path) {
        return { error: { code: 'invalid_args', message: 'path is required.' } };
    }
    try {
        const targetPath = normalizePuterPath(args.path);
        await window.puter.fs.delete(targetPath);
        await window.acdeRecordActivity?.('delete', targetPath, 'AI action');
        await refreshOpenViews(targetPath, 'delete');
        return {
            ok: true,
            output: {
                deleted: true,
                path: targetPath,
            },
        };
    } catch (err) {
        return {
            error: {
                code: 'fs_error',
                message: err?.message || String(err),
            },
        };
    }
});
