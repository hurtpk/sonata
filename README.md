# Sonata

Sonata adds around a hundred features to Discord: a GIF editor, a screenshot styler, a Spotify player, a message logger, stereo audio, performance settings and much more. It all lives in one page, with one look.

It's a plugin for **Equicord**, a Discord mod. This guide installs both. It takes about 10 minutes the first time.

**Quickest way:** download **[Install Sonata.bat](https://github.com/hurtpk/sonata/raw/main/Install%20Sonata.bat)** and double-click it. It's the only file you need: it does every step below for you, and running it again later updates Sonata. If Windows says "Windows protected your PC", click **More info → Run anyway**. **`INSTALL.txt`** has the same steps in plain text.

> **Heads-up:** client mods like Equicord are against Discord's Terms of Service. People rarely get in trouble for using one, but it's your call.

## macOS

Download **[Install Sonata.command](https://github.com/hurtpk/sonata/raw/main/Install%20Sonata.command)**. For the first launch, open Terminal and run:

```bash
bash "$HOME/Downloads/Install Sonata.command"
```

After that, double-click the file to update or repair Sonata. It supports Apple Silicon and Intel Macs, prepares Node.js and the required pnpm in your own user folder, and builds Sonata into Equicord. A new Equicord goes in `~/Equicord` to avoid syncing build files through iCloud Documents. Existing installations in `~/Documents/Equicord` or `~/Equicord` are reused.

If Apple Command Line Tools are missing, finish their installation when prompted and run the file again. Choose your Discord installation when Equicord's installer opens, then quit Discord with **Cmd+Q** and reopen it. The **Disconnect** option removes Equicord from Discord and keeps your files.

Media Downloader can install its optional yt-dlp and FFmpeg tools if Homebrew is already available. Local Image to Text does not support macOS yet. The installer has shell checks and simulated setup tests; a full installation on a real Mac has not been verified yet.

---

## 1. Install what you need (one time)

You need three free programs. Keep the default options in each installer.

1. **Git**: <https://git-scm.com/download/win>
2. **Node.js** (the LTS version, 22 or newer): <https://nodejs.org>
3. **pnpm**: open **PowerShell** and run:

   ```powershell
   npm install -g pnpm
   ```

## 2. Download Equicord

In PowerShell, go to where you want it (Documents works) and download it:

```powershell
cd ~\Documents
git clone https://github.com/Equicord/Equicord
cd Equicord
```

## 3. Add Sonata

Still in the `Equicord` folder, download Sonata into its plugin folder:

```powershell
git clone https://github.com/hurtpk/sonata src\userplugins\sonata
```

(Or use **Code → Download ZIP** on [the GitHub page](https://github.com/hurtpk/sonata), unzip it, and put it in `Documents\Equicord\src\userplugins\` as a folder named `sonata`.)

You should end up with `Documents\Equicord\src\userplugins\sonata\index.tsx`.

## 4. Match Equicord to Sonata

Sonata is made for one Equicord version, because newer Equicords sometimes change things Sonata uses. That version is the long code in `equicord-version.txt`. Put Equicord on it and add Sonata's small Equicord fixes:

```powershell
git checkout -B sonata <the code from equicord-version.txt>
git apply src\userplugins\sonata\equicord-fixes.patch
```

## 5. Build and install

Still in the `Equicord` folder in PowerShell:

```powershell
pnpm install
pnpm install --dir src\userplugins\sonata --ignore-workspace --prod
pnpm build
pnpm inject
```

The second line installs a few extra parts that only Sonata needs, into Sonata's own folder.

`pnpm inject` asks which Discord to install into. Pick yours (usually **Stable**). Then fully close Discord (right-click its tray icon → **Quit Discord**) and open it again.

## 6. First start

- Sonata is on automatically. Open it with the **♫ button** in the dock under your profile picture.
- The welcome tour introduces Sonata. Optional features start off and can be enabled from Features.

---

## Updating

Double-click **`Install Sonata.bat`** again: it downloads the newest Sonata and rebuilds. Then press **Ctrl+R** in Discord.

Or by hand, in the `Equicord` folder:

```powershell
git -C src\userplugins\sonata pull
pnpm install --dir src\userplugins\sonata --ignore-workspace --prod
pnpm build
```

Then press **Ctrl+R** in Discord. If `equicord-version.txt` changed, do step 4 and `pnpm install` first.

**What's new** opens by itself to show what changed.

Don't update Equicord on its own. Sonata keeps it on the version Sonata is made for, and moves it forward when Sonata is ready.

## Sharing your look and setup

Your settings aren't stored in this folder, so sharing the folder only shares Sonata itself. To share your setup too (which features are on, your design and colours), use **Share My Setup** in Sonata. Friends with Sonata can apply it with one click.

## Uninstalling

Run **Install Sonata.bat** and press **U** (Uninstall) on its menu. You can remove just Sonata (Equicord stays, with any other plugins), or everything (Equicord is disconnected from Discord first, then deleted, so Discord goes back to normal). It asks before deleting anything.

By hand instead: in the `Equicord` folder, run:

```powershell
pnpm uninject
```

Then restart Discord.

## Something wrong?

| What you see | What to do |
|---|---|
| `pnpm` is not recognised | Close and reopen PowerShell after installing Node.js and pnpm. |
| Discord opens without Equicord | Run `pnpm inject` again. Discord updates sometimes remove it. |
| A feature stopped working after a Discord update | Open **Sonata Insights**. It shows what broke and how to fix it. |
| Discord feels slow | In Sonata, open the **Performance** tab and pick **⚡ Light**. |

The hosted Sonata bot and website are maintained separately from this public Equicord client plugin.
