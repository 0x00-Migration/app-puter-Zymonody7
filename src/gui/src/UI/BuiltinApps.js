/*
 * Native in-window fallback and media apps for Dopame OS / Puter.
 * Prevents remote *.puter.com or unbundled builtin URLs from loading in
 * acde-frame (which fails offline) and provides clean local Viewer, Player,
 * and Offline Cloud App panels with prominent Close actions.
 */

import UIPrompt from './UIPrompt.js';

const escapeHtml = (str) =>
    String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'ogv']);

const normalizeUserPath = (rawPath) => {
    const p = String(rawPath ?? '').trim();
    if (!p) return '';
    if (p.startsWith('~/') && window.user?.username) {
        return `/${window.user.username}/${p.slice(2)}`;
    }
    return p;
};

const closeParentWindow = (elWin) => {
    try {
        $(elWin).close();
    } catch {
        elWin?.remove?.();
    }
};

const navigateToFilesFolder = (filePath) => {
    const parentDir = filePath && filePath.includes('/')
        ? filePath.slice(0, filePath.lastIndexOf('/')) || window.home_path
        : window.home_path;
    const filesNav = document.querySelector('.dashboard-sidebar-item[data-section="files"]');
    if (filesNav) {
        filesNav.click();
        if (parentDir && window.dashboard_object?.renderDirectory) {
            void window.dashboard_object.renderDirectory(parentDir);
        }
        return;
    }
    if (typeof window.acdeOpenExplorerWindow === 'function') {
        void window.acdeOpenExplorerWindow();
    }
};

const downloadPuterFile = async (filePath, loadedBlob = null, fileName = 'download') => {
    if (typeof window.trigger_download === 'function' && filePath) {
        window.trigger_download([filePath]);
        return;
    }
    const blob = loadedBlob || (filePath ? await window.puter.fs.read(filePath) : null);
    if (!blob) return;
    const objUrl = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob]));
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = fileName || filePath?.split('/').pop() || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
};

// ============================================================================
// Native Image Viewer
// ============================================================================

export function getBuiltinViewerHtml(instanceId) {
    const uid = escapeHtml(instanceId || 'viewer');
    return `
    <div class="acde-builtin-viewer" data-viewer-id="${uid}" style="display:flex;flex-direction:column;height:100%;width:100%;background:#ffffff;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',sans-serif;overflow:hidden;">
        <div role="toolbar" aria-label="Image viewer toolbar" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 14px;border-bottom:1px solid #e5e7eb;background:#f8fafc;flex-shrink:0;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                <span class="vw-file-name" style="font-size:14px;font-weight:600;color:#111827;white-space:nowrap;">Image Viewer</span>
                <span class="vw-file-path" style="font-size:12px;color:#6b7280;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">No image loaded</span>
                <span class="vw-status" role="status" aria-live="polite" style="font-size:12px;font-weight:500;padding:2px 8px;border-radius:999px;background:#eef2ff;color:#3730a3;">Ready</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <button type="button" class="vw-btn-open" aria-label="Open image" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">Open</button>
                <button type="button" class="vw-btn-zoom" aria-label="Toggle actual size" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;" disabled>Fit</button>
                <button type="button" class="vw-btn-download" aria-label="Download image" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;" disabled>Download</button>
                <button type="button" class="vw-btn-close" aria-label="Close viewer" style="padding:5px 12px;border-radius:6px;border:1px solid #2563eb;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;">Close</button>
            </div>
        </div>
        <div class="vw-stage" style="flex:1;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center;padding:20px;background:#f1f5f9;">
            <div class="vw-empty" style="max-width:400px;text-align:center;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;box-shadow:0 4px 14px rgba(15,23,42,0.06);">
                <div style="font-size:16px;font-weight:600;color:#0f172a;margin-bottom:6px;">Local Image Viewer</div>
                <p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#475569;">Open an image from your Puter files to preview it locally without external cloud services.</p>
                <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="vw-btn-open-inline" style="padding:6px 14px;border-radius:6px;border:1px solid #2563eb;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;">Open Image Path</button>
                    <button type="button" class="vw-btn-files" style="padding:6px 14px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">Go to Files</button>
                </div>
            </div>
            <img class="vw-img" alt="Previewed image" style="display:none;max-width:100%;max-height:100%;object-fit:contain;border-radius:6px;box-shadow:0 6px 20px rgba(15,23,42,0.12);background:#ffffff;" />
        </div>
    </div>`;
}

