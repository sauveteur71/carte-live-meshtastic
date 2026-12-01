# Remote programming (Meshtastic)

The map reads and changes node configuration **over LoRa**, with the encrypted administration (PKI) of firmware 2.5 and later.

## Preparing the nodes
On each node to administer, add the **public key of the map's node** in *Security › Admin key*. The key is shown in the *Program* tab. **🔑 Admin keys** shows, relay by relay, the authorised nodes and what remains to be done on site.

## Reading
- **Targeted read**: tick only what you want to check (role and rebroadcast, LoRa, channels, position, name, hardware, telemetry, neighbor info, security, traffic management). Each item is a radio request (10 to 60 s depending on distance).
- **Read all**: about fifteen requests. An interrupted read **resumes** where it stopped.

## Changing
- **Settings editor**: name, role, rebroadcast, LoRa, position, channels, telemetry, traffic management (2.8), signing policy (2.8.1). Sent in a single transaction, then read back to check.
- **Templates** (*📋 Templates*): high-point relay, gap-filler relay, rooftop base, mobile, fixed client, and your own templates; YAML export and import (`meshtastic --export-config`).
- **Favorites between relays** (*⭐*, firmware 2.7.11 and later): a packet relayed between favorite routers no longer uses a hop.
- **Role advisor** (*Statistics › Maintenance*) with the “Switch to…” button.
- **Compliance check**: compare all your nodes with a reference, also every night.
- Safeguards for the **primary channel**: refused if the frequency depends on its name (you would lose contact).

## Reliable sending
- Each request is sent **up to 3 times**, with a delay suited to the distance (≈ 50 s at 1 hop, 65 s at 2 hops). The last attempt goes out with one more hop.
- A **late** answer to a previous attempt is accepted.
- **Retry**: “Retry on failure” box in the forms, or **🔁 Retry for 2 h** button on a finished operation. Failed nodes are retried **every 10 min for 2 h**, useful for a mobile or a distant relay. Real refusals (key not authorised) are not retried.
- Each node shows the **time** of its success or failure.


## Recent operations: what was sent
Every finished operation keeps the **record of what was sent to the node**, setting by setting, with units:

```
Settings change                  07:31:34 · F4GLD · retries finished
Node sheet: every 3 h
  · measured over 24 h: every 6 min
Telemetry: every 30 min
  · measured over 24 h: every 4 min
43BouchetLM8RoN                                        succeeded at 07:40:06
```

- The **previous value** is shown when it is really known:
  - “before: every 15 min (read 20 min ago)”: value **read from the node** before the send, with the age of that reading;
  - “measured over 24 h: every 4 min”: interval **measured on the traffic** (fix started from *🚦 Traffic control*). It is a measurement, not the setting stored in the node.
  - With neither a reading nor a measurement, only the sent value is shown: nothing is guessed.
- **Keys are never shown**: a changed channel shows “key sent (not shown)”. Same for admin keys, passwords and tokens.
- A long summary (several sections, several channels) shows the first lines and folds the rest under “and N other settings”: nothing is removed.

## Understanding a failure
| Message | Cause |
|---|---|
| node's key missing from admin keys | the node **refused**: add the key on site |
| radio link too weak or node busy (it has already accepted this node) | a **radio** problem, not a key one: try again, retry or bring the node closer |
| node out of range, or key missing, or firmware < 2.5 | no answer, and the map can't tell why |
| no ack after re-transmissions | the message never reached the node |

## Firmware
- New version flagged; **Wi-Fi update** of ESP32 nodes (2.7.18 and later) reachable by IP.
- **🆕 Firmware 2.8**: renumbered nodes spotted by their public key (history merge), duplicate keys (cloned configurations), position and telemetry off by default on public channels, 2.8.0 withdrawn. Meshtastic advises staying on 2.7 on relays while 2.8 is in alpha.

## Provisioning a node
**Program › 🧰 Provision a node** (administrator): prepare a **brand new Meshtastic node**, to hand out or for yourself, with no need to know Meshtastic.

1. Plug the node in by **USB on the computer running the map** (not a remote PC: see the limit below).
2. Choose its port from the list.
3. Click **Program this node**. The map then does everything on its own:
   - **Detects** the node and its current firmware version;
   - **Updates the firmware**, if a newer version is published: the built-in official flasher (Tools menu) opens in another tab — a browser can only talk to one program at a time over USB, and the page says so instead of hiding it. Once the node is reflashed, unplug it, plug it back in, and return to this page (**↻ Recheck firmware** button);
   - **Settings template**: pick one from the list (📋 Templates), **"Fixed client"** is preselected;
   - **Base network settings**, added automatically whatever template is chosen: region, preset and primary channel (the same values as `CANAUX` / `RESEAU_PRESET` in the map's `.env`), with position **not published** on that channel (like team channels);
   - **Sent in a single transaction, then read back to check**, exactly like a remote node (same `administration.modifier` function) — the "what was sent" summary is shown at the end.
4. A clear message states the result: *"Node ready: preset LongFast, channel "XYZ", region EU_868. It can be unplugged and handed out."*, or the failure with its cause (node unplugged, write refused…).

### Why it's fast and needs no admin key
A node plugged in by USB on the map's own machine becomes, for the duration of the provisioning, its **local node** (same mechanism as *Connect a node › 🖥️ Server USB*). Programming it therefore goes through the **same code path** as a remote node over LoRa (`administration.lire` / `administration.modifier`), just faster: direct physical access, a single attempt instead of three, no radio admin key to set beforehand. The map's previous main node (if there was one) is **reconnected automatically** once the provisioning is finished (the "Unplug" button, or at the end of the operation).

### Limits of this first version
- **Meshtastic only**, not MeshCore (use *Connect a node* for a MeshCore companion).
- **Only the PC running the map**: a node plugged into another computer (Gaulix agent) is not handled by this screen yet.
- **One node at a time.**
- If the map's usual node (a permanent relay) was plugged into that same port, it is **temporarily replaced**: the network is not monitored during the provisioning, then everything resumes as before.
