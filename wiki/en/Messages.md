# Messages

## Sending
**Messages** tab (administrator, radio node linked):
- choose a **channel**, or **✉️ Direct message… (choose a node)**: search by name, short name or `!id`, recent nodes first;
- **recent contacts** are offered directly in the list;
- clicking a received message prepares the reply on the right channel (or directly to its author).
- clicking the **author's name** (or the recipient's) opens a small menu: **📇 Node card**, **✉️ Direct message**, **📍 Show on the map**. On a MeshCore channel, where only the name is known, the map finds the node when only one has that name;
- **⚡ Quick message**: ready-made texts (RAS, Bien reçu, En route, Sur place…) added in one click; “✏️ Edit the list…” to set your own (kept in this browser);
- **@mention**: type `@` then the start of a name, pick from the list or complete with Tab;
- **draft**: a started message is kept per channel, even after reloading the page;
- in received messages, **coordinates** (“45.0431, 3.8853”) or a **DFCI square** are clickable and centre the map on them.

## Knowing whether the message got through
Under each message sent from the map:

| Shown | Meaning |
|---|---|
| ✓✓ Received by X | direct message: the recipient sent back an ack |
| ✓ Relayed by a neighbour | the node heard a neighbour re-transmit the message: it went out |
| ✗ no neighbour relayed | nobody picked it up after 3 transmissions |
| ⚠ No ack received | nothing came back |

Under **every** message: **📡 Heard by N receivers**, with for each one the gateway, direct or the hop count, the SNR and the last relay. A click opens the route on the map.

Under a relayed MeshCore channel message, the hop count is followed by the path's **hash size** (“2 sauts · 2 o”, i.e. 2 bytes).

**Limits**: a node without an MQTT gateway that receives your message leaves no trace. On private channels, only gateways with uplink to MQTT on that channel report it. A channel message has no read receipt: to check that a specific contact hears you, send them a **direct message**.

## Unread, sounds and alerts
- **Counter** on the *Messages* tab (red if there is a direct message) and on the *MeshCore* tab.
- **Channel bar** at the top of the messages: one pill per channel, marked **MT** (Meshtastic) or **MC** (MeshCore). A channel that received messages moves **to the front**, in colour, with the **number waiting** (in yellow) and the time of the last message; it pulses for a few seconds when a message arrives. Direct messages are in red. Clicking a pill opens that channel, even if it belongs to the other network.
- In the list, each message carries its **channel name in colour** (the same colour as its pill), and messages that arrived since the last read are **highlighted** with a “NEW” label for 3 minutes.
- **🔔 Sounds**: tick the channels that should ring, each with its own note (▶ button to listen).
- **Direct message received** by the map's node: three notes, a “Read / OK” box and a Windows or phone **notification** when the tab is in the background (to allow once).

Sound only works after a first click in the page (browser rule). These settings belong to each browser.

## Region label (MeshCore)
Each MeshCore message sent in flood mode can carry a **region** (for example `fr-ara`). A repeater only relays it if this region is in its region tree (`region def …`). A message **without region** is only relayed by repeaters that accept it (`flood.max.unscoped`).

In the message list, a label shows it:
- **🏷 fr-ara**: the region carried by the message;
- **no region**: flood without label;
- **🏷 region?**: a region the map doesn't know. Add its name to `MESHCORE_REGIONS` in the `.env` (comma-separated).

For your own messages, it is first the companion's sending region (*MeshCore › Companion › Region*), then the one actually seen when a repeater sends the message back. The map recognises `eu`, `europe`, `fr`, French regions (`fr-ara`, `fr-bfc`…) and departments (`fr-43`, `fr-38`…), as well as a few neighbouring countries (`ch`, `it`…). A packet's details (*Packets*) show it too.

## Shared position
A message containing `meshand: 45.04312,3.88512` (the MeshAnd app format), `geo:45.04312,3.88512` or `📍 45.04312,3.88512` becomes a **📍 pin** on the map. In the message list, the “📍 View on the map” button centres the map on the position. The pin gives the route, the coverage from this point and a button to remove it. Positions received less than 12 h ago are pinned automatically.

To send one:
- **📍 Attach the map centre**, under the input area (Meshtastic and MeshCore);
- or **right-click on the map › 📍 Share this point in a message**.

## Searching in messages
The **“Search a word, a name or a callsign…”** field at the top of the *Messages* tab searches the Meshtastic and MeshCore messages kept by the map:
- **in the text**: case and accents ignored (“reseau” finds “Réseau”), start of a word is enough (“chap” finds “chapeau”); several words = all present;
- **by sender or recipient** (direct messages): long name, short name, `!xxxxxxxx` id or number; MeshCore: name carried by the message and start of the public key. A renamed node is found under its **current name**.

