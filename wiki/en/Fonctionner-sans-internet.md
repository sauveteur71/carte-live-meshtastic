# Working without internet

A crisis command post (town hall, association, radio club) that loses internet access — a general power or
telephone network outage — needs to keep using **its own** map, installed on its own local network. The app
should only depend on internet at install time or when updating, never for day-to-day use once it is running.
This page documents what has been checked, and what remains, by nature, a point of internet dependency.

## What never depends on internet once the map is open

- **Every JavaScript and CSS library is served by the server itself**, never from a CDN: Leaflet, MapLibre GL,
  protomaps-leaflet and D3 come from the server's own `node_modules` (`/vendor/leaflet`, `/vendor/maplibre`,
  `/vendor/protomaps-leaflet`, `/vendor/d3-*.min.js`). No page (full map, public map, Rescue, ADRASEC, Topology,
  3D relief, Join the network) ever fetches a script or stylesheet from anywhere but the map itself.
- **No downloaded font**: the map asks for the "Inter" font but never downloads it (no Google Fonts or other
  font CDN); if it isn't installed on the device, the display simply falls back to the system font, with no
  network call at all.
- **Installable app (PWA)**: `manifest.webmanifest` and the `sw.js` service worker let the map be installed as
  an app (an icon on the desktop or home screen) and reload it instantly from the second visit on, even offline,
  straight from the browser cache — page, scripts, styles, fonts, icons. Map tiles already shown (seen, or
  prepared in advance) also stay available offline.
- **A short server outage** (restart, a few seconds to a few minutes of local network trouble): the map shows
  this clearly instead of a blank page — a red "Reconnecting…" pill on the full map, a "connection to the server
  lost, reconnecting…" message on the public map — and reconnects on its own (WebSocket), without reloading the
  page; once back, the node list is resynced. This is not a goal of full offline storage: live messages and
  positions are not kept forever, only the last known view stays on screen until the network returns.

## What needs internet, by nature — and how the map copes without it

| Feature | Needs internet | Graceful degradation |
| --- | --- | --- |
| Default basemap tiles (French IGN Géoplateforme / OpenTopoMap) | Yes | **Already solved**: an offline basemap (see below) can be downloaded once, then served with no internet access at all afterwards |
| Rain radar (RainViewer), wind at a fire's seat (Open-Meteo) | Yes, optional layers turned on by request | A clear error message in that one layer; the rest of the map keeps working normally |
| Donor wall (public map) | Yes | Silently absent, no visible error, if the service can't be reached |
| Downloading relief data (IGN/Copernicus DEM), high points (Overpass/OSM), the offline basemap (Protomaps) | Yes, one-off actions requested by the administrator | The action fails with a clear message; data already downloaded stays usable |
| Links opened on purpose (HelloAsso donation, GitHub source code, MeshCore configurator, meshtastic.org, hydro.eaufrance.fr, vigicrues.gouv.fr…) | Yes, only when the link is opened | Never affects the map's own operation |

### Offline basemap (already built in)

The map already knows how to work with no online tile source at all: *Settings › Tools › "Offline basemap"*
downloads a **PMTiles** extract (an OpenStreetMap vector map, from the Protomaps project) covering the
department, its neighbours, a region, or all of France (50 MB to a few hundred MB depending on the area and
zoom). Once downloaded, this file is stored next to the database (`fonds/fond.pmtiles`) and served by the map
itself: roads, trails, rivers, forests and place names all show up with no internet access whatsoever, even
during a total outage. Only the initial download (or a later refresh) needs internet — exactly the principle a
crisis command post needs. See the *Coverage and Sites* page.

## Printable emergency sheet

If even the screens or the power go out, a paper document still works. The **"Printable emergency sheet"**
button (full map's *Tools* menu, or a link on the public map) opens a printable page (`/fiche-papier`, no login
needed) bringing together:

- the reference channel directory the administrator has published (the same source as the *Join the network*
  page and `/api/public/rejoindre`): channel link, QR code, LoRa region, recommended hop limit, MeshCore
  settings;
- the list of currently known nodes (name, role, status, last known position, last contact), under the **same
  privacy rules as the public map**: never an exact position for an individual (rounded position), never a
  message or a restricted channel.

