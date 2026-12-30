# XRetroDeck

A console-first RetroArch WebAssembly launcher built primarily for the **Xbox One / Xbox Series Edge browser**, with a full multi-platform **Desktop** experience and **Google Drive** cross-device sync.

**Play Now:** [https://xretrodeck.ai.studio](https://xretrodeck.ai.studio) *(open directly in Xbox Edge or any modern desktop browser—no installation required)*

---

## Built for Xbox Edge (First-Class Support)

XRetroDeck is engineered around the quirks and hardware limits of the Chromium Edge browser on Xbox consoles:

- **Full Controller Navigation**: Navigate every tab, list, dialog, and in-game Quick Menu with your Xbox controller (`D-Pad` / Left Stick to move, `A` Select, `B` Back, `X` Quick Launch, `LB`/`RB` Switch Tabs).
- **In-Game Quick Menu Chord**: Hold `View + Menu` (or configure `L3 + R3` / `LB + RB + Menu`) to pause, save/load states, adjust shaders/aspect ratio, and sync battery saves without leaving your couch.
- **Xbox Edge Safeguards**:
  - Guards against the Xbox `B` button accidentally triggering browser Back mid-game.
  - Keeps the TV awake during gameplay with Screen Wake Lock.
  - Immediately flushes battery SRAM to local IndexedDB if you press the Xbox Guide button or suspend Edge.
  - Auto-enables **Low-Memory Mode** and a **512 MB** local cache budget on Xbox Edge (while Desktop automatically defaults to **2048 MB** and Low-Memory off).
- **Xbox Display & Controls Tip**: For true 1080p edge-to-edge output, disable **Apps can add a border** in Xbox *Settings > General > TV & display options > Video fidelity & overscan*. While playing, hold the **Menu** button on your controller to switch Edge into **Game Controls** mode, and press **View** to toggle fullscreen.

---

## Desktop Experience

- **Keyboard & Numpad Remapping**: Remap every RetroPad button—including full **Numpad (`Num 0`–`Num 9`, `Num Enter`, `Num +`/`-`/`*`/`/`)** support—plus one-click `Arrows + ZXAS` and `WASD + IJKL` presets.
- **Desktop Gameplay Hotkeys**: Configurable shortcuts for Quick Menu (`Esc`/`F1`), Fast-Forward, Quick Save/Load (Slot 1), Mute, and Fullscreen, plus `Alt+1`–`Alt+5` tab switching.
- **Drag-and-Drop Library**: Drop ROM files, `.srm`/`.sav` battery saves, or BIOS files directly onto the Library to cache and play immediately.
- **Per-System Video Defaults**: Handhelds (GB, GBC, GBA, Game Gear) smart-default to **LCD Grid + Integer** scaling, with independent shader and aspect-ratio overrides per system.

---

## How Google Drive Synchronization Works

XRetroDeck has **no central database or shared backend storage**—your files stay strictly in **your own Google Drive** and your browser's local IndexedDB cache.

1. **Local-First Boot**: Once you've used XRetroDeck on a device, it boots straight into your local Library even when offline or after Google's 1-hour OAuth token expires. Reconnecting takes one click (`Reconnect Drive`).
2. **Profile & Library Sync (`xretrodeck-config.json`)**: When signed in, XRetroDeck stores a small JSON profile in your Google Drive containing:
   - Xbox controller & keyboard mappings, per-system video presets, and pinned Drive folders (ROMs, Saves, BIOS).
   - Recently played games, Favorites, and per-ROM core choices (tracked with timestamps and removal tombstones so un-favorites, removed shortcuts, and uninstalled cores stay consistent across devices).
   - Installed Libretro core list (missing cores download automatically on your other devices).
3. **Battery Save Sync & Safe Conflict Resolution**:
   - In-game battery saves (`.srm` / `.sav`) auto-cache locally on pause, exit, and configurable intervals, and can auto-sync to your Google Drive Saves folder.
   - If you play offline on two devices and both sides change the same save, XRetroDeck **never silently overwrites your progress**—it flags a save conflict and lets you choose *Use Cloud Save*, *Keep Local & Upload*, or *Export Local Backup & Use Cloud*.
4. **Device-Local Hardware Limits**: Memory caps (`256 MB`–`2048 MB`), `Low-Memory Mode`, and `Core Loading Mode` stay strictly local to each device so your Desktop settings never overwhelm your Xbox Edge RAM budget.

---

## Privacy & Security

- **No Shared Server Data**: Each signed-in user connects directly from their browser to their own Google Drive (`drive.readonly` and `drive.file` scopes). Other users cannot access your Drive, ROMs, or saves.
- **In-Memory Tokens Only**: Google Drive OAuth access tokens and RetroAchievements session tokens live strictly in browser memory and are cleared on sign-out. Passwords are never saved or synced.
- **Offline / Local Mode**: You can use XRetroDeck without signing into Google at all by selecting **Use Local Deck (Offline)**.

---

## Self-Hosting / Forking

If you fork this repository to host your own instance, create your own free Google Cloud OAuth Client ID and Firebase Web App config so your deployment uses your own authorized domains:

1. Copy `firebase-applet-config.example.json` to `firebase-applet-config.json` and fill in your Firebase web app config and Google OAuth 2.0 Web Client ID (`oAuthClientId`).
2. In **Google Cloud Console > APIs & Services > Credentials**, add your hosted origin (and `http://localhost:3000` for local development) to **Authorized JavaScript origins** and **Authorized redirect URIs**, and enable the **Google Drive API**.
3. In **Firebase Console > Authentication > Settings > Authorized domains**, add your hosted domain (required only if using popup sign-in).
4. Run locally or deploy:

```bash
npm install
npm run dev      # Development server on http://localhost:3000

# Production build
npm run build
NODE_ENV=production npm start
```

> **Note:** XRetroDeck does not include any ROMs or BIOS files. Use only legally obtained backups and BIOS dumps from hardware you own.
