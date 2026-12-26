const REPO = "geelenaudio/paretoamp";
const BASE = new URL(".", import.meta.url);
const FILTERS = [
  { usbVendorId: 0x1a86 }, // CH340
  { usbVendorId: 0x10c4 }, // CP210x
  { usbVendorId: 0x303a }, // Espressif
  { usbVendorId: 0x0403 }, // FTDI
  { usbVendorId: 0x067b }, // PL2303
];

const BOARDS = [
  {
    id: "amped-esp32",
    label: "Amped-ESP32 8 MB",
    slug: "amped-esp32",
    chip: "esp32",
    chipFamily: "ESP32",
    flashBytes: 8 * 1024 * 1024,
    port: "/dev/ttyUSB0",
  },
  {
    id: "amped-esp32-4mb",
    label: "Amped-ESP32 4 MB",
    slug: "amped-esp32-4mb",
    chip: "esp32",
    chipFamily: "ESP32",
    flashBytes: 4 * 1024 * 1024,
    port: "/dev/ttyUSB0",
  },
  {
    id: "louder-esp32",
    label: "Louder-ESP32",
    slug: "louder-esp32",
    chip: "esp32",
    chipFamily: "ESP32",
    flashBytes: 8 * 1024 * 1024,
    port: "/dev/ttyUSB0",
  },
  {
    id: "amped-esp32s3",
    label: "Amped-ESP32-S3 N8R8",
    slug: "amped-esp32s3",
    chip: "esp32s3",
    chipFamily: "ESP32-S3",
    flashBytes: 8 * 1024 * 1024,
    port: "/dev/ttyACM0",
  },
  {
    id: "amped-esp32s3-n16r8",
    label: "Amped-ESP32-S3 N16R8",
    slug: "amped-esp32s3-n16r8",
    chip: "esp32s3",
    chipFamily: "ESP32-S3",
    flashBytes: 16 * 1024 * 1024,
    port: "/dev/ttyACM0",
  },
  {
    id: "louder-esp32s3",
    label: "Louder-ESP32-S3",
    slug: "louder-esp32s3",
    chip: "esp32s3",
    chipFamily: "ESP32-S3",
    flashBytes: 8 * 1024 * 1024,
    port: "/dev/ttyACM0",
  },
];

const $ = (id) => document.getElementById(id);

const els = {
  version: $("version"),
  versionStatus: $("version-status"),
  usbHint: $("usb-hint"),
  identifyStatus: $("identify-status"),
  flashStatus: $("flash-status"),
  downloads: $("downloads"),
  installBtn: $("install-btn"),
  localInstallBtn: $("local-install-btn"),
  localBin: $("local-bin"),
  localStatus: $("local-status"),
  noSerial: $("no-serial"),
  identify: $("btn-identify"),
  identifyAll: $("btn-identify-all"),
};

let releases = [];
let usbHint = { chip: null, label: "" };
let manifestObjectUrl = null;
let localManifestUrl = null;
let localFirmwareUrl = null;
let flashGen = 0;

function selectedBoard() {
  const picked = document.querySelector('input[name="board"]:checked');
  return BOARDS.find((b) => b.id === (picked ? picked.value : "amped-esp32")) || BOARDS[0];
}

function expectedName(board, tag) {
  return `pareto-amp-${board.slug}-${tag}.bin`;
}

function assetFor(rel, board) {
  const exact = expectedName(board, rel.tag_name);
  return (rel.assets || []).find((a) => a.name === exact) || null;
}

function localFirmwareHref(rel, board) {
  const asset = assetFor(rel, board);
  const name = asset ? asset.name : expectedName(board, rel.tag_name);
  return new URL(`firmware/${rel.tag_name}/${name}`, BASE).href;
}

function githubDownloadUrl(rel, board) {
  const asset = assetFor(rel, board);
  if (asset && asset.browser_download_url) return asset.browser_download_url;
  return `https://github.com/${REPO}/releases/download/${rel.tag_name}/${expectedName(board, rel.tag_name)}`;
}

function vendorHint(vid) {
  const id = typeof vid === "number" ? vid : parseInt(vid, 10);
  if (id === 0x1a86) {
    return { chip: "esp32", label: "CH340 UART bridge — ESP32 WROVER. Pick the exact 4 MB / 8 MB and Amped / Louder module." };
  }
  if (id === 0x10c4) {
    return { chip: "esp32", label: "Silicon Labs CP210x — ESP32. Pick the exact board; USB cannot see flash size." };
  }
  if (id === 0x303a) {
    return { chip: "s3", label: "Espressif USB (S3). Pick N8R8, N16R8, Amped, or Louder yourself." };
  }
  if (id === 0x0403) {
    return { chip: "esp32", label: "FTDI UART adapter. Pick the exact board yourself." };
  }
  if (Number.isFinite(id) && id > 0) {
    const hex = id.toString(16).padStart(4, "0");
    return { chip: null, label: `USB vendor 0x${hex}. Pick the exact board yourself.` };
  }
  return { chip: null, label: "" };
}