A "Print / PDF" button (like the map's other printable pages: weekly report, incident log) saves it as a PDF or
prints it directly. The administrator can turn this feature off (the "fiche-papier" setting, like the map's
other optional features) if they'd rather not offer it.

## Backing up the project itself for survival (total outage, GitHub unreachable)

Everything above assumes the map is already running and internet is only missing **around** it. But if GitHub
itself disappeared (a long outage, a service shutting down…), someone would need to reinstall the map from
scratch, without depending on any online service. That is the job of the `exporter-sauvegarde-complete.sh`
script, at the root of the repository.

### What it does

In one command, it bundles into a single `.tar.gz` archive:
- the project's **source code**, at its current state (`git archive`, offline, no access to GitHub needed);
- the **relief and offline map tiles already downloaded** (see above), read from the data folder
  (`--donnees FOLDER`) or straight from the running Docker container (`docker cp`, without stopping the map);
- a `LISEZ-MOI.txt` file (in French, like the rest of this edition's scripts and interface) with the full,
  step-by-step offline reinstall procedure;
- optionally (`--avec-image-docker`), the already-built **Docker image**, for the architecture of the machine
  running the script (amd64 or arm64, one or the other): without it, rebuilding the image after a total outage
  needs to download the npm and Go dependencies again, so it needs internet. Including it allows a genuinely
  100% offline restart, at the cost of a heavier archive (several hundred MB).

```sh
# From the cloned repository's folder, with the map running on this machine (or another, via --conteneur):
./exporter-sauvegarde-complete.sh --avec-image-docker --sortie /mnt/usb-key/

# --help lists every option (--donnees, --conteneur, --ref, --sans-relief…)
```

It **never** picks up the database, accounts or settings (equipes.json, reglages.json, secrets…): that is the
job of the "Full backup" already built into the map (*Management › Backup*, administrator), which in turn
assumes internet stays available afterwards to re-download the relief and rebuild the image. The two backups
complement each other: keep both archives side by side on the same USB key or external drive, **away from the
server** (not only on the machine hosting the map), and replace the survival archive whenever the project or
the downloaded relief changes significantly.

### Reinstalling without internet

Full procedure in the archive's `LISEZ-MOI.txt` (and in the source code it contains, `wiki/` folder): unpack
the code, load the Docker image if one was included (`docker load`), start the stack once to create the data
volume, copy `relief-et-fonds/` into it (`docker cp`), then open the map — the setup wizard creates the
administrator account, and the separately kept "Full backup" can be offered to it to recover accounts and
settings.

### Accepted limitation: rebuilding the image without ever reaching internet

Without `--avec-image-docker`, rebuilding the image after a total outage (`docker compose build`) needs to
download dependencies (the npm registry, Go modules): so that path is not a 100% offline restart. This is a
deliberate choice, not an oversight: shipping a full copy of `node_modules` and the Go module cache in every
survival archive would make it far heavier for limited real gain (the `--avec-image-docker` option already
covers that case for whoever judges it necessary, without forcing it on everyone). Likewise, Docker itself
still needs to already be installed on the rescue machine: its own installer needs internet.

### Path considered, not built: spreading this knowledge over the mesh itself

As an absolute last resort — if internet *and* GitHub *and* the rescue USB key were all missing, but the radio
network still held together — the idea of a tiny web server embedded on a node (a MeshCore companion or a
Meshtastic module with enough room to run a little code), serving at least this written procedure on request,
was considered. It is not built in this version:
- a typical LoRa node (an ESP32 or nRF52 microcontroller, a few hundred KB of free flash) has neither the memory
  nor the throughput (LoRa: on the order of kbit/s, 10% duty cycle on the 869.4–869.65 MHz sub-band) to serve an
  archive of several tens of MB — only a very short text could realistically be sent, and even then split
  across many packets;
- the node carrying that service would itself become one more point of failure to maintain (firmware kept up
  to date, power, physical access), when the whole point is to depend on no more fragile equipment than
  necessary;
- one line on the printable emergency sheet (see above) — "if there is a total outage, look for the survival
  archive on the USB key at [agreed name/place]" — covers the same need far more reliably, with no extra code
  to maintain or to get right under crisis conditions.

Documenting this limitation clearly beats shipping a fragile mechanism that would fail on exactly the day it
was needed.

## Audit carried out (December 2026)

Checked across `carte-live/public/` (every HTML, CSS and JavaScript file the browser loads): no call to a font
or JavaScript-library CDN at normal usage time. The only calls to an external domain found are the ones listed
in the table above, all optional or triggered by an explicit user choice, and all degrading cleanly on failure.
