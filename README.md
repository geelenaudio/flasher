# Pareto Amp installer

Browser page that flashes [geelenaudio/paretoamp](https://github.com/geelenaudio/paretoamp)
factory images over USB. Live site:
[https://geelenaudio.github.io/flasher/](https://geelenaudio.github.io/flasher/).

Chrome, Edge, Opera, and Firefox 151+ can flash in the page (Web Serial).
Safari cannot; it gets a download plus an `esptool` command.

Pick the exact board: Amped or Louder, ESP32 or ESP32-S3, and 4 MB / 8 MB /
16 MB where those modules exist. USB cannot see flash size or the Amped /
Louder pin map.

## How it works

The version dropdown calls the public GitHub Releases API. ESP Web Tools
must `fetch()` the `.bin`, and GitHub’s download CDN has no CORS headers, so
CI copies those public factory files onto this Pages site under `firmware/<tag>/`.
Each copied file is checked against `SHA256SUMS.txt` and the GitHub asset
digest when those are present.

Paretoamp dispatches this Pages workflow after it attaches factory images
to a release. v0.3.0 ships all six factory images. Older tags ship the
four 8 MB images only; the installer then reports that the 4 MB or N16R8
file is missing. An hourly run copies anything that dispatch missed. You
can also run **Actions → Pages → Run workflow**.

## Custom pin-out

A custom image is built on the user's computer with the standalone
firmware Docker runtime `ghcr.io/geelenaudio/paretoamp-builder:vX.Y.Z`,
tagged with the same SemVer as the firmware release. Pull that image,
open [http://127.0.0.1:8080/](http://127.0.0.1:8080/), and download the
`.bin`. Flash the result from **Flash a local image** on this page.
Tutorial on the installer and in
[docs/custom-firmware.md](https://github.com/geelenaudio/paretoamp/blob/main/docs/custom-firmware.md).

## Local preview

Web Serial allows `http://localhost`. Factory copies are absent until you
mirror a release (Flash will say so; Download still hits GitHub).

```sh
python3 scripts/sync_firmware.py firmware
# optional: copy six-board factory images from a local firmware build
# mkdir -p firmware/v0.3.0
# cp ../ESP32_AudioPlatform/pareto-amp/dist/pareto-amp-*-v0.3.0.bin firmware/v0.3.0/
python3 -m http.server 8080
```

Open http://localhost:8080/

## GitHub Pages

Repo **Settings → Pages → Source: GitHub Actions** (already set). First
deploy URL: `https://geelenaudio.github.io/flasher/`. If the `github-pages`
environment waits on a reviewer, allow `main`.

## Squarespace

Link **Install firmware** to `https://geelenaudio.github.io/flasher/` in a
new tab. Do not paste `esp-web-install-button` with GitHub download URLs
into a Code Block.

## Styling

Colours and type match [geelen.audio](https://geelen.audio) (Inter, Space
Grotesk, cream / forest / rust). Squarespace CSS is not imported.

## Licence

Installer code in this repo is for Geelen Audio. Vendored
[ESP Web Tools](https://github.com/esphome/esp-web-tools) is Apache-2.0
(`vendor/esp-web-tools/LICENSE`). Firmware binaries remain GPL-3.0-or-later
as released from paretoamp.
