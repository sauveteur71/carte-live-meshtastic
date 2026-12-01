'use strict';
// Flux public Atom (/flux.atom) : nouveaux nœuds vus, alertes publiques et messages des canaux déjà marqués
// publics, pour qu'une mairie, un PC de crise ou un radioclub suive l'activité du réseau sans compte, dans son
// lecteur de flux habituel. Sur le modèle de la page « Rejoindre le réseau » (adhesion.js) : rien n'est publié
// tant que l'administrateur n'a pas explicitement activé le flux et choisi ce qu'il contient.
//
// Vie privée : mêmes règles que le reste de la carte publique.
// - Nouveaux nœuds : nom, identifiant, rôle et position arrondie comme sur /api/noeuds pour un visiteur non
//   connecté (reseau.vueNoeud(n, false, …), voir reseau.js) — jamais la position exacte d'un client.
// - Alertes : uniquement celles déjà jugées publiques par alertesPubliques() dans server.js (jamais un type
//   « secteur », « équipe » ou « urgence », qui porteraient le nom et la position d'intervenants).
// - Messages : uniquement les canaux que l'administrateur choisit explicitement dans la liste des canaux
//   Meshtastic à clé par défaut (mêmes canaux que /api/public/rejoindre et la démonstration, jamais un canal
//   secondaire chiffré avec une clé propre). La liste choisie est revérifiée à chaque génération : un canal
//   qui ne serait plus « public » (clé changée) disparaît du flux sans intervention.
//
// Limite et cache : au plus « limite » entrées (50 par défaut, 100 au plus), recalculé au plus une fois par
// minute et partagé entre tous les lecteurs de flux (un lecteur RSS reposte toutes les 15 à 60 min, mais
// plusieurs lecteurs déclenchés en même temps ne doivent pas relire la base à chaque requête).

const path = require('path');
const { ecrireSur, lireJson } = require('./fichiers');

const BROADCAST = 4294967295;
const CACHE_MS = 60000;

const esc = (t) => String(t ?? '')
  // Caractères de contrôle interdits en XML 1.0 (même échappés) : un paquet radio corrompu ou tronqué peut en
  // contenir ; mieux vaut les retirer que produire un flux invalide.
  // eslint-disable-next-line no-control-regex
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

