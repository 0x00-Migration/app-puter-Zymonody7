# Puter for Dopame OS

Personal cloud desktop and file workspace migrated from [HeyPuter/puter](https://github.com/HeyPuter/puter) (upstream `v26.07` / version `26.07.0`, commit `722c831`, licensed under **AGPL-3.0-only** — see [`LICENSE`](./LICENSE)).

---

## Upstream Credit & License

- **Upstream Repository**: `https://github.com/HeyPuter/puter`
- **Upstream Version / Commit**: `26.07` (`26.07.0`), commit `722c831`
- **License**: `AGPL-3.0-only` (upstream [`LICENSE`](./LICENSE) preserved in repository root)

---

## What Changed for Dopame OS & Why

1. **Pure-Bun SQLite & Cryptography (`bun:sqlite` + `bcryptjs`)**
   - Added [`src/backend/clients/database/bunSqliteCompat.ts`](./src/backend/clients/database/bunSqliteCompat.ts) to provide a `better-sqlite3`-compatible API (`prepare().get/all/run`, `transaction`, `exec`, `pragma`) backed by Bun's built-in `bun:sqlite`. Comments and empty statements in SQL migrations are stripped safely before execution so all 103 migrations (`-1 -> 102`) run cleanly.
   - Replaced native `bcrypt` with pure-JS `bcryptjs` in `package.json` for cross-platform portability across macOS and Linux x86_64 without native N-API compilation.

2. **Local Disk Object Store & SQLite-Backed KV/DDB**
   - Added [`src/backend/clients/s3/LocalDiskS3Client.ts`](./src/backend/clients/s3/LocalDiskS3Client.ts) (serving `/_acde_s3`) instead of `fauxqs` so S3 uploads, presigned URLs, and file reads work locally over `http://acde.local`.
   - Added [`src/backend/clients/dynamodb/LocalSqliteDDBClient.ts`](./src/backend/clients/dynamodb/LocalSqliteDDBClient.ts) backed by SQLite (`puter-ddb.sqlite`) instead of `dynalite` / `classic-level`.
   - Pre-bundled `ioredis-mock` for Redis pub/sub and session state in single-process Dopame OS execution.

3. **Persistent Data in `ACDE_APP_DATA`**
   - [`config.default.json`](./config.default.json) and backend config store `puter-database.sqlite`, `puter-ddb.sqlite`, S3 metadata/objects (`s3-meta`, `s3-objects`), user files, and logs under `process.env.ACDE_APP_DATA` so user accounts, files, settings, and activity logs persist across full quit and reopen.

4. **Single-Origin Dopame Networking & Offline Auth**
   - Configured [`config.default.json`](./config.default.json) for single-origin operation at `http://acde.local` (`single_origin: true`, `allow_gui_origins` including `http://acde.local` and `http://localhost:3000`, `thumbmarkEnabled: false`).
   - Updated [`src/backend/services/user/SignupService.ts`](./src/backend/services/user/SignupService.ts) so local account signup does not stall waiting on external SMTP verification (`emailVerificationRequired = Boolean(this.config.email || this.config.strict_email_verification_required)`).
   - Updated [`src/gui/src/UI/Auth/UIAuthSignup.js`](./src/gui/src/UI/Auth/UIAuthSignup.js) and [`src/gui/src/initgui.js`](./src/gui/src/initgui.js) to complete auth transitions in-place without triggering disruptive full-page reloads.

5. **Native In-Window Built-in Text Editor & Dialogs**
   - Because Dopame OS's `<iframe src="/builtin/...">` (`acde-frame`) disallows HTTP network access and isolates iframe DOM from accessibility inspection, [`src/gui/src/UI/BuiltinEditor.js`](./src/gui/src/UI/BuiltinEditor.js) and [`src/gui/src/helpers/launchApp.js`](./src/gui/src/helpers/launchApp.js) render Puter's built-in Text Editor directly inside a Puter `UIWindow` with full semantics (`aria-label="Text file editor"`, `role="status"` save feedback, `Ctrl+S` shortcut, and live reload on external writes).
   - Puter already uses in-page `UIPrompt` dialogs instead of `window.prompt()` / `window.confirm()`, and jQuery UI icon assets were copied to `src/gui/dist/images/` in [`src/gui/utils.js`](./src/gui/utils.js) to prevent missing-asset 404s.

6. **Extensions, Bundled Assets & Dopame SDK Bridge**
   - Pre-built extensions in `extensions-dist/` (including [`extensions/acdeFeatures.ts`](./extensions/acdeFeatures.ts)) and frontend bundles (`src/gui/dist/`, `src/puter-js/dist/`, `src/builtin-apps/editor`, `src/dev-center`, `src/backend/clients/database/migrations/sqlite`) are shipped via `backend.files` in [`acde.config.jsonc`](./acde.config.jsonc).
   - [`src/backend/services/homepage/PuterHomepageService.ts`](./src/backend/services/homepage/PuterHomepageService.ts) injects [`src/gui/src/acde-bridge.js`](./src/gui/src/acde-bridge.js) as an inline `<script type="module">` to wire `acde:actions`, `acde:capabilities`, and `acde:open` cleanly under Dopame's local-module security rules.
   - `extensions/aiModelMonitor.ts` skips provider polling when no external AI providers are configured, and `sharp` thumbnail resizing degrades gracefully if native bindings are unavailable.

---

## Services & Extensions Shipped

- **Core Puter Backend (`server.ts`)**: Express + Socket.IO server (`PuterServer`) serving the Puter GUI, authentication/session endpoints, virtual filesystem (`fsentries`), local S3 object store (`/_acde_s3`), KV/DynamoDB emulation, and real-time file sync events.
- **Bundled Extensions (`extensions-dist/`)**:
  - `acdeFeatures.js` — `/api/acde/search`, `/api/acde/storage-summary`, `/api/acde/activity`, `/marketplace/subscriptions/current`
  - `metering.js`, `serverInfo.js`, `installedApps.js`, `useremailrx/index.js`, `workerSandbox.js`, `appTelemetry.js`, `thumbnails.js`, `whoami.js`, `aiModelMonitor.js`

---

## Core Feature Verification (Step-by-Step)

### 1. Create an Account on First Start
1. Launch Puter (`~/.acdev/bin/acdev dev` or packaged app). The **Log In** dialog opens automatically.
2. Click **Create Free Account**.
3. Fill in **Username**, **Email**, **Password** (min 6 characters), and **Confirm Password**, then click **Create Free Account**.
4. Verify the Puter dashboard loads with your username button in the top bar and navigation links (**Home**, **Apps**, **Files**, **Usage**, **Account**, **Security**).
5. Quit and reopen the app: your account, files, and settings remain intact.

### 2. Create a Folder and Upload, Rename, and Delete Files
1. Click **Files** in the left navigation rail.
2. Click **New folder**, type a folder name (e.g., `Projects`), and press `Enter`. Double-click `Projects` to open it.
3. Click **Upload** and choose a local file (e.g., `hello.txt`). Verify `hello.txt` appears in the directory list.
4. Click **Actions for hello.txt** (three-dots button), choose **Rename**, enter `draft.txt`, and press `Enter`. Verify the row updates to `draft.txt`.
5. Click **Actions for draft.txt**, choose **Delete**. Verify the file is removed from the folder (moved to Trash).

### 3. Open a Text File in the Built-in Editor, Edit, and Save
1. Double-click any text file (e.g., `draft.txt`) in **Files**.
2. Verify the **Text Editor** window opens with the `Text file editor` textarea showing the file's contents.
3. Edit the text and click **Save file** (or press `Ctrl+S`). Verify the status indicator announces `Saved`.
4. Click **Close editor**, then double-click the file again to confirm the updated contents persisted on disk.

### 4. Live Sync Between Two Windows
1. In **Files**, navigate into a folder (e.g., `/alice/Projects`) and click **New Window** in the top bar (opens a second Dopame window or floating Puter Explorer window pointing at the same workspace).
2. Create, upload, rename, edit, or delete a file in one window (or via an AI action such as `write_file`).
3. Verify the change appears live in the other window without reloading.

---

## New Features (4 Workspace Enhancements)

Implemented in [`extensions/acdeFeatures.ts`](./extensions/acdeFeatures.ts) and [`src/gui/src/UI/Dashboard/AcdeFeaturesPanel.js`](./src/gui/src/UI/Dashboard/AcdeFeaturesPanel.js):

1. **Quick File Search & Type Filter Across Folders**
   - **What it does**: Searches recursively across all non-trash folders in the user's workspace via `GET /api/acde/search` with instant filtering by category (**All**, **Folders**, **Text**, **Images**), **Open**, and **Duplicate** actions on every match.
   - **Verify**: In **Files**, type part of a filename into `Search files across folders`, click a filter button (e.g., **Text**), and verify matching results appear in the **Search results** region with full paths and action buttons. Click **Clear** to dismiss.

2. **Storage & File Type Breakdown Summary Widget**
   - **What it does**: Queries `GET /api/acde/storage-summary` to compute live counts and byte usage across folders, **Documents & Text**, **Images**, **Audio & Video**, and **Other Files**, plus the largest files and quota percentage.
   - **Verify**: Click **Storage Summary** in the Workspace tools bar to expand the **Storage summary** panel and verify counts/sizes reflect your current files.

3. **One-Click Duplicate File / Folder & Folder ZIP Archive**
   - **What it does**: Adds a **Duplicate** item action (`duplicatePuterItem` creating `<name> (copy)<ext>` cleanly without collisions) and **Archive Folder (.zip)** (`Create ZIP archive of current folder` toolbar button and **Create ZIP Archive** context menu option using `fflate.zipSync` to package files directly into `<folder>.zip`).
   - **Verify**: Click **Actions for draft.txt** -> **Duplicate** and verify `draft (copy).txt` appears. Click **Archive Folder (.zip)** and verify `<Folder>.zip` is created in the current folder.

4. **Persistent Activity Log & Recent Edits Quick Jump**
   - **What it does**: Records folder creation, uploads, editor saves, renames, duplicates, ZIP archives, opens, and AI file actions in SQLite (`acde_activity_log` via `/api/acde/activity`) and broadcasts cross-window updates. Each entry includes a **Jump** button that opens the item or navigates to its folder, plus a **Clear Log** button.
   - **Verify**: Click **Activity Log** in the Workspace tools bar, inspect recent entries with timestamps and paths, click **Jump** to navigate directly to a logged item, and restart the app to verify history persists.

---

## Manager AI Operability & Callable Actions

### UI Accessibility & Operability
- Semantic roles, explicit labels, and live status feedback are present across auth forms (`Username`, `Email`, `Password`, `Confirm Password`, `Create Free Account`, `Log In`), file explorer controls (`New folder`, `Upload`, `New Window`, `Actions for <name>` dynamically updated on rename), built-in editor (`Text file editor`, `New file`, `Open file`, `Reload file`, `Save file`, `Close editor`, `role="status"`), and all 4 Workspace tools panels.

### Declared `acde:actions` (6 Actions)
Declared in [`acde.config.jsonc`](./acde.config.jsonc) and handled in [`src/gui/src/acde-bridge.js`](./src/gui/src/acde-bridge.js):

| Action | Description | Input Schema |
|---|---|---|
| `list_files` | List files and folders inside a Puter directory path (defaults to `~`) | `{ path?: string }` |
| `create_folder` | Create a new folder in the user's Puter filesystem | `{ path: string }` |
| `read_file` | Read the text content of a file in Puter | `{ path: string }` |
| `write_file` | Create or overwrite a text file and refresh open editor/file views | `{ path: string, content: string }` |
| `rename_item` | Rename a file or folder in Puter | `{ path: string, newName: string }` |
| `delete_item` | Delete a file or folder in Puter (marked destructive) | `{ path: string }` |

Example verification while `acdev dev` is running:

```bash
~/.acdev/bin/acdev action puter create_folder '{"path":"~/Notes"}'
~/.acdev/bin/acdev action puter write_file '{"path":"~/Notes/todo.txt","content":"Ship Puter"}'
~/.acdev/bin/acdev action puter read_file '{"path":"~/Notes/todo.txt"}'
~/.acdev/bin/acdev action puter list_files '{"path":"~/Notes"}'
```

---

## Build, Check & E2E Test Verification

```bash
# Static & Linux x86_64 packaging checks
~/.acdev/bin/acdev check
~/.acdev/bin/acdev check --platform linux

# Build Dopame package into .acde/
~/.acdev/bin/acdev build

# Run end-to-end tests (core features, 2-window sync, 4 new features, AI actions, 0 console errors)
~/.acdev/bin/acdev test
```

End-to-end test suite: [`e2e/puter.e2e.ts`](./e2e/puter.e2e.ts).

---

## AI Tools Used

- **Antigravity** / **Gemini** (migration engineering, Dopame OS SDK integration, accessibility refinements, feature extensions, and Playwright e2e test suite).

---

## Known Limitations

- **External Cloud AI & Media Services**: Third-party AI providers (OpenAI, Anthropic, Gemini, Mistral, Groq, etc.), Ollama (when not running locally on `127.0.0.1:11434`), AWS Polly/Textract, SMTP email sending, and Prelude SMS phone verification are unconfigured by default in offline/local Dopame OS mode.
- **Offline Remote Cloud Apps & `acde-frame` Policy**: External third-party web apps and remote `*.puter.com` cloud apps cannot fetch external URLs inside Dopame OS's `acde-frame`. [`src/gui/src/helpers/launchApp.js`](./src/gui/src/helpers/launchApp.js) intercepts cross-origin/remote apps so they never render a failing fullscreen `Failed to fetch` iframe: text/code apps (`editor`, `code`, `notepad`) launch the native in-window Text Editor, `viewer` opens a local image viewer (`<img>`), `player`/`music` opens a local `<audio>`/`<video>` player, `Open Desktop` opens a floating local Explorer window, and unbundled remote cloud apps (`PDF`, `Camera`, `Recorder`, etc.) open a clean non-maximized offline status panel with Download/Open-in-Files actions and a **Close** button.
- **Optional `sharp` Resizing**: When `sharp` native binaries are unavailable on the host, Puter logs `sharp not available — icon resizing disabled` and skips image thumbnail resizing without affecting file management or editing.
