/*
 * Native in-window built-in Text Editor for Dopame OS / Puter.
 * Runs directly inside UIWindow so it has same-origin network access,
 * full accessibility roles for Manager AI & e2e tests, and live sync
 * across multiple Puter windows.
 */

import UIPrompt from './UIPrompt.js';

const escapeHtml = (str) =>
    String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

export function getBuiltinEditorHtml(instanceId) {
    const uid = escapeHtml(instanceId || 'editor');
    return `
    <div class="acde-builtin-editor" data-editor-id="${uid}" style="display:flex;flex-direction:column;height:100%;width:100%;background:#ffffff;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',sans-serif;overflow:hidden;">
        <div role="toolbar" aria-label="Text editor toolbar" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 14px;border-bottom:1px solid #e5e7eb;background:#f8fafc;flex-shrink:0;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                <span class="ed-file-name" style="font-size:14px;font-weight:600;color:#111827;white-space:nowrap;">Untitled.txt</span>
                <span class="ed-file-path" style="font-size:12px;color:#6b7280;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Unsaved buffer</span>
                <span class="ed-status" role="status" aria-live="polite" style="font-size:12px;font-weight:500;padding:2px 8px;border-radius:999px;background:#eef2ff;color:#3730a3;">Ready</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <button type="button" class="ed-btn-new" aria-label="New file" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">New</button>
                <button type="button" class="ed-btn-open" aria-label="Open file by path" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">Open</button>
                <button type="button" class="ed-btn-reload" aria-label="Reload file" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">Reload</button>
                <button type="button" class="ed-btn-save" aria-label="Save file" style="padding:5px 14px;border-radius:6px;border:1px solid #2563eb;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;">Save</button>
                <button type="button" class="ed-btn-close" aria-label="Close editor" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">Close</button>
            </div>
        </div>
        <div class="ed-external-banner" role="alert" style="display:none;align-items:center;justify-content:space-between;padding:7px 14px;background:#fffbeb;border-bottom:1px solid #fcd34d;color:#92400e;font-size:12.5px;flex-shrink:0;">
            <span>This file was modified in another window.</span>
            <button type="button" class="ed-btn-banner-reload" aria-label="Load latest version" style="padding:3px 10px;border-radius:5px;border:1px solid #d97706;background:#ffffff;color:#92400e;font-size:12px;font-weight:600;cursor:pointer;">Reload latest</button>
        </div>
        <div style="flex:1;display:flex;min-height:0;overflow:hidden;">
            <textarea class="ed-textarea" aria-label="Text file editor" spellcheck="false" placeholder="Start typing..." style="flex:1;width:100%;height:100%;border:0;outline:none;resize:none;padding:16px 18px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13.5px;line-height:1.6;color:#111827;background:#ffffff;box-sizing:border-box;"></textarea>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 14px;border-top:1px solid #e5e7eb;background:#f8fafc;color:#6b7280;font-size:12px;flex-shrink:0;">
            <span class="ed-stats">Lines: 1 | Words: 0 | Chars: 0</span>
            <span>Ctrl+S to save</span>
        </div>
    </div>`;
}