function renderHint() {
  els.usbHint.textContent = usbHint.label ? `USB hint: ${usbHint.label}` : "";
}

async function probeImage(url) {
  try {
    const head = await fetch(url, { method: "HEAD" });
    if (head.ok) return { ok: true };
    if (head.status === 405) {
      const ranged = await fetch(url, { method: "GET", headers: { Range: "bytes=0-0" } });
      if (ranged.ok || ranged.status === 206) return { ok: true };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

// GitHub Pages gzips .bin files. HEAD Content-Length is then the compressed
// size, so measure the decoded body before comparing with flash size.
async function imageBytes(url) {
  const res = await fetch(url);
  if (!res.ok) return 0;
  return (await res.arrayBuffer()).byteLength;
}

function currentRelease() {
  const tag = els.version.value;
  return releases.find((r) => r.tag_name === tag) || null;
}

function setManifest(button, manifest, slot) {
  if (slot === "local") {
    if (localManifestUrl) URL.revokeObjectURL(localManifestUrl);
    localManifestUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: "application/json" }));
    button.manifest = localManifestUrl;
  } else {
    if (manifestObjectUrl) URL.revokeObjectURL(manifestObjectUrl);
    manifestObjectUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: "application/json" }));
    button.manifest = manifestObjectUrl;
  }
  button.classList.remove("hidden");
}

function manifestFor(board, path, version) {
  return {
    name: "Pareto Amp",
    version,
    new_install_prompt_erase: true,
    new_install_improv_wait_time: 0,
    builds: [{ chipFamily: board.chipFamily, parts: [{ path, offset: 0 }] }],
  };
}

async function updateDownloads() {
  const rel = currentRelease();
  const selected = selectedBoard();
  els.downloads.innerHTML = "";
  if (!rel) return;

  for (const board of BOARDS) {
    const hrefLocal = localFirmwareHref(rel, board);
    const probe = await probeImage(hrefLocal);
    const file = expectedName(board, rel.tag_name);
    const row = document.createElement("div");
    row.className = "dl-row";
    const title = document.createElement("strong");
    title.textContent = board.label;
    const link = document.createElement("a");
    link.className = "btn btn-secondary";
    if (probe.ok || assetFor(rel, board)) {
      link.href = probe.ok ? hrefLocal : githubDownloadUrl(rel, board);
      link.textContent = file;
    } else {
      link.href = githubDownloadUrl(rel, board);
      link.textContent = file;
      link.setAttribute("aria-disabled", "true");
    }
    const meta = document.createElement("span");
    const bits = [`${board.flashBytes / (1024 * 1024)} MB`, board.chip];
    if (board.id === selected.id) bits.push("selected");
    if (usbHint.chip === "s3" && board.chip === "esp32s3") bits.push("S3 USB hint");
    if (usbHint.chip === "esp32" && board.chip === "esp32") bits.push("ESP32 USB hint");
    if (!probe.ok && !assetFor(rel, board)) bits.push("not in this release");
    meta.textContent = bits.join(" · ");
    const pre = document.createElement("pre");
    pre.textContent = `esptool --chip ${board.chip} --port ${board.port} write-flash 0x0 ${file}`;
    row.append(title, link, meta, pre);
    els.downloads.appendChild(row);
  }
}

async function updateFlash() {
  const gen = ++flashGen;
  const rel = currentRelease();
  const board = selectedBoard();
  const hasSerial = "serial" in navigator;
  els.noSerial.classList.toggle("hidden", hasSerial);
  els.installBtn.classList.add("hidden");
  els.flashStatus.textContent = "";
  els.flashStatus.className = "status";

  if (!hasSerial) {
    els.flashStatus.textContent = "Download a factory image below, or open this page in Chrome, Edge, Opera, or Firefox 151+.";
    return;
  }
  if (!rel) return;

  const url = localFirmwareHref(rel, board);
  const probe = await probeImage(url);
  if (gen !== flashGen) return;

  if (!probe.ok) {
    els.flashStatus.className = "status error";
    els.flashStatus.textContent =
      `${board.label} is not on the installer for ${rel.tag_name}. Download still works for files that exist, or flash a local Docker image.`;
    return;
  }
  const bytes = await imageBytes(url);
  if (gen !== flashGen) return;
  if (bytes !== board.flashBytes) {
    els.flashStatus.className = "status error";
    els.flashStatus.textContent =
      `${expectedName(board, rel.tag_name)} is ${bytes} bytes; ${board.label} needs a ${board.flashBytes}-byte factory image.`;
    return;
  }

  setManifest(els.installBtn, manifestFor(board, url, rel.tag_name.replace(/^v/, "")), "release");
  els.flashStatus.className = "status ok";
  els.flashStatus.textContent = `Ready. ${board.label}, ${board.chipFamily}, ${board.flashBytes / (1024 * 1024)} MB image.`;
}