export function mountBuiltinViewer(elWin, opts = {}) {
    const root = elWin?.querySelector?.('.acde-builtin-viewer') || elWin?.[0]?.querySelector?.('.acde-builtin-viewer');
    if (!root) return;

    const nameEl = root.querySelector('.vw-file-name');
    const pathEl = root.querySelector('.vw-file-path');
    const statusEl = root.querySelector('.vw-status');
    const emptyEl = root.querySelector('.vw-empty');
    const imgEl = root.querySelector('.vw-img');
    const btnOpen = root.querySelector('.vw-btn-open');
    const btnOpenInline = root.querySelector('.vw-btn-open-inline');
    const btnFiles = root.querySelector('.vw-btn-files');
    const btnZoom = root.querySelector('.vw-btn-zoom');
    const btnDownload = root.querySelector('.vw-btn-download');
    const btnClose = root.querySelector('.vw-btn-close');

    let currentPath = opts.filePath || null;
    let currentBlob = null;
    let objectUrl = null;
    let fitMode = true;

    const revokeUrl = () => {
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrl = null;
        }
    };

    const setStatus = (text, kind = 'info') => {
        statusEl.textContent = text;
        if (kind === 'ok') {
            statusEl.style.background = '#dcfce7';
            statusEl.style.color = '#166534';
        } else if (kind === 'error') {
            statusEl.style.background = '#fee2e2';
            statusEl.style.color = '#991b1b';
        } else {
            statusEl.style.background = '#eef2ff';
            statusEl.style.color = '#3730a3';
        }
    };

    const loadPath = async (targetPath) => {
        const normalized = normalizeUserPath(targetPath);
        if (!normalized) return;
        setStatus('Loading...', 'info');
        try {
            const raw = await window.puter.fs.read(normalized);
            const blob = raw instanceof Blob ? raw : new Blob([raw]);
            revokeUrl();
            objectUrl = URL.createObjectURL(blob);
            currentPath = normalized;
            currentBlob = blob;
            const fileName = normalized.split('/').pop() || 'Image';
            nameEl.textContent = fileName;
            pathEl.textContent = normalized;
            imgEl.alt = fileName;
            imgEl.onload = () => {
                setStatus(`${imgEl.naturalWidth} × ${imgEl.naturalHeight}`, 'ok');
            };
            imgEl.onerror = () => {
                setStatus('Unsupported image format', 'error');
            };
            imgEl.src = objectUrl;
            imgEl.style.display = 'block';
            emptyEl.style.display = 'none';
            btnZoom.disabled = false;
            btnDownload.disabled = false;
            try {
                $(elWin).setWindowTitle?.(`${fileName} - Viewer`);
            } catch { /* ignore */ }
        } catch (err) {
            setStatus('Failed to open image', 'error');
            pathEl.textContent = err?.message || String(err);
        }
    };

    const promptOpen = async () => {
        const entered = await UIPrompt({
            message: 'Open image path (relative to home or absolute):',
            placeholder: '~/Pictures/photo.png',
            defaultValue: currentPath || '~/Pictures/',
        });
        if (entered && typeof entered === 'string' && entered.trim()) {
            await loadPath(entered);
        }
    };

    btnOpen?.addEventListener('click', promptOpen);
    btnOpenInline?.addEventListener('click', promptOpen);
    btnFiles?.addEventListener('click', () => {
        navigateToFilesFolder(currentPath);
        closeParentWindow(elWin);
    });
    btnZoom?.addEventListener('click', () => {
        fitMode = !fitMode;
        if (fitMode) {
            imgEl.style.maxWidth = '100%';
            imgEl.style.maxHeight = '100%';
            btnZoom.textContent = 'Fit';
        } else {
            imgEl.style.maxWidth = 'none';
            imgEl.style.maxHeight = 'none';
            btnZoom.textContent = '100%';
        }
    });
    btnDownload?.addEventListener('click', () => {
        void downloadPuterFile(currentPath, currentBlob, nameEl.textContent);
    });
    btnClose?.addEventListener('click', () => closeParentWindow(elWin));

    $(elWin).on('remove', revokeUrl);

    if (currentPath) {
        void loadPath(currentPath);
    }
}

