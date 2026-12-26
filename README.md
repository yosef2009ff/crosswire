# CROSSWIRE — Tactical AR Field Tag

Original phone-camera laser tag for friends. One zero-build HTML/JS/CSS codebase powers both:
- **Android 12+ APK** (Capacitor 8, built free via GitHub Actions)
- **iPhone Safari web app** (hosted free on Cloudflare Pages alongside the install site)

## Folder layout

- `www/` — The game (zero-build ES modules, fast & lightweight)
- `site/` — Cloudflare Pages deploy folder (`index.html` install page + `play/` copy of `www/`)
- `android-template/` — Android 12+ `AndroidManifest.xml` & `MainActivity.java` runtime camera/GPS permission bridge
- `.github/workflows/build-apk.yml` — Free GitHub Actions workflow that builds `crosswire.apk`
- `scripts/sync-site.ps1` — Copies `www/` into `site/play/` and checks the 25 MiB per-file limit
- `tests/` — Automated Deno tests for matching, conflict detection, tracking, and host referee rules

## Testing without real friends or phones

Open `www/index.html` via any local HTTP server (e.g., `deno run --allow-net --allow-read jsr:@std/http/file-server www`), then tap **Test Sandbox (Bots)** (or visit `?test=1`).

## Build the Android 12+ APK (free, no Android Studio needed)

1. Create a free GitHub repository and push this entire `crosswire/` folder to `main`.
2. Go to **Actions → Build CROSSWIRE Android APK → Run workflow**.
3. When finished, download the `crosswire-android-apk` artifact (`crosswire.apk`).
4. (Optional permanent download link) Push a version tag like `v1.0.0` so GitHub Actions publishes `crosswire.apk` to **GitHub Releases**.

## Host on Cloudflare Pages (free)

1. Run `powershell -File scripts/sync-site.ps1` (already synced!).
2. If `crosswire.apk` is **≤ 25 MiB**, drop it at `site/apk/crosswire.apk`.
   If **> 25 MiB**, upload it to GitHub Releases and point `#apkDownloadBtn` in `site/index.html` to that URL.
3. Open Cloudflare Dashboard → **Workers & Pages → Create → Pages → Upload assets**.
4. Drag & drop the `site/` folder and deploy!
   - Install page: `https://<your-site>.pages.dev/`
   - iPhone Safari game link: `https://<your-site>.pages.dev/play/`
