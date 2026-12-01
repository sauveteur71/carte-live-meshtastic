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

## Audit carried out (December 2026)

Checked across `carte-live/public/` (every HTML, CSS and JavaScript file the browser loads): no call to a font
or JavaScript-library CDN at normal usage time. The only calls to an external domain found are the ones listed
in the table above, all optional or triggered by an explicit user choice, and all degrading cleanly on failure.