// ============================================================================
// Native Media Player (Audio / Video)
// ============================================================================

export function getBuiltinPlayerHtml(instanceId) {
    const uid = escapeHtml(instanceId || 'player');
    return `
    <div class="acde-builtin-player" data-player-id="${uid}" style="display:flex;flex-direction:column;height:100%;width:100%;background:#ffffff;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',sans-serif;overflow:hidden;">
        <div role="toolbar" aria-label="Media player toolbar" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 14px;border-bottom:1px solid #e5e7eb;background:#f8fafc;flex-shrink:0;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                <span class="pl-file-name" style="font-size:14px;font-weight:600;color:#111827;white-space:nowrap;">Media Player</span>
                <span class="pl-file-path" style="font-size:12px;color:#6b7280;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">No media loaded</span>
                <span class="pl-status" role="status" aria-live="polite" style="font-size:12px;font-weight:500;padding:2px 8px;border-radius:999px;background:#eef2ff;color:#3730a3;">Ready</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <button type="button" class="pl-btn-open" aria-label="Open media file" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">Open</button>
                <button type="button" class="pl-btn-download" aria-label="Download media" style="padding:5px 10px;border-radius:6px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;" disabled>Download</button>
                <button type="button" class="pl-btn-close" aria-label="Close player" style="padding:5px 12px;border-radius:6px;border:1px solid #2563eb;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;">Close</button>
            </div>
        </div>
        <div class="pl-stage" style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:20px;background:#0f172a;color:#f8fafc;">
            <div class="pl-empty" style="max-width:400px;text-align:center;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:24px;">
                <div style="font-size:16px;font-weight:600;color:#ffffff;margin-bottom:6px;">Local Media Player</div>
                <p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#cbd5e1;">Play local audio and video files directly from your Puter workspace.</p>
                <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="pl-btn-open-inline" style="padding:6px 14px;border-radius:6px;border:1px solid #3b82f6;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;">Open Media Path</button>
                    <button type="button" class="pl-btn-files" style="padding:6px 14px;border-radius:6px;border:1px solid #475569;background:#334155;color:#f8fafc;font-size:13px;font-weight:500;cursor:pointer;">Go to Files</button>
                </div>
            </div>
            <audio class="pl-audio" controls style="display:none;width:100%;max-width:460px;"></audio>
            <video class="pl-video" controls style="display:none;max-width:100%;max-height:100%;border-radius:8px;background:#000000;"></video>
        </div>
    </div>`;
}