function creerFlux({ config, stockage, reseau, alertesPubliques, canauxPublicsMt, journal = () => {} }) {
  const db = stockage.db;
  const dossier = path.dirname(config.fichierBase);
  const fichier = path.join(dossier, 'flux.json');
  const q = {
    nouveaux: db.prepare('SELECT * FROM noeuds WHERE premier_vu >= ? ORDER BY premier_vu DESC LIMIT ?'),
  };

  const defaut = () => ({ actif: false, titre: '', limite: 50, nouveauxNoeuds: true, alertes: true, canaux: [] });
  let r = defaut();
  try { r = { ...r, ...lireJson(fichier) }; } catch { /* premier lancement */ }

  function enregistrer(b) {
    const n = { ...r };
    if ('actif' in b) n.actif = !!b.actif;
    if ('titre' in b) n.titre = String(b.titre ?? '').slice(0, 200).trim();
    if ('limite' in b) n.limite = Math.min(100, Math.max(1, Math.round(Number(b.limite) || 50)));
    if ('nouveauxNoeuds' in b) n.nouveauxNoeuds = !!b.nouveauxNoeuds;
    if ('alertes' in b) n.alertes = !!b.alertes;
    if ('canaux' in b) {
      if (!Array.isArray(b.canaux)) throw new Error('Canaux : liste attendue');
      n.canaux = [...new Set(b.canaux.map((c) => String(c).slice(0, 40).trim()).filter(Boolean))].slice(0, 20);
    }
    r = n;
    ecrireSur(fichier, JSON.stringify(r, null, 1), { mode: 0o600 });
    journal('Flux Atom public mis à jour', r.actif ? '(publié)' : '(masqué)');
    return r;
  }

  const z = () => config.zone;
  const dansZone = (n) => { const zz = z(); return !zz || n.lat == null || (n.lat >= zz[0] && n.lat <= zz[2] && n.lon >= zz[1] && n.lon <= zz[3]); };

  // Nouveaux nœuds vus récemment (30 jours au plus), dans la zone de la carte, vus par un visiteur non connecté :
  // nom, rôle et position arrondie comme sur la carte publique, jamais plus.
  function entreesNoeuds(adressePage, maintenant) {
    if (!r.nouveauxNoeuds) return [];
    const depuis = maintenant - 30 * 86400000;
    const l = [];
    for (const n of q.nouveaux.all(depuis, Math.max(r.limite * 3, 60))) {
      if (!dansZone(n)) continue;
      const v = reseau.vueNoeud(n, false, maintenant);
      const nom = v.nomLong || v.nomCourt || v.id;
      const ou = v.lat != null ? ` (vers ${v.lat.toFixed(config.precisionPublique < 0 ? 3 : config.precisionPublique)}, ${v.lon.toFixed(config.precisionPublique < 0 ? 3 : config.precisionPublique)})` : '';
      l.push({
        id: `${adressePage}#noeud-${encodeURIComponent(v.id)}-${n.premier_vu}`,
        heure: n.premier_vu,
        titre: `Nouveau nœud vu : ${nom}`,
        contenu: `${v.roleFr || 'Rôle inconnu'}${ou}.`,
        categorie: 'nouveau-noeud',
      });
      if (l.length >= r.limite) break;
    }
    return l;
  }

  // Alertes déjà filtrées par alertesPubliques() côté serveur (jamais secteur/équipe/urgence)
  function entreesAlertes(adressePage) {
    if (!r.alertes) return [];
    const l = [];
    for (const a of alertesPubliques()) {
      l.push({
        id: `${adressePage}#alerte-${encodeURIComponent(a.cle || a.type || Math.random())}`,
        heure: a.depuis || Date.now(),
        titre: `Alerte (${a.niveau === 'critique' ? 'critique' : 'attention'}) : ${String(a.message || '').slice(0, 80)}`,
        contenu: String(a.message || ''),
        categorie: 'alerte',
      });
    }
    return l.slice(0, r.limite);
  }

  // Messages des canaux Meshtastic choisis par l'administrateur, revérifiés à chaque appel : seuls les canaux
  // encore « publics » (clé par défaut) au moment de la génération sont lus, jamais un canal retiré de la liste
  // publique entre-temps. Diffusions seulement (vers = broadcast) : la requête SQL l'impose déjà.
  function entreesMessages(adressePage) {
    if (!r.canaux.length) return [];
    const publics = new Set(canauxPublicsMt());
    const l = [];
    for (const canal of r.canaux) {
      if (!publics.has(canal)) continue;
      for (const m of stockage.q.messagesCanal.all(canal, r.limite)) {
        if (m.vers !== BROADCAST || !m.texte) continue;
        const exp = stockage.q.noeud.get(m.de >>> 0);
        const nom = exp ? exp.nom_long || exp.nom_court || null : null;
        l.push({
          id: `${adressePage}#msg-${encodeURIComponent(canal)}-${m.rowid}`,
          heure: m.heure,
          titre: `Canal « ${canal} »${nom ? ' — ' + nom : ''}`,
          contenu: m.texte,
          categorie: 'message',
        });
      }
    }
    return l.slice(0, r.limite);
  }

  let cache = null;
  function generer(adressePage) {
    if (!r.actif) return null;
    const maintenant = Date.now();
    if (cache && cache.adresse === adressePage && maintenant - cache.heure < CACHE_MS) return cache.xml;
    const entrees = [...entreesNoeuds(adressePage, maintenant), ...entreesAlertes(adressePage), ...entreesMessages(adressePage)]
      .sort((a, b) => b.heure - a.heure)
      .slice(0, r.limite);
    const titre = r.titre || config.carte.titre || 'Carte live';
    const maj = entrees.length ? new Date(Math.max(...entrees.map((e) => e.heure))).toISOString() : new Date(maintenant).toISOString();
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n`
      + `<feed xmlns="http://www.w3.org/2005/Atom">\n`
      + `<id>${esc(adressePage)}</id>\n`
      + `<title>${esc(titre)}</title>\n`
      + `<updated>${maj}</updated>\n`
      + `<link rel="self" href="${esc(adressePage)}/flux.atom" type="application/atom+xml"/>\n`
      + `<link rel="alternate" href="${esc(adressePage)}/publique" type="text/html"/>\n`
      + entrees.map((e) => `<entry>\n`
        + `<id>${esc(e.id)}</id>\n`
        + `<title>${esc(e.titre)}</title>\n`
        + `<updated>${new Date(e.heure).toISOString()}</updated>\n`
        + `<category term="${esc(e.categorie)}"/>\n`
        + `<link rel="alternate" href="${esc(adressePage)}/publique"/>\n`
        + `<content type="text">${esc(e.contenu)}</content>\n`
        + `</entry>\n`).join('')
      + `</feed>\n`;
    cache = { adresse: adressePage, heure: maintenant, xml };
    return xml;
  }

  return { lire: () => ({ ...r }), enregistrer, actif: () => !!r.actif, generer };
}

module.exports = { creerFlux };
