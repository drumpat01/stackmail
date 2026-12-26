# StackMail

A fast, local-first email client for Linux, Windows, macOS, and iOS, built with **Tauri v2**, **Rust**, **React**, **SQLite**, and **OpenMono** — designed natively around the [`agentmail.to`](https://agentmail.to) API, WebSocket stream, and `agentmail-cli`, with optional new-mail-only **Gmail** and **Proton Mail Bridge** support.

![StackMail Screenshot](docs/screenshot.png)

## Why StackMail?

Traditional IMAP clients only see a small slice of `agentmail.to` — they miss AgentMail Drafts approval queues, Smart Labels, Pods, Allow/Block Lists, Domains, and instant inbox provisioning. **StackMail** talks directly to the AgentMail v0 REST API, `wss://ws.agentmail.to/v0`, and `agentmail-cli`, while letting you pull **new-only** Gmail and Proton Mail into the same unified stream and reply as **any** connected account.

## Highlights

- **Unified 3-Pane Inbox**
  - Draggable column splitters (Sidebar | Thread List | Reader + CLI Drawer height) persisted locally.
  - Reorderable **ROYGBV** inbox list (drag `⋮⋮` or use `↑`/`↓`) using the classic 8-count Crayola palette on a carbon-black / paper-white architectural dot-grid UI.
  - Adjustable Column 2 preview density (`LINES 0 | 1 | 2 | 3 | 4`) with clean word wrapping.
  - Sandboxed **HTML email rendering** (`VIEW HTML / VIEW PLAIN` per message) + auto-hyperlinked URLs opening in your system browser.
- **Full `agentmail.to` Native Features**
  - **Human-in-the-Loop Drafts Queue:** Review, edit, schedule, reject, or approve & send AI-staged drafts.
  - **Infrastructure Control Room:** Provision/delete inboxes, manage custom domains & DNS verification (`MX`/`SPF`/`DKIM`/`DMARC`), configure Smart Label AI rules, and edit Allow/Block lists.
  - **Integrated `agentmail-cli` + Live WebSocket Drawer (`Ctrl+\``):** Run `agentmail` CLI commands directly and inspect live `wss://ws.agentmail.to/v0` JSON payloads.
- **Gmail & Proton Mail (Zero Old Mail Pulled)**
  - Guided **+ ADD MAILBOX** walkthrough for AgentMail, Gmail (App Password IMAP/SMTP), and Proton Mail (local Proton Mail Bridge).
  - Captures `UIDNEXT` on connect so **zero historical email is ever downloaded** — only messages arriving after you connect.
  - **Reply As** selector in every thread & composer lets you reply as any AgentMail inbox, Gmail, or Proton Mail account.
- **OpenMono Typography & Themes**
  - Bundles all 5 **OpenMono** widths (`Regular`, `SemiCondensed` default, `Condensed`, `ExtraCondensed`, `UltraCondensed`) across weights `300`–`700` + `Italic` and live size switching.
  - Dark Carbon & Paper-and-Ink Light theme toggle.
- **Native Linux Desktop Integration**
  - Local **SQLite WAL** cache (`~/.local/share/agentmail-local/cache.db`) for fast startup and offline search.
  - **Close-to-tray** (`X` hides to Waybar / AppIndicator tray) + single-instance window focus.

## Prerequisites (Linux)

- Rust (`cargo` / `rustc`) and Node.js (`npm`)
- Tauri v2 Linux libraries: `webkit2gtk-4.1`, `gtk3`, `openssl`, `libayatana-appindicator` (or `libappindicator-gtk3`)
- Optional: [`agentmail-cli`](https://github.com/agentmail-to/agentmail-cli) (`npm install -g agentmail-cli`) for the embedded CLI drawer
- Optional: `protonmail-bridge` if connecting a Proton Mail account

## Quick Start

### Development mode
```bash
npm install
npm run tauri:dev
```
Without any credentials configured, StackMail launches in **Demo Mode** so you can explore every screen immediately. Click **+ ADD MAILBOX** (or **CFG**) to connect AgentMail, Gmail, or Proton Mail.

### iOS (Simulator or device)
Requires macOS, Xcode, CocoaPods, and the Rust iOS targets:

```bash
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
npm install
npm run tauri:ios:init
npm run tauri:ios:dev -- "iPhone 27.2"
```

The iPhone layout uses a bottom tab bar (Inbox, Drafts, Infra, More), stacked thread reading, and a Mailboxes drawer. iPad uses a two-pane inbox and drafts layout with the top navigation in both portrait and landscape. AgentMail and Gmail (App Password IMAP/SMTP) work on device. `agentmail-cli`, the system tray, in-app desktop updates, and Proton Mail Bridge (`127.0.0.1`) stay desktop-only.

Release simulator build:

```bash
npm run tauri:ios:build -- --debug --target aarch64-sim
```

### Install as a standalone Linux desktop app
```bash
npm install
./install.sh
```
This compiles an optimized standalone release binary, installs it to `~/.local/bin/agentmail-local`, and refreshes your desktop launcher cache.

### Install on Windows & Mac (Auto-Updating)
Download the latest installer from [GitHub Releases](https://github.com/drumpat01/stackmail/releases):
- **Windows (x64):** Run the `.exe` or `.msi` installer (first launch: **More info → Run anyway**).
- **Intel Mac (`x64`) / Apple Silicon Mac (`aarch64`):** Open the `.dmg`, drag **StackMail.app** into **Applications**, and run `xattr -cr /Applications/StackMail.app` once.

Once installed, StackMail automatically checks GitHub Releases on startup and shows a 1-click **UPDATE & RESTART** banner whenever a new version ships.

### Cutting a New Cross-Platform Release
```bash
./release.sh 0.1.1
```
Bumps versions, runs tests, pushes tag `v0.1.1`, and triggers GitHub Actions to build and sign **Windows x64**, **Intel Mac**, **Apple Silicon Mac**, and **Linux x64** plus `latest.json` automatically.

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+K` / `⌘K` | Command Palette |
| ``Ctrl+` `` | Toggle `agentmail-cli` & Live WebSocket Drawer |
| `/` | Focus search |
| `C` | Compose new message |
| `1` / `2` / `3` | Switch between Inbox, Drafts, Infrastructure |
| `Ctrl+Enter` / `⌘Enter` | Send reply / approve draft / send message |

## Security & Privacy

- Credentials are stored locally only in `~/.config/agentmail-local/config.json` with `0600` permissions (or supplied via `AGENTMAIL_API_KEY`).
- HTML emails render inside an isolated iframe without JavaScript (`sandbox="allow-same-origin"`).
- External links are validated (`http://`, `https://`, `mailto:`) and opened in your default browser.
- Zero telemetry or third-party sync servers.

## License

- StackMail source code is licensed under the [MIT License](LICENSE).
- Bundled **OpenMono** font files (`public/fonts/`) are licensed under the **SIL Open Font License 1.1**.