export function mountBuiltinPlayer(elWin, opts = {}) {
    const root = elWin?.querySelector?.('.acde-builtin-player') || elWin?.[0]?.querySelector?.('.acde-builtin-player');
    if (!root) return;

    const nameEl = root.querySelector('.pl-file-name');
    const pathEl = root.querySelector('.pl-file-path');
    const statusEl = root.querySelector('.pl-status');
    const emptyEl = root.querySelector('.pl-empty');
    const audioEl = root.querySelector('.pl-audio');
    const videoEl = root.querySelector('.pl-video');
    const btnOpen = root.querySelector('.pl-btn-open');
    const btnOpenInline = root.querySelector('.pl-btn-open-inline');
    const btnFiles = root.querySelector('.pl-btn-files');
    const btnDownload = root.querySelector('.pl-btn-download');
    const btnClose = root.querySelector('.pl-btn-close');

    let currentPath = opts.filePath || null;
    let currentBlob = null;
    let objectUrl = null;

    const cleanupMedia = () => {
        try {
            audioEl?.pause?.();
            videoEl?.pause?.();
        } catch { /* ignore */ }
        if (audioEl) audioEl.removeAttribute('src');
        if (videoEl) videoEl.removeAttribute('src');
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrl = null;
        }
    };

    const setStatus = (text, kind = 'info') => {
        statusEl.textContent = text;
        if (kind === 'ok') {
            statusEl.style.background = '#dcfce7';
            statusEl.style.color = '#166534';
        } else if (kind === 'error') {
            statusEl.style.background = '#fee2e2';
            statusEl.style.color = '#991b1b';
        } else {
            statusEl.style.background = '#eef2ff';
            statusEl.style.color = '#3730a3';
        }
    };

    const loadPath = async (targetPath) => {
        const normalized = normalizeUserPath(targetPath);
        if (!normalized) return;
        setStatus('Loading...', 'info');
        try {
            const raw = await window.puter.fs.read(normalized);
            const blob = raw instanceof Blob ? raw : new Blob([raw]);
            cleanupMedia();
            objectUrl = URL.createObjectURL(blob);
            currentPath = normalized;
            currentBlob = blob;
            const fileName = normalized.split('/').pop() || 'Media';
            const ext = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '';
            const isVideo = VIDEO_EXTS.has(ext) || String(blob.type || '').startsWith('video/');

            nameEl.textContent = fileName;
            pathEl.textContent = normalized;
            emptyEl.style.display = 'none';
            if (isVideo) {
                audioEl.style.display = 'none';
                videoEl.style.display = 'block';
                videoEl.src = objectUrl;
            } else {
                videoEl.style.display = 'none';
                audioEl.style.display = 'block';
                audioEl.src = objectUrl;
            }
            btnDownload.disabled = false;
            setStatus(isVideo ? 'Video ready' : 'Audio ready', 'ok');
            try {
                $(elWin).setWindowTitle?.(`${fileName} - Player`);
            } catch { /* ignore */ }
        } catch (err) {
            setStatus('Failed to open media', 'error');
            pathEl.textContent = err?.message || String(err);
        }
    };

    const promptOpen = async () => {
        const entered = await UIPrompt({
            message: 'Open audio or video path (relative to home or absolute):',
            placeholder: '~/Videos/clip.mp4',
            defaultValue: currentPath || '~/Videos/',
        });
        if (entered && typeof entered === 'string' && entered.trim()) {
            await loadPath(entered);
        }
    };

    btnOpen?.addEventListener('click', promptOpen);
    btnOpenInline?.addEventListener('click', promptOpen);
    btnFiles?.addEventListener('click', () => {
        navigateToFilesFolder(currentPath);
        closeParentWindow(elWin);
    });
    btnDownload?.addEventListener('click', () => {
        void downloadPuterFile(currentPath, currentBlob, nameEl.textContent);
    });
    btnClose?.addEventListener('click', () => closeParentWindow(elWin));

    $(elWin).on('remove', cleanupMedia);

    if (currentPath) {
        void loadPath(currentPath);
    }
}

// ============================================================================
// Offline Remote Cloud App Notice (PDF, Camera, Recorder, Unbundled Builtins)
// ============================================================================

