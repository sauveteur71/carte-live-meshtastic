# Radio routes

A **radio route** declares an ordered chain of nodes meant to relay each other (e.g. crisis command post → relay A → relay B → a town hall). The map evaluates every **segment** (a pair of consecutive nodes) every 15 minutes from the **radio links actually measured** (the same data as the *Network* tab: RF/neighbor/traceroute links), and keeps a day-by-day history. Goal: **prove that a declared backup link actually holds over time**, not just at the moment you test it once.

*Tools › 🛤️ Radio routes* (managers and administrators), or Ctrl+K.

## Declare a route (administrator)
1. *🛤️ Radio routes › New route*.
2. **Name** (e.g. "Command post → Mézenc → Vorey town hall"), optional description.
3. **Nodes, in relay order**: Meshtastic identifiers (`!a1b2c3d4`), comma-separated, **in the real order of the chain**. At least two nodes (one segment), twenty at most.
4. **Create the route**. The map evaluates every segment right away.

## How a segment is evaluated
For each pair of consecutive nodes, the map looks for the **most recent link** between them, in either direction, across every source (direct RF reception, announced neighborhood, traceroute):
- **🟢 green**: a link was seen less than **26 hours** ago (a bit more than a day, so a slightly late evaluation doesn't wrongly flip the state);
- **🟠 orange**: seen between 26 and **72 hours** ago;
- **🔴 red**: beyond 72 hours, or if the two nodes have **never talked to each other directly**.

A route's overall state is its **worst segment**. A silent node, a purged link (beyond the map's normal radio retention) or a restart in the middle of an evaluation all naturally fall back to red, and never stop the evaluation of other routes.

## History
Each segment shows **one square per day** (about two months of history), like a contribution graph: green, orange or red for the state recorded that day, grey if the map doesn't have history for that date yet (route created since, or database restarted). The history is kept **indefinitely** (like the network's general history): it only grows by a handful of rows per route and per day.

## Edit or delete (administrator)
- **Edit**: name, description or node list (inside the expanded route, *Edit*). Changing the node list doesn't touch the history of segments that already existed (same index); a segment that no longer exists keeps its history in the database (not shown) until the route is deleted.
- **Delete**: the route and all its history are erased. Confirmation is asked.
- A **renumbered** node (firmware 2.8 upgrade, number recalculated from its public key) stays in its routes under its new number, just like for teams.

## Rights and backups
- **Read** (list, history): any manager, like alert sectors.
- **Create, edit, delete**: administrator only (a route can cross several sectors: it isn't one manager's sole responsibility).
- The **declaration** of routes (name, nodes) is backed up with the map's settings (file `itineraires.json`, like teams). The **day-by-day history** lives in the main database (like the network's general history and links): restoring a backup loses past history but builds a new one from that point on.
