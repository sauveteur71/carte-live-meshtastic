# Reports

To report a field event (flooded road, tree on the road, accident, gathering point…) and **send it over LoRa**. For logged-in members.

## Reporting
Right-click (or long press) on the map › **🚩 Report an event here**, then:
- a **category** (Roads, Crisis, First aid, Weather, Status, Fire brigade, ADRASEC) and a **type**: they are the same as **GerMaCrise / Bipper** (F4EED), with the same emoji and icon;
- a title, details (140 characters) and a **duration** (2 h to 7 days);
- **Meshtastic**: the node's channels to send on. By default **Fr_Balise** and **Alerte**, like GerMaCrise; the map then remembers your last choice;
- **MeshCore**: a companion channel, if the companion is linked.

## Section or area
**Shape**: *A point* (default), *A section* (flooded road between two or more points) or *An area* (perimeter). For a section or an area, tap the map to place the next points (“Remove the last one” to correct). The drawing shows in red on the map and on the public map. Over LoRa, the waypoint stays at the first point; a section's text message also gives its end point.

## Towards an alert sector
An active report's card offers an administrator **🗺️ Create a sector**: pre-fills an [[alert sector|Secteurs-et-mode-urgence]] on that point (the area is reused as is if the report is one, otherwise a circle with a radius you choose). The other way round, a sector's card offers **📡 Publish as a waypoint**, which sends it here as an area report (a circle approximated by a 24-sided polygon). Details on the *[[Alert sectors|Secteurs-et-mode-urgence]]* page.

## Bipper / GerMaCrise alerts
*Tools › 🚩 Reports*, **📟 Bipper alerts** block (managers): type (alert, rescue, watch, info), channel (default **Alerte**), text and targeted entities. The map sends `#alerte N text #entity` with an increasing number, in the format of Bipper pagers and GerMaCrise (F4EED). The pagers' **read receipts** (`Pager ACK alerte #N …`) show under the alert, with the node's name. **✅ Close** sends `#fin N`.

## What goes out over LoRa
- **Meshtastic**: a **waypoint** (port 8) on each ticked channel, 500 ms apart, alert priority, no ack (like GerMaCrise). It appears on the Meshtastic apps' map with its icon and disappears at the end of the chosen duration, and on Bipper / GerMaCrise. Optionally (ticked by default), a **text message** on the same channels: `🌊 Flooded road: RD 103… · 45.07401,3.90015 · F4GLD`.
- **MeshCore**: the same text message on the chosen channel (cut at 140 bytes).
- The status of each send (✔ sent, ⚠ failed and why) is shown on the report.

## On the map
Active reports have a red marker with their icon. A click: details, author, time, send status, and
- **✅ Done**: an end message goes out on the same channels and the waypoint is removed from the apps;
- **↻ Resend**: sends the report again (for example after linking the node).

*Tools › 🚩 Reports* lists active reports and those of the last 7 days.

## Without network
No connection when reporting (dead zone, network down): the report is **kept on the device** (dotted orange marker), then **sent by itself** when the network is back, with the time it was made. *Retry now* forces sending. The last known list of reports stays shown offline. With *Tools › Field mode*, the area's map tiles can also be prepared in advance.

## Public map and log book
- **Current** reports also show on the **public map** (`/publique`), read only: type, title, details and time, without the author.
- **📋 Log book** (*Tools › Reports*): printable page (PDF) of the last 7 days' reports, with time, position, author, broadcast and end.

## Received waypoints
Waypoints captured by the map (MQTT or node), sent by a Bipper, GerMaCrise or the Meshtastic app, also become reports (📻 received over radio), with their author. Those without a duration stay shown for 24 h; “Done” only removes them from the map.

## Official alerts
A banner at the top of the map (🟡 / 🟠 / 🔴) shows the alerts in progress; a click opens the details (*Tools › 🚩 Reports*, **🌦️ Official alerts** block).
- **Météo-France warnings** (thunderstorms, wind, rain-flood, floods, snow, heatwave…) for the map's department, and its neighbours if wanted. They are read every 10 minutes from the public MeteoAlarm feed (no key needed).
- **Vigipirate**: the level (Vigilance, Heightened security – attack risk, Terrorist attack emergency) is set by hand by a manager, as there is no machine-readable official feed. It can be announced over LoRa.
- **FR-Alert**: the message received on a phone is copied into the map to be **relayed over LoRa** to teams without mobile network. FR-Alert has no reliable public feed.

**Automatic broadcast** (administrator, *Broadcast settings*): new warnings from the chosen level (orange by default) go out as a text message on the given channels (`Alerte` by default), once per warning.

### Sending a warning on demand
A manager can send a current warning over the air right away, even without automatic broadcasting: in *🌦️ Official alerts*, pick the **MeshCore** channel (the companion's channels) and/or the **Meshtastic** channels (the node's channels), then the **📡 Send** button of the warning. The text is the same as the automatic broadcast, e.g. “🟠 Vigilance orange vent violent · Haute-Loire · du jeu. 12 18:00 au ven. 13 23:00 (Météo-France)”.

## Displayed features
The administrator can hide, for every user of the map, **reports** (with their layer and “Report an event here”), **Vigipirate**, **FR-Alert**, the **incident log** **Bipper / GerMaCrise alerts** and **active fires**: *Settings › 👁️ Displayed features*. Météo-France warnings always stay visible; the 🚩 Reports button then becomes 🌦️ Weather warnings. Starting value possible in the `.env`: `FONCTIONS_MASQUEES=signalements,vigipirate,fr-alert,main-courante,bipper` (add `feux` to hide active fires too).

## Active fires (satellite)
Every 30 min the map reads the fire hotspots detected by **NASA FIRMS** satellites (VIIRS and MODIS), with no key or sign-up, over mainland France and Corsica:
- **Layers › Active fires**: hotspots from the last 24 h, red under 3 h, orange under 12 h, brown beyond; size follows fire power. A click gives the time, satellite, confidence, power and **DFCI square**;
- **alert** in the Network tab for any hotspot from the last 12 hours in the map's zone (except low confidence), grouped by 2 km DFCI square; a click centres the map on it;
- **📡 Send** (manager) in the official alerts, *🔥 Active fires* section, on the same Meshtastic and MeshCore channels as weather warnings.

**Meteosat** (optional): the geostationary satellite sees Europe every 15 min, so a fire start much earlier than FIRMS, but with a pixel of about 4 km. These hotspots are drawn as a **2 km dashed circle** (approximate position). A free LSA SAF (EUMETSAT) account is needed: sign up at https://mokey.lsasvcs.ipma.pt/auth/signup, then `LSASAF_UTILISATEUR` and `LSASAF_MOT_DE_PASSE` in the `.env`. *Diagnostic* shows whether reading works.

**Wind**: a hotspot's card gives the 10 m wind on site (Open-Meteo, Météo-France models): speed, gusts, where it comes from and **where it pushes the fire**.

A satellite hotspot **is not an official alert**: it arrives 1 to 3 h late and can be a false detection (agricultural burning, flare, hot roof). Can be hidden in *Settings › 👁️ Displayed features*.