export function getOfflineAppNoticeHtml(instanceId, opts = {}) {
    const uid = escapeHtml(instanceId || 'offline-app');
    const title = escapeHtml(opts.appTitle || opts.appName || 'Remote App');
    const hostLabel = escapeHtml(opts.remoteHost || 'remote Puter Cloud host');
    const filePath = opts.filePath ? escapeHtml(opts.filePath) : '';
    const iconHtml = opts.icon
        ? `<img src="${escapeHtml(opts.icon)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:contain;flex-shrink:0;background:#f8fafc;border:1px solid #e2e8f0;padding:4px;">`
        : `<div style="width:44px;height:44px;border-radius:10px;background:#eff6ff;color:#2563eb;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px;flex-shrink:0;">☁</div>`;

    return `
    <div class="acde-offline-app-panel" role="dialog" aria-label="${title} offline notice" data-offline-id="${uid}" style="display:flex;flex-direction:column;justify-content:space-between;height:100%;width:100%;padding:22px 24px;box-sizing:border-box;background:#ffffff;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',sans-serif;">
        <div>
            <div style="display:flex;align-items:center;gap:14px;margin-bottom:14px;">
                ${iconHtml}
                <div style="min-width:0;flex:1;">
                    <div style="font-size:17px;font-weight:700;color:#0f172a;line-height:1.25;">${title}</div>
                    <div style="margin-top:4px;display:inline-block;font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;background:#fef3c7;color:#92400e;">Offline in Standalone Mode</div>
                </div>
            </div>
            <p style="margin:0 0 12px;font-size:13.5px;line-height:1.55;color:#334155;">
                <strong>${title}</strong> (<code style="font-size:12px;background:#f1f5f9;padding:1px 5px;border-radius:4px;color:#0f172a;">${hostLabel}</code>) is a remote Puter Cloud web app that is not bundled for offline execution in this standalone Dopame OS package.
            </p>
            ${filePath ? `
            <div style="padding:10px 12px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;margin-bottom:12px;">
                <div style="font-size:11.5px;font-weight:600;color:#475569;margin-bottom:2px;">Selected file</div>
                <div style="font-size:12.5px;color:#0f172a;word-break:break-all;">${filePath}</div>
            </div>` : `
            <p style="margin:0;font-size:12.5px;line-height:1.5;color:#64748b;">
                You can manage, search, archive, and edit your files locally in <strong>Files</strong> and the built-in <strong>Text Editor</strong>.
            </p>`}
        </div>
        <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;padding-top:14px;border-top:1px solid #e5e7eb;flex-wrap:wrap;">
            ${filePath ? `<button type="button" class="off-btn-download" aria-label="Download file" style="padding:7px 14px;border-radius:7px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">Download File</button>` : ''}
            <button type="button" class="off-btn-files" aria-label="Open in Files" style="padding:7px 14px;border-radius:7px;border:1px solid #d1d5db;background:#ffffff;color:#111827;font-size:13px;font-weight:500;cursor:pointer;">${filePath ? 'Open in Files' : 'Go to Files'}</button>
            <button type="button" class="off-btn-close" aria-label="Close" style="padding:7px 18px;border-radius:7px;border:1px solid #2563eb;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;">Close</button>
        </div>
    </div>`;
}

export function mountOfflineAppNotice(elWin, opts = {}) {
    const root = elWin?.querySelector?.('.acde-offline-app-panel') || elWin?.[0]?.querySelector?.('.acde-offline-app-panel');
    if (!root) return;

    const btnDownload = root.querySelector('.off-btn-download');
    const btnFiles = root.querySelector('.off-btn-files');
    const btnClose = root.querySelector('.off-btn-close');

    btnDownload?.addEventListener('click', () => {
        if (opts.filePath) {
            void downloadPuterFile(opts.filePath);
        }
    });

    btnFiles?.addEventListener('click', () => {
        navigateToFilesFolder(opts.filePath);
        closeParentWindow(elWin);
    });

    btnClose?.addEventListener('click', () => closeParentWindow(elWin));

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            closeParentWindow(elWin);
        }
    };
    document.addEventListener('keydown', onKeyDown);
    $(elWin).on('remove', () => {
        document.removeEventListener('keydown', onKeyDown);
    });
    btnClose?.focus?.();
}