function onSelectionChange() {
  updateDownloads();
  updateFlash();
  updateLocal();
}

async function loadReleases() {
  els.versionStatus.textContent = "";
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`);
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const all = await res.json();
    releases = all.filter((r) => !r.draft && (r.assets || []).some((a) => /^pareto-amp-.*\.bin$/.test(a.name)));
    els.version.innerHTML = "";
    if (!releases.length) {
      els.version.innerHTML = "<option>No factory images</option>";
      els.versionStatus.className = "status error";
      els.versionStatus.textContent = "No public releases with factory .bin files.";
      return;
    }
    for (const r of releases) {
      const opt = document.createElement("option");
      opt.value = r.tag_name;
      opt.textContent = r.prerelease ? `${r.tag_name} (pre)` : r.name ? `${r.tag_name} — ${r.name}` : r.tag_name;
      els.version.appendChild(opt);
    }
    els.version.disabled = false;
    onSelectionChange();
  } catch (err) {
    els.version.innerHTML = "<option>Failed to load</option>";
    els.versionStatus.className = "status error";
    els.versionStatus.textContent = String(err.message || err);
  }
}

async function identify(allPorts) {
  els.identifyStatus.textContent = "";
  if (!("serial" in navigator)) {
    els.identifyStatus.className = "status error";
    els.identifyStatus.textContent = "This browser has no Web Serial.";
    return;
  }
  try {
    const port = await navigator.serial.requestPort(allPorts ? {} : { filters: FILTERS });
    usbHint = vendorHint(port.getInfo().usbVendorId);
    renderHint();
    els.identifyStatus.className = "status ok";
    els.identifyStatus.textContent = "Adapter noted. Pick the exact board above. Connect and flash will ask you to pick the port again.";
    onSelectionChange();
  } catch (err) {
    if (err && err.name === "NotFoundError") {
      els.identifyStatus.textContent = "No port selected.";
      return;
    }
    els.identifyStatus.className = "status error";
    els.identifyStatus.textContent = String(err.message || err);
  }
}

async function hintFromGranted() {
  if (!("serial" in navigator)) return;
  try {
    const ports = await navigator.serial.getPorts();
    if (ports.length !== 1) return;
    usbHint = vendorHint(ports[0].getInfo().usbVendorId);
    renderHint();
    onSelectionChange();
  } catch {
    /* ignore */
  }
}

function updateLocal() {
  const board = selectedBoard();
  const file = els.localBin.files && els.localBin.files[0];
  els.localInstallBtn.classList.add("hidden");
  els.localStatus.className = "status";
  els.localStatus.textContent = "";
  if (!file) return;
  if (!("serial" in navigator)) {
    els.localStatus.className = "status error";
    els.localStatus.textContent = "Local flash needs Chrome, Edge, Opera, or Firefox 151+.";
    return;
  }
  if (file.size !== board.flashBytes) {
    els.localStatus.className = "status error";
    els.localStatus.textContent =
      `${file.name} is ${file.size} bytes; ${board.label} needs a ${board.flashBytes}-byte factory image.`;
    return;
  }
  if (localFirmwareUrl) URL.revokeObjectURL(localFirmwareUrl);
  localFirmwareUrl = URL.createObjectURL(file);
  setManifest(els.localInstallBtn, manifestFor(board, localFirmwareUrl, "local"), "local");
  els.localStatus.className = "status ok";
  els.localStatus.textContent = `Ready to flash ${file.name} onto ${board.label}.`;
}

document.querySelectorAll('input[name="board"]').forEach((el) => {
  el.addEventListener("change", onSelectionChange);
});
els.version.addEventListener("change", onSelectionChange);
els.identify.addEventListener("click", () => identify(false));
els.identifyAll.addEventListener("click", () => identify(true));
els.localBin.addEventListener("change", updateLocal);

if (!("serial" in navigator)) {
  $("identify-actions").classList.add("hidden");
}

hintFromGranted();
loadReleases();
