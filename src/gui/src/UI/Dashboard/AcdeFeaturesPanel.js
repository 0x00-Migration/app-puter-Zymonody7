/*
 * Dopame OS workspace enhancement panels for Puter Files tab:
 * 1. Quick File Search & Type Filter across all folders
 * 2. Storage & File Type Breakdown Summary widget
 * 3. One-Click Duplicate File / Folder & ZIP Archive creation/download
 * 4. Persistent Activity Log & Recent Edits Quick Jump
 */

import path from '../../lib/path.js';

const escapeHtml = (str) =>
    String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const formatBytes = (bytes) => {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const formatTime = (epochSec) => {
    if (!epochSec) return '';
    try {
        return new Date(epochSec * 1000).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });
    } catch {
        return '';
    }
};

export function installActivityRecorder() {
    if (window.__acdeActivityInstalled) return;
    window.__acdeActivityInstalled = true;

    window.acdeRecordActivity = async (action, targetPath, detail = null) => {
        if (!window.auth_token || !targetPath) return;
        try {
            await fetch(`${window.api_origin}/api/acde/activity`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${window.auth_token}`,
                },
                body: JSON.stringify({
                    action,
                    path: targetPath,
                    name: path.basename(targetPath) || targetPath,
                    detail,
                }),
            });
            try {
                localStorage.setItem('acde_activity_ping', String(Date.now()));
            } catch {
                // ignore storage quota
            }
            window.dispatchEvent(new CustomEvent('acde-features-refresh'));
        } catch {
            // best-effort logging
        }
    };

    window.addEventListener('acde-activity-record', (e) => {
        const d = e?.detail;
        if (d?.action && d?.path) {
            void window.acdeRecordActivity(d.action, d.path, d.detail || null);
        }
    });

    window.addEventListener('storage', (e) => {
        if (e.key === 'acde_activity_ping') {
            window.dispatchEvent(new CustomEvent('acde-features-refresh'));
        }
    });
}

export function getAcdeToolbarHtml() {
    return `
    <div class="acde-tools-bar" role="region" aria-label="Workspace tools" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 14px;border-bottom:1px solid rgba(128,128,128,0.16);background:rgba(248,250,252,0.85);flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:6px;flex:1;min-width:240px;flex-wrap:wrap;">
            <input type="search" class="acde-search-input" aria-label="Search files across folders" placeholder="Search all files across folders..." style="padding:5px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:12.5px;min-width:190px;max-width:260px;background:#fff;color:#111827;" />
            <button type="button" class="acde-search-btn" aria-label="Search files" style="padding:5px 10px;border:1px solid #d1d5db;border-radius:6px;background:#fff;color:#111827;font-size:12px;font-weight:500;cursor:pointer;">Search</button>
            <div role="group" aria-label="File type filter" style="display:flex;align-items:center;gap:4px;">
                <button type="button" class="acde-type-btn active" data-type="all" aria-pressed="true" style="padding:4px 8px;border:1px solid #2563eb;border-radius:5px;background:#eff6ff;color:#1d4ed8;font-size:11.5px;font-weight:600;cursor:pointer;">All</button>
                <button type="button" class="acde-type-btn" data-type="dir" aria-pressed="false" style="padding:4px 8px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#374151;font-size:11.5px;cursor:pointer;">Folders</button>
                <button type="button" class="acde-type-btn" data-type="text" aria-pressed="false" style="padding:4px 8px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#374151;font-size:11.5px;cursor:pointer;">Text</button>
                <button type="button" class="acde-type-btn" data-type="image" aria-pressed="false" style="padding:4px 8px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#374151;font-size:11.5px;cursor:pointer;">Images</button>
            </div>
            <button type="button" class="acde-search-clear" aria-label="Clear file search" hidden style="padding:4px 8px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#6b7280;font-size:11.5px;cursor:pointer;">Clear</button>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <button type="button" class="acde-zip-folder-btn" aria-label="Create ZIP archive of current folder" style="padding:5px 10px;border:1px solid #d1d5db;border-radius:6px;background:#fff;color:#111827;font-size:12px;font-weight:500;cursor:pointer;">Archive Folder (.zip)</button>
            <button type="button" class="acde-storage-btn" aria-label="Storage Summary" aria-expanded="false" style="padding:5px 10px;border:1px solid #d1d5db;border-radius:6px;background:#fff;color:#111827;font-size:12px;font-weight:500;cursor:pointer;">Storage Summary</button>
            <button type="button" class="acde-activity-btn" aria-label="Activity Log" aria-expanded="false" style="padding:5px 10px;border:1px solid #d1d5db;border-radius:6px;background:#fff;color:#111827;font-size:12px;font-weight:500;cursor:pointer;">Activity Log</button>
        </div>
    </div>
    <div class="acde-tools-status" role="status" aria-live="polite" hidden style="padding:5px 14px;background:#eef2ff;color:#1e40af;font-size:12px;border-bottom:1px solid #c7d2fe;"></div>
    <section class="acde-search-panel" aria-label="Search results" hidden style="padding:10px 14px;border-bottom:1px solid #e5e7eb;background:#ffffff;max-height:240px;overflow:auto;"></section>
    <section class="acde-storage-panel" aria-label="Storage summary" hidden style="padding:12px 14px;border-bottom:1px solid #e5e7eb;background:#ffffff;"></section>
    <section class="acde-activity-panel" aria-label="Activity log" hidden style="padding:12px 14px;border-bottom:1px solid #e5e7eb;background:#ffffff;max-height:240px;overflow:auto;"></section>
    `;
}

export async function duplicatePuterItem(tabFiles, srcPath) {
    if (!srcPath) return null;
    const parentDir = path.dirname(srcPath);
    const base = path.basename(srcPath);
    const dot = base.lastIndexOf('.');
    const hasExt = dot > 0;
    const stem = hasExt ? base.slice(0, dot) : base;
    const ext = hasExt ? base.slice(dot) : '';
    const candidateName = `${stem} (copy)${ext}`;
    const copied = await window.puter.fs.copy(srcPath, parentDir, {
        newName: candidateName,
        dedupeName: true,
    });
    const entry = Array.isArray(copied) ? copied[0] : copied;
    await window.acdeRecordActivity?.('duplicate', entry?.path || `${parentDir}/${candidateName}`, `from ${base}`);
    if (entry?.path && tabFiles?.currentPath === parentDir && window.UIDashboardFileItem) {
        await window.UIDashboardFileItem(entry);
    } else if (tabFiles?.refresh) {
        await tabFiles.refresh();
    }
    window.dispatchEvent(new CustomEvent('acde-features-refresh'));
    return entry;
}

export async function archiveFolderAsZip(tabFiles, folderPath) {
    const target = folderPath || tabFiles?.currentPath;
    if (!target || typeof fflate === 'undefined') return null;
    const entries = await window.puter.fs.readdir(target);
    const filesMap = {};
    const collect = async (dirPath, prefix) => {
        const children = await window.puter.fs.readdir(dirPath);
        for (const entry of children || []) {
            if (!entry?.name || entry.name.startsWith('.')) continue;
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.is_dir) {
                await collect(entry.path, rel);
            } else {
                const blob = await window.puter.fs.read(entry.path);
                const buf = typeof blob === 'string'
                    ? new TextEncoder().encode(blob)
                    : new Uint8Array(await blob.arrayBuffer());
                filesMap[rel] = [buf, { level: 6 }];
            }
        }
    };
    await collect(target, '');
    if (Object.keys(filesMap).length === 0 && (entries || []).length === 0) {
        filesMap['README.txt'] = [new TextEncoder().encode(`Empty folder archive: ${target}\n`), { level: 6 }];
    }
    const zipped = fflate.zipSync(filesMap);
    const zipBlob = new Blob([zipped], { type: 'application/zip' });
    const folderName = path.basename(target) || 'archive';
    const parentDir = path.dirname(target);
    const destPath = parentDir && parentDir !== '/' && target !== `/${window.user?.username}`
        ? `${target}/${folderName}.zip`
        : `${target}/${folderName}.zip`;
    const written = await window.puter.fs.write(destPath, zipBlob, {
        overwrite: false,
        dedupeName: true,
    });
    await window.acdeRecordActivity?.('zip', written?.path || destPath, `${Object.keys(filesMap).length} file(s)`);
    if (written && tabFiles?.currentPath === path.dirname(written.path) && window.UIDashboardFileItem) {
        await window.UIDashboardFileItem(written);
    } else if (tabFiles?.refresh) {
        await tabFiles.refresh();
    }
    window.dispatchEvent(new CustomEvent('acde-features-refresh'));
    return written;
}

export function mountAcdeFeaturesPanel(tabFiles, $elWindow) {
    installActivityRecorder();
    const root = $elWindow?.[0];
    if (!root) return;

    const searchInput = root.querySelector('.acde-search-input');
    const searchBtn = root.querySelector('.acde-search-btn');
    const clearBtn = root.querySelector('.acde-search-clear');
    const typeBtns = Array.from(root.querySelectorAll('.acde-type-btn'));
    const zipFolderBtn = root.querySelector('.acde-zip-folder-btn');
    const storageBtn = root.querySelector('.acde-storage-btn');
    const activityBtn = root.querySelector('.acde-activity-btn');

    const statusBar = root.querySelector('.acde-tools-status');
    const searchPanel = root.querySelector('.acde-search-panel');
    const storagePanel = root.querySelector('.acde-storage-panel');
    const activityPanel = root.querySelector('.acde-activity-panel');
    if (!searchInput || !searchPanel || !storagePanel || !activityPanel) return;

    let selectedType = 'all';

    const showStatus = (msg) => {
        if (!statusBar) return;
        statusBar.textContent = msg;
        statusBar.hidden = !msg;
    };

    const openItemPath = async (itemPath, isDir, uid) => {
        if (isDir) {
            tabFiles.pushNavHistory?.(itemPath);
            await tabFiles.renderDirectory(itemPath);
            return;
        }
        const parentDir = path.dirname(itemPath);
        if (parentDir && tabFiles.currentPath !== parentDir) {
            tabFiles.pushNavHistory?.(parentDir);
            await tabFiles.renderDirectory(parentDir);
        }
        if (typeof window.open_item === 'function') {
            await window.open_item({ path: itemPath, uid, is_dir: false });
        }
    };

    const runSearch = async () => {
        const q = searchInput.value.trim();
        if (!q && selectedType === 'all') {
            searchPanel.hidden = true;
            clearBtn.hidden = true;
            return;
        }
        clearBtn.hidden = false;
        searchPanel.hidden = false;
        searchPanel.innerHTML = '<div style="font-size:12.5px;color:#6b7280;">Searching files...</div>';
        try {
            const url = `${window.api_origin}/api/acde/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(selectedType)}`;
            const resp = await fetch(url, {
                headers: { Authorization: `Bearer ${window.auth_token}` },
            });
            const data = await resp.json();
            const items = data?.items || [];
            if (items.length === 0) {
                searchPanel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;"><h4 style="margin:0;font-size:13px;">Search Results (0)</h4><span style="font-size:12px;color:#6b7280;">No matching files or folders.</span></div>`;
                return;
            }
            const rowsHtml = items.map((it) => `
                <div role="listitem" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 4px;border-bottom:1px solid #f1f5f9;">
                    <div style="min-width:0;flex:1;">
                        <div style="font-size:13px;font-weight:600;color:#111827;">${escapeHtml(it.name)} <span style="font-size:11px;font-weight:500;color:#4f46e5;background:#eef2ff;padding:1px 6px;border-radius:999px;margin-left:4px;">${escapeHtml(it.category)}</span></div>
                        <div style="font-size:11.5px;color:#6b7280;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.path)}${it.is_dir ? '' : ` · ${formatBytes(it.size)}`}</div>
                    </div>
                    <div style="display:flex;gap:6px;flex-shrink:0;">
                        <button type="button" class="acde-sr-open" data-path="${escapeHtml(it.path)}" data-dir="${it.is_dir ? '1' : '0'}" data-uid="${escapeHtml(it.uid)}" style="padding:3px 9px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#111827;font-size:12px;cursor:pointer;">Open</button>
                        <button type="button" class="acde-sr-dup" data-path="${escapeHtml(it.path)}" style="padding:3px 9px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#111827;font-size:12px;cursor:pointer;">Duplicate</button>
                    </div>
                </div>
            `).join('');
            searchPanel.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <h4 style="margin:0;font-size:13px;color:#111827;">Search Results (${items.length})</h4>
                </div>
                <div role="list">${rowsHtml}</div>
            `;
            searchPanel.querySelectorAll('.acde-sr-open').forEach((btn) => {
                btn.onclick = () =>
                    openItemPath(
                        btn.getAttribute('data-path'),
                        btn.getAttribute('data-dir') === '1',
                        btn.getAttribute('data-uid'),
                    );
            });
            searchPanel.querySelectorAll('.acde-sr-dup').forEach((btn) => {
                btn.onclick = async () => {
                    const p = btn.getAttribute('data-path');
                    const copied = await duplicatePuterItem(tabFiles, p);
                    showStatus(`Duplicated ${path.basename(p)} -> ${copied?.name || 'copy'}`);
                    await runSearch();
                };
            });
        } catch (err) {
            searchPanel.innerHTML = `<div style="color:#b91c1c;font-size:12.5px;">Search error: ${escapeHtml(err?.message || err)}</div>`;
        }
    };

    const loadStorageSummary = async () => {
        if (storagePanel.hidden) return;
        storagePanel.innerHTML = '<div style="font-size:12.5px;color:#6b7280;">Loading storage breakdown...</div>';
        try {
            const resp = await fetch(`${window.api_origin}/api/acde/storage-summary`, {
                headers: { Authorization: `Bearer ${window.auth_token}` },
            });
            const data = await resp.json();
            const cats = (data.categories || []).map((c) => `
                <div style="flex:1;min-width:120px;padding:8px 10px;border:1px solid #e5e7eb;border-radius:8px;background:#f8fafc;">
                    <div style="font-size:11.5px;color:#6b7280;">${escapeHtml(c.label)}</div>
                    <div style="font-size:14px;font-weight:700;color:#111827;">${c.count} file${c.count === 1 ? '' : 's'}</div>
                    <div style="font-size:12px;color:#374151;">${formatBytes(c.bytes)}</div>
                </div>
            `).join('');
            const top = (data.largestFiles || []).map((f) => `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 0;font-size:12px;border-top:1px solid #f1f5f9;">
                    <span>${escapeHtml(f.path)} (${formatBytes(f.size)})</span>
                    <button type="button" class="acde-st-open" data-path="${escapeHtml(f.path)}" data-uid="${escapeHtml(f.uid)}" style="padding:2px 8px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:11.5px;">Open</button>
                </div>
            `).join('');
            storagePanel.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <h4 style="margin:0;font-size:13.5px;color:#111827;">Storage & File Type Breakdown</h4>
                    <span style="font-size:12px;font-weight:600;color:#1d4ed8;">${data.totalFiles} files · ${data.totalFolders} folders · ${formatBytes(data.totalBytes)} / ${formatBytes(data.quotaBytes)} (${data.usedPercent}%)</span>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">${cats}</div>
                ${top ? `<div style="font-size:12px;font-weight:600;color:#374151;margin-bottom:4px;">Largest Files</div>${top}` : ''}
            `;
            storagePanel.querySelectorAll('.acde-st-open').forEach((btn) => {
                btn.onclick = () =>
                    openItemPath(btn.getAttribute('data-path'), false, btn.getAttribute('data-uid'));
            });
        } catch (err) {
            storagePanel.innerHTML = `<div style="color:#b91c1c;font-size:12.5px;">Failed to load storage summary: ${escapeHtml(err?.message || err)}</div>`;
        }
    };

    const loadActivityLog = async () => {
        if (activityPanel.hidden) return;
        activityPanel.innerHTML = '<div style="font-size:12.5px;color:#6b7280;">Loading activity log...</div>';
        try {
            const resp = await fetch(`${window.api_origin}/api/acde/activity`, {
                headers: { Authorization: `Bearer ${window.auth_token}` },
            });
            const data = await resp.json();
            const entries = data?.entries || [];
            const rows = entries.map((e) => `
                <div role="listitem" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 2px;border-bottom:1px solid #f1f5f9;">
                    <div style="min-width:0;flex:1;">
                        <span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#eff6ff;color:#1d4ed8;font-size:11px;font-weight:600;text-transform:uppercase;margin-right:6px;">${escapeHtml(e.action)}</span>
                        <span style="font-size:12.5px;font-weight:600;color:#111827;">${escapeHtml(e.name)}</span>
                        <span style="font-size:11.5px;color:#6b7280;margin-left:6px;">${escapeHtml(e.path)}${e.detail ? ` (${escapeHtml(e.detail)})` : ''}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                        <span style="font-size:11px;color:#6b7280;">${escapeHtml(formatTime(e.created_at))}</span>
                        ${e.action !== 'delete' ? `<button type="button" class="acde-act-jump" data-path="${escapeHtml(e.path)}" data-dir="${e.action === 'mkdir' ? '1' : '0'}" style="padding:2px 8px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:11.5px;">Jump</button>` : ''}
                    </div>
                </div>
            `).join('');
            activityPanel.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <h4 style="margin:0;font-size:13.5px;color:#111827;">Recent Activity Log (${entries.length})</h4>
                    <button type="button" class="acde-act-clear" style="padding:3px 9px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#374151;font-size:11.5px;cursor:pointer;">Clear Log</button>
                </div>
                ${entries.length ? `<div role="list">${rows}</div>` : '<div style="font-size:12px;color:#6b7280;">No recorded actions yet.</div>'}
            `;
            activityPanel.querySelector('.acde-act-clear').onclick = async () => {
                await fetch(`${window.api_origin}/api/acde/activity`, {
                    method: 'DELETE',
                    headers: { Authorization: `Bearer ${window.auth_token}` },
                });
                await loadActivityLog();
            };
            activityPanel.querySelectorAll('.acde-act-jump').forEach((btn) => {
                btn.onclick = () =>
                    openItemPath(btn.getAttribute('data-path'), btn.getAttribute('data-dir') === '1', '');
            });
        } catch (err) {
            activityPanel.innerHTML = `<div style="color:#b91c1c;font-size:12.5px;">Failed to load activity log: ${escapeHtml(err?.message || err)}</div>`;
        }
    };

    searchBtn.onclick = runSearch;
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            void runSearch();
        }
    });
    clearBtn.onclick = () => {
        searchInput.value = '';
        selectedType = 'all';
        typeBtns.forEach((b) => {
            const active = b.getAttribute('data-type') === 'all';
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
            b.style.borderColor = active ? '#2563eb' : '#d1d5db';
            b.style.background = active ? '#eff6ff' : '#fff';
            b.style.color = active ? '#1d4ed8' : '#374151';
        });
        searchPanel.hidden = true;
        clearBtn.hidden = true;
        showStatus('');
    };

    typeBtns.forEach((btn) => {
        btn.onclick = () => {
            selectedType = btn.getAttribute('data-type') || 'all';
            typeBtns.forEach((b) => {
                const active = b === btn;
                b.setAttribute('aria-pressed', active ? 'true' : 'false');
                b.style.borderColor = active ? '#2563eb' : '#d1d5db';
                b.style.background = active ? '#eff6ff' : '#fff';
                b.style.color = active ? '#1d4ed8' : '#374151';
            });
            void runSearch();
        };
    });

    storageBtn.onclick = async () => {
        const nextHidden = !storagePanel.hidden;
        storagePanel.hidden = nextHidden;
        storageBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
        if (!nextHidden) await loadStorageSummary();
    };

    activityBtn.onclick = async () => {
        const nextHidden = !activityPanel.hidden;
        activityPanel.hidden = nextHidden;
        activityBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
        if (!nextHidden) await loadActivityLog();
    };

    zipFolderBtn.onclick = async () => {
        if (!tabFiles.currentPath) return;
        zipFolderBtn.disabled = true;
        showStatus('Creating ZIP archive...');
        try {
            const written = await archiveFolderAsZip(tabFiles, tabFiles.currentPath);
            showStatus(`Created archive ${written?.name || 'archive.zip'}`);
        } catch (err) {
            showStatus(`Archive failed: ${err?.message || err}`);
        } finally {
            zipFolderBtn.disabled = false;
        }
    };

    window.addEventListener('acde-features-refresh', () => {
        if (!storagePanel.hidden) void loadStorageSummary();
        if (!activityPanel.hidden) void loadActivityLog();
        if (!searchPanel.hidden) void runSearch();
    });
}
