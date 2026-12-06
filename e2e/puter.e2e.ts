import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'acdev/test';

async function signupAlice(app: NonNullable<Parameters<Parameters<typeof test>[2]>[0]['app']>) {
    await expect(app.getByRole('button', { name: 'Create Free Account' })).toBeVisible({ timeout: 25_000 });
    await app.getByRole('button', { name: 'Create Free Account' }).click();

    await expect(app.getByLabel('Confirm Password')).toBeVisible({ timeout: 10_000 });
    await app.getByLabel('Username').fill('alice');
    await app.getByLabel('Email').fill('alice@example.com');
    await app.getByLabel('Password', { exact: true }).fill('Password123!');
    await app.getByLabel('Confirm Password').fill('Password123!');
    await app.getByRole('button', { name: 'Create Free Account' }).click();

    await expect(app.getByRole('link', { name: 'Files' })).toBeVisible({ timeout: 25_000 });
    await expect(app.getByRole('button', { name: 'alice' })).toBeVisible({ timeout: 10_000 });
}

test('full Puter lifecycle: signup, file CRUD, built-in editor, 2-window sync, 4 features, and AI actions', { timeout: 120_000 }, async ({ app, acde }) => {
    const win = app!;
    const tempDir = mkdtempSync(path.join(tmpdir(), 'puter-e2e-'));

    try {
        // 1. Core Feature #1: Create an account on first start
        await signupAlice(win);

        // Navigate to Files tab
        await win.getByRole('link', { name: 'Files' }).click();
        await expect(win.getByRole('button', { name: 'New folder' })).toBeVisible({ timeout: 10_000 });

        // 2. Core Feature #2: Create folder, upload file, rename file, delete file
        await win.getByRole('button', { name: 'New folder' }).click();
        const folderEditor = win.locator('.item[data-name="New Folder"] .item-name-editor').first();
        await expect(folderEditor).toBeVisible({ timeout: 5_000 });
        await folderEditor.fill('Projects');
        await folderEditor.press('Enter');

        const projectsItem = win.locator('.files-tab .files .item[data-name="Projects"]');
        await expect(projectsItem).toBeVisible({ timeout: 10_000 });
        await projectsItem.dblclick();
        await expect(win.getByText('No files in this directory.')).toBeVisible({ timeout: 10_000 });

        // Upload a temporary text file
        const uploadPath = path.join(tempDir, 'hello.txt');
        writeFileSync(uploadPath, 'initial puter note\n', 'utf8');
        await acde.chooseFiles([uploadPath]);
        await win.getByRole('button', { name: 'Upload' }).click();

        const helloItem = win.locator('.files-tab .files .item[data-name="hello.txt"]');
        await expect(helloItem).toBeVisible({ timeout: 15_000 });

        // Rename hello.txt -> draft.txt
        await win.getByRole('button', { name: 'Actions for hello.txt' }).click();
        await win.getByText('Rename', { exact: true }).click();
        const renameEditor = win.locator('.item[data-name="hello.txt"] .item-name-editor').first();
        await expect(renameEditor).toBeVisible({ timeout: 5_000 });
        await renameEditor.fill('draft.txt');
        await renameEditor.press('Enter');

        const draftItem = win.locator('.files-tab .files .item[data-name="draft.txt"]');
        await expect(draftItem).toBeVisible({ timeout: 10_000 });

        // 3. Core Feature #3: Open text file in built-in editor, edit and save
        await draftItem.dblclick();
        const editorBox = win.getByRole('textbox', { name: 'Text file editor' });
        await expect(editorBox).toBeVisible({ timeout: 10_000 });
        await expect(editorBox).toHaveValue('initial puter note\n');

        await editorBox.fill('updated from built-in editor');
        await win.getByRole('button', { name: 'Save file' }).click();
        await expect(win.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible({ timeout: 10_000 });
        await win.getByRole('button', { name: 'Close editor' }).click();
        await expect(editorBox).not.toBeVisible({ timeout: 5_000 });

        // Re-open to verify persisted content
        await draftItem.dblclick();
        await expect(editorBox).toBeVisible({ timeout: 10_000 });
        await expect(editorBox).toHaveValue('updated from built-in editor');
        await win.getByRole('button', { name: 'Close editor' }).click();

        // 4. Core Feature #4: File changes sync live between two windows
        await win.getByRole('button', { name: 'New Window' }).click();
        const secondWindow = win.locator('.window[data-path="/alice/Projects"]');
        await expect(secondWindow).toBeVisible({ timeout: 10_000 });
        await expect(secondWindow.locator('.item[data-name="draft.txt"]')).toBeVisible({ timeout: 10_000 });

        // Mutate from another source (AI action create/write) and verify live sync in second window & main Files view
        const writeSyncRes = await acde.action('puter', 'write_file', {
            path: '~/Projects/live-sync.txt',
            content: 'synced across windows',
        });
        expect(writeSyncRes).toMatchObject({
            ok: true,
            output: { path: '/alice/Projects/live-sync.txt' },
        });
        await expect(win.locator('.files-tab .files .item[data-name="live-sync.txt"]')).toBeVisible({ timeout: 10_000 });
        await expect(secondWindow.locator('.item[data-name="live-sync.txt"]')).toBeVisible({ timeout: 10_000 });

        // Close floating second window before testing remaining features
        await win.evaluate("(() => { const w = document.querySelector('.window[data-path=\"/alice/Projects\"]'); if (w && window.$) window.$(w).close(); return true; })()");

        // 5. New Feature #3: One-Click Duplicate File & Folder ZIP Archive
        await win.getByRole('button', { name: 'Actions for draft.txt' }).click();
        await win.getByText('Duplicate', { exact: true }).click();
        const copyItem = win.locator('.files-tab .files .item[data-name="draft (copy).txt"]');
        await expect(copyItem).toBeVisible({ timeout: 10_000 });

        await win.getByRole('button', { name: 'Create ZIP archive of current folder' }).click();
        const zipItem = win.locator('.files-tab .files .item[data-name="Projects.zip"]');
        await expect(zipItem).toBeVisible({ timeout: 15_000 });

        // 6. New Feature #1: Quick File Search & Type Filter across folders
        await win.getByRole('searchbox', { name: 'Search files across folders' }).fill('live-sync');
        await win.getByRole('button', { name: 'Text', exact: true }).click();
        const searchRegion = win.getByRole('region', { name: 'Search results' });
        await expect(searchRegion).toBeVisible({ timeout: 10_000 });
        await expect(searchRegion).toContainText('/alice/Projects/live-sync.txt');
        await win.getByRole('button', { name: 'Clear file search' }).click();

        // 7. New Feature #2: Storage & File Type Breakdown Summary widget
        await win.getByRole('button', { name: 'Storage Summary' }).click();
        const storageRegion = win.getByRole('region', { name: 'Storage summary' });
        await expect(storageRegion).toBeVisible({ timeout: 10_000 });
        await expect(storageRegion).toContainText('Storage & File Type Breakdown');
        await expect(storageRegion).toContainText('Documents & Text');
        await win.getByRole('button', { name: 'Storage Summary' }).click();

        // 8. New Feature #4: Persistent Activity Log & Quick Jump
        await win.getByRole('button', { name: 'Activity Log' }).click();
        const activityRegion = win.getByRole('region', { name: 'Activity log' });
        await expect(activityRegion).toBeVisible({ timeout: 10_000 });
        await expect(activityRegion).toContainText('Recent Activity Log');
        await expect(activityRegion).toContainText('live-sync.txt');
        await win.getByRole('button', { name: 'Activity Log' }).click();

        // 9. Finish Core Feature #2: Delete file via UI menu
        await win.getByRole('button', { name: 'Actions for live-sync.txt' }).click();
        await win.getByText('Delete', { exact: true }).click();
        await expect(win.locator('.files-tab .files .item[data-name="live-sync.txt"]')).not.toBeVisible({ timeout: 10_000 });

        // 10. Verify remaining Manager AI actions (list_files, create_folder, read_file, rename_item, delete_item)
        const listRes = await acde.action('puter', 'list_files', { path: '~/Projects' });
        expect(listRes).toMatchObject({ ok: true });

        const mkdirRes = await acde.action('puter', 'create_folder', { path: '~/Projects/SubDir' });
        expect(mkdirRes).toMatchObject({ ok: true, output: { name: 'SubDir' } });

        const readRes = await acde.action('puter', 'read_file', { path: '~/Projects/draft.txt' });
        expect(readRes).toMatchObject({
            ok: true,
            output: { content: 'updated from built-in editor' },
        });

        const renameRes = await acde.action('puter', 'rename_item', {
            path: '~/Projects/draft (copy).txt',
            newName: 'final-copy.txt',
        });
        expect(renameRes).toMatchObject({ ok: true, output: { name: 'final-copy.txt' } });

        const deleteRes = await acde.action('puter', 'delete_item', { path: '~/Projects/final-copy.txt' });
        expect(deleteRes).toMatchObject({ ok: true, output: { deleted: true } });

        // Invalid call returns structured error
        const badRes = await acde.action('puter', 'read_file', { path: '~/Projects/does-not-exist-12345.txt' });
        expect(badRes).toMatchObject({ error: { code: 'fs_error' } });

        // 11. Verify remote *.puter.com apps (PDF) show clean non-maximized offline notice & close cleanly
        await win.getByRole('link', { name: 'Apps' }).click();
        const pdfTile = win.locator('.myapps-tile[data-app-name="pdf"]').first();
        await expect(pdfTile).toBeVisible({ timeout: 10_000 });
        await pdfTile.click();

        const pdfDialog = win.getByRole('dialog', { name: 'PDF offline notice' });
        await expect(pdfDialog).toBeVisible({ timeout: 10_000 });
        await expect(pdfDialog).not.toContainText('Failed to fetch');
        await expect(pdfDialog).toContainText('Offline in Standalone Mode');
        await expect(win.locator('.window[data-app="pdf"]')).toHaveAttribute('data-is_maximized', '0');
        await pdfDialog.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(pdfDialog).not.toBeVisible({ timeout: 5_000 });

        // 12. Verify Home tab & Open Desktop work cleanly without 404s or white screens
        await win.getByRole('link', { name: 'Home' }).click();
        await expect(win.getByRole('heading', { name: 'Open Desktop' })).toBeVisible({ timeout: 10_000 });
        await win.locator('.bento-desktop').click();
        const desktopExplorer = win.locator('.window[data-app="explorer"]').first();
        await expect(desktopExplorer).toBeVisible({ timeout: 10_000 });
        await win.evaluate("(() => { const w = document.querySelector('.window[data-app=\"explorer\"]'); if (w && window.$) window.$(w).close(); return true; })()");
        await expect(desktopExplorer).not.toBeVisible({ timeout: 5_000 });

        // Verify zero page console errors
        const consoleRes = await acde.console({ level: 'errors' });
        const fatalErrors = (consoleRes.entries || []).filter(
            (e) => e.level === 'error' || e.level === 'pageerror',
        );
        expect(fatalErrors).toEqual([]);
    } finally {
        rmSync(tempDir, { recursive: true, force: true });
    }
});