export function mountBuiltinEditor(elWin, opts = {}) {
    const root = elWin?.querySelector?.('.acde-builtin-editor') || elWin?.[0]?.querySelector?.('.acde-builtin-editor');
    if (!root) return;

    const nameEl = root.querySelector('.ed-file-name');
    const pathEl = root.querySelector('.ed-file-path');
    const statusEl = root.querySelector('.ed-status');
    const statsEl = root.querySelector('.ed-stats');
    const bannerEl = root.querySelector('.ed-external-banner');
    const textarea = root.querySelector('.ed-textarea');
    const btnNew = root.querySelector('.ed-btn-new');
    const btnOpen = root.querySelector('.ed-btn-open');
    const btnReload = root.querySelector('.ed-btn-reload');
    const btnSave = root.querySelector('.ed-btn-save');
    const btnClose = root.querySelector('.ed-btn-close');
    const btnBannerReload = root.querySelector('.ed-btn-banner-reload');

    let currentPath = opts.filePath || null;
    let currentUid = opts.fileUid || null;
    let currentName = currentPath ? currentPath.split('/').pop() : 'Untitled.txt';
    let savedContent = '';
    let dirty = false;
    let saving = false;

    const setStatus = (text, kind = 'info') => {
        statusEl.textContent = text;
        if (kind === 'saved') {
            statusEl.style.background = '#dcfce7';
            statusEl.style.color = '#166534';
        } else if (kind === 'dirty') {
            statusEl.style.background = '#fef3c7';
            statusEl.style.color = '#92400e';
        } else if (kind === 'error') {
            statusEl.style.background = '#fee2e2';
            statusEl.style.color = '#991b1b';
        } else {
            statusEl.style.background = '#eef2ff';
            statusEl.style.color = '#3730a3';
        }
    };

    const updateStats = () => {
        const val = textarea.value;
        const lines = val.length === 0 ? 1 : val.split('\n').length;
        const words = val.trim() ? val.trim().split(/\s+/).length : 0;
        statsEl.textContent = `Lines: ${lines} | Words: ${words} | Chars: ${val.length}`;
    };

    const updateHeader = () => {
        nameEl.textContent = currentName + (dirty ? ' *' : '');
        pathEl.textContent = currentPath || 'Unsaved buffer';
        btnReload.disabled = !currentPath;
        try {
            $(elWin).setWindowTitle?.((dirty ? '* ' : '') + currentName + ' - Text Editor');
        } catch { /* ignore */ }
    };

    const readPath = async (targetPath) => {
        if (!targetPath) return;
        setStatus('Loading...', 'info');
        try {
            const blob = await window.puter.fs.read(targetPath);
            const text = typeof blob === 'string' ? blob : await blob.text();
            currentPath = targetPath;
            currentName = targetPath.split('/').pop() || 'Untitled.txt';
            savedContent = text;
            textarea.value = text;
            dirty = false;
            bannerEl.style.display = 'none';
            updateHeader();
            updateStats();
            setStatus('Loaded', 'saved');
            window.dispatchEvent(new CustomEvent('acde-activity-record', {
                detail: { action: 'open', path: targetPath, name: currentName },
            }));
        } catch (err) {
            setStatus('Load failed: ' + (err?.message || err), 'error');
        }
    };

    const saveCurrent = async () => {
        if (saving) return;
        saving = true;
        btnSave.disabled = true;
        setStatus('Saving...', 'info');
        try {
            let targetPath = currentPath;
            if (!targetPath) {
                const entered = await UIPrompt({
                    message: 'Save file path (relative to home or absolute):',
                    placeholder: '~/Documents/untitled.txt',
                    defaultValue: currentName.startsWith('/') || currentName.startsWith('~') ? currentName : `~/Documents/${currentName}`,
                });
                if (!entered || typeof entered !== 'string' || !entered.trim()) {
                    setStatus('Save cancelled', 'info');
                    return;
                }
                targetPath = entered.trim();
                if (targetPath.startsWith('~/') && window.user?.username) {
                    targetPath = `/${window.user.username}/${targetPath.slice(2)}`;
                }
            }
            const content = textarea.value;
            const written = await window.puter.fs.write(targetPath, content, { overwrite: true });
            currentPath = written?.path || targetPath;
            currentUid = written?.uid || currentUid;
            currentName = written?.name || currentPath.split('/').pop() || currentName;
            savedContent = content;
            dirty = false;
            bannerEl.style.display = 'none';
            updateHeader();
            setStatus('Saved', 'saved');
            if (written && window.UIDashboardFileItem) {
                window.UIDashboardFileItem(written);
            }
            window.dispatchEvent(new CustomEvent('acde-activity-record', {
                detail: { action: 'edit', path: currentPath, name: currentName, size: content.length },
            }));
        } catch (err) {
            setStatus('Save failed: ' + (err?.message || err), 'error');
        } finally {
            saving = false;
            btnSave.disabled = false;
        }
    };

    textarea.addEventListener('input', () => {
        dirty = textarea.value !== savedContent;
        updateHeader();
        updateStats();
        setStatus(dirty ? 'Unsaved changes' : 'Saved', dirty ? 'dirty' : 'saved');
    });

    textarea.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            saveCurrent();
        } else if (e.key === 'Tab') {
            e.preventDefault();
            const start = textarea.selectionStart;
            const end = textarea.selectionEnd;
            textarea.value = textarea.value.slice(0, start) + '    ' + textarea.value.slice(end);
            textarea.selectionStart = textarea.selectionEnd = start + 4;
            textarea.dispatchEvent(new Event('input'));
        }
    });

    btnNew.addEventListener('click', () => {
        currentPath = null;
        currentUid = null;
        currentName = 'Untitled.txt';
        savedContent = '';
        textarea.value = '';
        dirty = false;
        bannerEl.style.display = 'none';
        updateHeader();
        updateStats();
        setStatus('Ready', 'info');
        textarea.focus();
    });

    btnOpen.addEventListener('click', async () => {
        const entered = await UIPrompt({
            message: 'Open file path:',
            placeholder: '~/MyWork/notes.txt',
            defaultValue: currentPath || '~/MyWork/notes.txt',
        });
        if (entered && typeof entered === 'string' && entered.trim()) {
            let p = entered.trim();
            if (p.startsWith('~/') && window.user?.username) {
                p = `/${window.user.username}/${p.slice(2)}`;
            }
            await readPath(p);
        }
    });

    btnSave.addEventListener('click', saveCurrent);
    btnClose?.addEventListener('click', () => {
        try {
            $(elWin).close();
        } catch {
            elWin?.remove?.();
        }
    });
    btnReload.addEventListener('click', () => readPath(currentPath));
    btnBannerReload.addEventListener('click', () => readPath(currentPath));

    const handleSocketUpdate = (item) => {
        if (!item || !currentPath) return;
        const sameUid = currentUid && item.uid && item.uid === currentUid;
        const samePath = item.path && item.path.toLowerCase() === currentPath.toLowerCase();
        if (!sameUid && !samePath) return;
        if (item.original_client_socket_id && item.original_client_socket_id === window.socket?.id) return;
        if (item.path) currentPath = item.path;
        if (item.name) currentName = item.name;
        if (!dirty) {
            readPath(currentPath);
        } else {
            bannerEl.style.display = 'flex';
        }
    };

    const onExternalFsEvent = (e) => {
        const detail = e?.detail;
        if (!detail || !currentPath) return;
        if (detail.path && detail.path.toLowerCase() === currentPath.toLowerCase() && !saving) {
            readPath(currentPath);
        }
    };

    if (window.socket) {
        window.socket.on('item.updated', handleSocketUpdate);
        window.socket.on('item.renamed', handleSocketUpdate);
    }
    window.addEventListener('acde-fs-external-write', onExternalFsEvent);

    $(elWin).on('remove', () => {
        if (window.socket) {
            window.socket.off?.('item.updated', handleSocketUpdate);
            window.socket.off?.('item.renamed', handleSocketUpdate);
        }
        window.removeEventListener('acde-fs-external-write', onExternalFsEvent);
    });

    updateHeader();
    updateStats();
    if (currentPath) {
        readPath(currentPath);
    } else {
        setStatus('Ready', 'info');
    }
}