Results go from newest to oldest, with the term highlighted and why it matched (text, sender, recipient); **Older…** loads more. A click opens the message in its place in its channel (or its route if it is older than the history shown). Enter searches at once, Esc clears.

Same permissions as reading messages: logged-in members; in the demo, public channels only, never direct messages. The index is built at the first start after the update (a few seconds on a large database) and follows the retention purge: a deleted message also disappears from the search.

## Choosing what is shown
A **single *Channel* menu** at the top of the tab is used to read and write: the chosen channel is the one whose messages you see and the one the typed message goes to. **✉️ My direct messages** shows the recipient choice. **All channels** and **Relayed by the bridge** are read only, like a channel the map's node doesn't have. Replying to a message selects its channel. Same behaviour in MeshCore › Messages, with the companion's channels.

The *Channel* menu also lists the other network's channels (**MeshCore** group in Meshtastic messages, **Meshtastic** group in MeshCore messages): choosing one takes you there directly.

**✉️ My direct messages** only keeps direct messages sent or received by your nodes (main node and listening nodes linked to the map), not those exchanged between other nodes.

## 📣 Beacon messages (community support in a crisis)
Built for a non-ham volunteer who doesn't know how to write a technical message: a list of short, ready-made
messages, sent on a channel with one click, no keyboard needed.

- **Messages tab, "📣 Beacon messages" block** (any signed-in account, not just an administrator): pick the
  sending channel from the menu, then click a beacon message ("🆘 Evacuation needed", "🚑 Medical help needed
  (injury)", "💧 Drinking water available", "🚧 Road blocked here", "🏠 Shelter / meeting point here", "✅ All
  clear here", "🔋 Need supplies or power"…). The message is sent right away on the chosen channel, with its
  pictogram so it can be understood without reading the text (useful across a language barrier too).
- Each button locks for 15 seconds after a send (per account): keeps a reflex double-click from flooding the
  radio channel (a send always goes out over LoRa, under the 868 MHz regulated duty cycle).
- **✏️ Manage** (manager or administrator): add your own beacon messages (text, pictogram, an "Alert" box), edit
  or remove the ones you added. Built-in beacon messages (greyed out in the list) can't be removed, so the base
  set always stays available.
- A beacon message with **"Alert"** checked is sent with the 🆘 marker in front of the text (see below): keep
  this for messages that truly call for a reaction (evacuation, medical help, danger), not an informational one.

## 🆘 Alert messages shown first
A message recognised as an alert is moved to the top of the message list and shown in an always-visible banner
at the top of the *Messages* tab, **whatever channel it came from**: an alert received on a channel you aren't
looking at shouldn't go unnoticed.

A message is recognised as an alert when any of these is true (settings under *Advanced settings*, or directly
in `alertes-messages.json`):
1. **Explicit 🆘 marker** at the very start of the message (added automatically by an "Alert" beacon message, or
   by hand with the **"🆘 Mark as alert"** box on the free-text send form, administrator);
2. **Dedicated channel**: channels already set up to broadcast official alerts (weather watch, France's
   Vigipirate… see the *Official alerts* page) count as alert channels for any message on them, not only ones
   sent by the map;
3. **Keyword as the very first word** of the message, accents and case ignored (by default: SOS, emergency,
   help, danger, evacuate, mayday — an editable list). Deliberately limited to the first word: mentioning
   "emergency" in the middle of an ordinary sentence triggers nothing.

This isn't a scientific detection, only a reasonable and adjustable criterion: a wrongly-classed message still
reads normally in its channel.

## 🔋 Node "remaining autonomy" badge
On the record of a battery-powered node (not mains-powered), a badge gives a **rough order of magnitude** of how
many days until the battery runs out, from telemetry the node already reports (battery level):
- **🔋☀️ stable autonomy**: the battery level is flat or rising over the last few days (a solar panel, if any,
  keeps up with or beats consumption): no countdown as long as recent sunlight keeps up;
- **🔋 ≈ N d of autonomy**: the level is falling on average; estimate = current battery ÷ average daily loss (a
  simple linear regression over the last 7 days of telemetry), capped at one year;
- **🔋 autonomy ?**: not enough recent readings (fewer than 4, or less than 12 h apart) to say.

The calculation doesn't model future sunlight: a node going from full sun to several foggy days will see its
badge worsen afterwards, not beforehand. It's a rough guide for a volunteer who needs to know whether a relay
will hold, not an engineer's precise measurement.
