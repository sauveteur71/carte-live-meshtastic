'use strict';
// Capteurs des nœuds MeshCore (télémétrie Cayenne LPP : tension, température, humidité, pression, courant…).
// - relevé périodique, intervalle réglable nœud par nœud (tâche « télémétrie » de l'administration) ;
// - historique de chaque mesure pour les courbes ;
// - libellé personnalisable de chaque mesure (« Batterie », « Abri », au lieu de « tension 1 »).

const fs = require('fs');
const { ecrireSur, lireJson } = require('../fichiers');
const path = require('path');

const INTERVALLES = [0, 15, 30, 60, 180, 360, 720, 1440]; // minutes, 0 = jamais
// Une tâche « télémétrie » qui n'est pas terminée au bout de ce délai est considérée perdue : ses nœuds sont
// redemandés au lieu d'attendre une fin qui ne viendra peut-être jamais (le relevé se rétablit tout seul).
// Dérivé du plafond par nœud réglé dans Module MeshCore : un lot compte 10 nœuds au plus, plus 20 min de marge,
// jamais moins d'une demi-heure. Pas de réglage de plus à l'écran pour ça : il suit le premier tout seul.
const plafondTacheMs = (config) => Math.max(30 * 60000, (10 * Math.min(30, Math.max(1, Number((config.meshcore || {}).plafondReleveMin) || 4)) + 20) * 60000);
// Demande restée sans réponse : nouvelle tentative au bout de 15 min, deux fois au plus. Sans cela, une seule
// tentative perdue coûtait un intervalle entier (3 h de trou pour un relevé toutes les 3 h).
const RELANCE_MS = 15 * 60000;
const RELANCES_MAX = 2;

function creerCapteursMc({ db, config, adminMc, companion, journal }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mc_capteurs (cle TEXT, heure INTEGER, mesure TEXT, valeur REAL, unite TEXT);
    CREATE INDEX IF NOT EXISTS idx_mc_capteurs ON mc_capteurs(cle, heure);
  `);
  const q = {
    inserer: db.prepare('INSERT INTO mc_capteurs (cle, heure, mesure, valeur, unite) VALUES (?, ?, ?, ?, ?)'),
    serie: db.prepare('SELECT heure, mesure, valeur, unite FROM mc_capteurs WHERE cle = ? AND heure >= ? ORDER BY heure'),
    derniers: db.prepare('SELECT c.cle, c.mesure, c.valeur, c.unite, c.heure FROM mc_capteurs c JOIN (SELECT cle, mesure, MAX(heure) h FROM mc_capteurs WHERE cle = ? GROUP BY mesure) d ON d.cle = c.cle AND d.mesure = c.mesure AND d.h = c.heure'),
    purger: db.prepare('DELETE FROM mc_capteurs WHERE heure < ?'),
    effacerTout: db.prepare('DELETE FROM mc_capteurs WHERE cle = ?'),
    effacerMesure: db.prepare('DELETE FROM mc_capteurs WHERE cle = ? AND mesure = ?'),
    effacerAvant: db.prepare('DELETE FROM mc_capteurs WHERE cle = ? AND heure < ?'),
  };
  const fichier = path.join(path.dirname(config.fichierBase), 'meshcore-capteurs.json');
  const demarrage = Date.now(); // repère pour l'alerte de retard d'un nœud jamais relevé
  let reglages = {}; // cle -> { intervalleMin, libelles: { 'temperature:2': 'Abri' }, seuils: { 'tension:1': { min: 3.4 } }, dernier, nom }
  try { reglages = lireJson(fichier) || {}; } catch { /* aucun */ }
  const sauver = () => { try { ecrireSur(fichier, JSON.stringify(reglages)); } catch { /* lecture seule */ } };

  // Une mesure LPP = type + canal ; seules les valeurs numériques font une courbe (GPS, accéléromètre : ignorés)
  function noter(cle, mesures) {
    const h = Date.now();
    let n = 0;
    for (const m of mesures || []) {
      if (typeof m.valeur !== 'number' || !Number.isFinite(m.valeur)) continue;
      q.inserer.run(cle, h, `${m.type}:${m.canal}`, m.valeur, m.unite || '');
      n++;
    }
    reglages[cle] = { ...(reglages[cle] || {}), dernier: h, relances: 0 };
    sauver();
    return n;
  }

  function lire(cle, jours = 7) {
    const r = reglages[cle] || {};
    const series = new Map();
    for (const p of q.serie.all(cle, Date.now() - jours * 86400000)) {
      if (!series.has(p.mesure)) series.set(p.mesure, { mesure: p.mesure, unite: p.unite, points: [] });
      series.get(p.mesure).points.push([p.heure, p.valeur]);
    }
    // Puissance calculée (tension × courant, même canal, même relevé) quand le capteur ne la donne pas lui-même,
    // ou quand sa valeur s'écarte nettement du calcul (comme le fait l'appli MeshCore)
    for (const [k, t] of series) {
      if (!k.startsWith('tension:')) continue;
      const canal = k.split(':')[1], c = series.get('courant:' + canal);
      if (!c) continue;
      const parHeure = new Map(c.points.map(([h, v]) => [h, v]));
      const points = t.points.filter(([h]) => parHeure.has(h)).map(([h, v]) => [h, Math.round(v * parHeure.get(h) * 1000) / 1000]);
      if (!points.length) continue;
      const donnee = series.get('puissance:' + canal);
      const ecart = donnee && donnee.points.length && Math.abs(donnee.points[donnee.points.length - 1][1] - points[points.length - 1][1]) > Math.max(0.5, 0.1 * Math.abs(points[points.length - 1][1]));
      if (!donnee || ecart) series.set('puissance_calculee:' + canal, { mesure: 'puissance_calculee:' + canal, unite: 'W', calculee: true, points });
    }
    return { intervalleMin: r.intervalleMin || 0, libelles: r.libelles || {}, seuils: r.seuils || {}, masquees: r.masquees || [], dernier: r.dernier || null, intervalles: INTERVALLES, series: [...series.values()] };
  }

  function regler(cle, { intervalleMin, libelles, seuils, masquees, nom } = {}) {
    const r = reglages[cle] || {};
    if (intervalleMin !== undefined) {
      const v = Number(intervalleMin);
      if (!INTERVALLES.includes(v)) throw new Error('intervalle invalide');
      if (v > 0 && !(r.intervalleMin > 0)) r.debutAuto = Date.now(); // point de départ pour l'alerte de retard
      r.intervalleMin = v;
    }
    if (libelles && typeof libelles === 'object') {
      r.libelles = { ...(r.libelles || {}) };
      for (const [k, v] of Object.entries(libelles)) {
        if (!/^[a-z_]+:\d{1,3}$/.test(k)) continue;
        const t = String(v || '').trim().slice(0, 40);
        if (t) r.libelles[k] = t; else delete r.libelles[k];
      }
    }
    // Seuils d'alerte d'une mesure : minimum et/ou maximum (vide = pas de seuil)
    if (seuils && typeof seuils === 'object') {
      r.seuils = { ...(r.seuils || {}) };
      for (const [k, v] of Object.entries(seuils)) {
        if (!/^[a-z_]+:\d{1,3}$/.test(k)) continue;
        const num = (x) => (x === '' || x == null || !Number.isFinite(Number(x)) ? null : Number(x));
        const mn = num(v && v.min), mx = num(v && v.max);
        if (mn == null && mx == null) delete r.seuils[k]; else r.seuils[k] = { min: mn, max: mx };
      }
    }
    // Mesures masquées (non pertinentes : tension 0 V d'une voie non câblée…) : { 'tension:4': true | false }
    if (masquees && typeof masquees === 'object') {
      const l = new Set(r.masquees || []);
      for (const [k, v] of Object.entries(masquees)) { if (!/^[a-z_]+:\d{1,3}$/.test(k)) continue; if (v) l.add(k); else l.delete(k); }
      r.masquees = [...l].slice(0, 60);
    }
    if (typeof nom === 'string' && nom) r.nom = nom.slice(0, 40);
    reglages[cle] = r;
    sauver();
    return lire(cle, 1);
  }

  // Remise à zéro (capteur renommé ou recâblé, canaux LPP qui ont changé de sens) :
  // historique : 'tout' | 'avant' (relevés antérieurs à `avant`) | null ; reglages : libellés, seuils et masquage effacés
  // (l'intervalle de relevé est gardé) ; mesure : une seule mesure (historique + son libellé, seuil, masquage)
  function reinitialiser(cle, { historique = null, avant = null, reglages: aussiReglages = false, mesure = null } = {}) {
    const r = reglages[cle] || {};
    let lignes = 0;
    if (mesure) {
      if (!/^[a-z_]+:\d{1,3}$/.test(mesure)) throw new Error('mesure invalide');
      lignes = q.effacerMesure.run(cle, mesure).changes;
      if (r.libelles) delete r.libelles[mesure];
      if (r.seuils) delete r.seuils[mesure];
      if (r.masquees) r.masquees = r.masquees.filter((m) => m !== mesure);
    } else {
      if (historique === 'tout') lignes = q.effacerTout.run(cle).changes;
      else if (historique === 'avant') {
        const t = Number(avant);
        if (!Number.isFinite(t) || t <= 0) throw new Error('date invalide');
        lignes = q.effacerAvant.run(cle, t).changes;
      }
      if (aussiReglages) { delete r.libelles; delete r.seuils; delete r.masquees; }
      if (!historique && !aussiReglages) throw new Error('rien à réinitialiser');
    }
    reglages[cle] = r;
    sauver();
    journal(`capteurs ${cle.slice(0, 8)} : ${mesure ? 'mesure ' + mesure + ' effacée' : 'réinitialisés'} (${lignes} relevé(s) supprimé(s)${aussiReglages ? ', libellés et seuils effacés' : ''})`);
    return { lignes, ...lire(cle, 1) };
  }

  // Relevés périodiques : une tâche « télémétrie » à la fois, quand le companion est prêt
  const tachesPerdues = new Set(); // signalées une seule fois au journal
  const minut = setInterval(() => {
    try {
      if (!companion.etat().pret) return;
      const maintenant = Date.now();
      // Les nœuds d'une tâche en cours ne sont pas redemandés — sauf si cette tâche traîne depuis plus que le
      // plafond : une tâche qui ne se termine jamais arrêtait les relevés automatiques définitivement, en silence.
      const taches = adminMc.taches().filter((t) => !t.fin && t.type === 'telemetrie');
      const plafond = plafondTacheMs(config);
      const perdue = (t) => maintenant - (t.debut || t.creee || maintenant) > plafond;
      const enCours = new Set(taches.filter((t) => !perdue(t)).flatMap((t) => t.cles));
      for (const t of taches) {
        if (!perdue(t) || tachesPerdues.has(t.id)) continue;
        tachesPerdues.add(t.id);
        if (tachesPerdues.size > 50) tachesPerdues.delete(tachesPerdues.values().next().value);
        journal(`relevé des capteurs : tâche ${t.id} sans fin depuis plus de ${Math.round(plafond / 60000)} min, relevés relancés sans l’attendre`);
      }
      const dus = Object.entries(reglages).filter(([cle, r]) => {
        if (!(r.intervalleMin > 0) || enCours.has(cle)) return false;
        const attente = r.intervalleMin * 60000, essai = r.essai || 0, dernier = r.dernier || 0;
        // Mesure arrivée depuis la dernière demande : prochaine demande un intervalle plus tard
        if (dernier >= essai) return maintenant - dernier >= attente;
        // Demande sans réponse : deux relances rapprochées, puis on attend l'intervalle complet
        return maintenant - essai >= ((r.relances || 0) < RELANCES_MAX ? Math.min(RELANCE_MS, attente) : attente);
      }).map(([cle]) => cle);
      if (!dus.length) return;
      for (const cle of dus) {
        const r = reglages[cle];
        r.relances = (r.dernier || 0) >= (r.essai || 0) ? 0 : (r.relances || 0) + 1; // nouveau cycle ou relance
        r.essai = maintenant;
      }
      sauver();
      // Un nœud disparu de la base (purgé après des jours sans être entendu) ne doit pas bloquer les relevés des autres :
      // il est mis de côté (signalé une fois au journal) et repris tout seul s'il réapparaît
      const connus = [];
      for (const cle of dus) {
        if (!adminMc.existe || adminMc.existe(cle)) { connus.push(cle); if (reglages[cle].absent) { delete reglages[cle].absent; sauver(); } }
        else if (!reglages[cle].absent) { reglages[cle].absent = maintenant; sauver(); journal(`relevé des capteurs : nœud ${reglages[cle].nom || cle.slice(0, 8)} absent de la carte (purgé ?), relevé suspendu jusqu’à sa réapparition`); }
      }
      for (let k = 0; k < connus.length; k += 10) {
        const lot = connus.slice(k, k + 10);
        try { adminMc.lancer('telemetrie', lot, {}, 'capteurs (relevé automatique)'); } catch (e) {
          // Lot refusé : chaque nœud est tenté seul, pour qu'un nœud en défaut ne prive pas les autres de relevé
          journal('relevé des capteurs :', e.message, '— nœuds relancés un par un');
          for (const cle of lot) { try { adminMc.lancer('telemetrie', [cle], {}, 'capteurs (relevé automatique)'); } catch (e2) { journal(`relevé des capteurs ${cle.slice(0, 8)} :`, e2.message); } }
        }
      }
    } catch (e) { journal('relevé des capteurs :', e.message); }
  }, 60000);
  // Historique gardé 90 jours
  const purge = setInterval(() => { try { q.purger.run(Date.now() - 90 * 86400000); } catch { /* ignoré */ } }, 6 * 3600000);

  // Alertes : dernière valeur d'une mesure hors des seuils réglés (valeur de moins de 48 h)
  const LIB = { tension: 'tension', temperature: 'température', humidite: 'humidité', pression: 'pression', courant: 'courant', pourcentage: 'charge', luminosite: 'luminosité' };
  function alertes(nomDe = () => null) {
    const l = [];
    // Relevés automatiques en retard : rien de reçu depuis 3 intervalles (2 h au moins). Signale toutes les causes
    // (companion déconnecté, mot de passe refusé, nœud hors de portée ou disparu) au lieu de les laisser au seul journal
    const t = Date.now();
    for (const [cle, r] of Object.entries(reglages)) {
      if (!(r.intervalleMin > 0)) continue;
      const attendu = Math.max(3 * r.intervalleMin, 120) * 60000;
      const depuis = r.dernier || r.debutAuto || demarrage; // réglage d'avant `debutAuto` : repère = démarrage de la carte
      if (t - depuis < attendu) continue;
      const nom = nomDe(cle) || r.nom || cle.slice(0, 8);
      const h = new Date(depuis).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      l.push({ cle: `mc-capteur-retard:${cle}`, noeud: cle, type: 'releve', niveau: 'attention', nom, depuis: depuis + attendu,
        message: r.absent ? `${nom} : relevés automatiques suspendus, le nœud n’est plus sur la carte (purgé ?)`
          : `${nom} : aucun relevé automatique reçu depuis le ${h} (prévu toutes les ${r.intervalleMin >= 60 ? r.intervalleMin / 60 + ' h' : r.intervalleMin + ' min'}) — companion, mot de passe ou portée ?` });
    }
    for (const [cle, r] of Object.entries(reglages)) {
      if (!r.seuils || !Object.keys(r.seuils).length) continue;
      for (const d of q.derniers.all(cle)) {
        const s = r.seuils[d.mesure];
        if (!s || Date.now() - d.heure > 48 * 3600000 || (r.masquees || []).includes(d.mesure)) continue;
        const bas = s.min != null && d.valeur < s.min, haut = s.max != null && d.valeur > s.max;
        if (!bas && !haut) continue;
        const [type, canal] = d.mesure.split(':');
        const libelle = (r.libelles && r.libelles[d.mesure]) || `${LIB[type] || type}${canal !== '1' ? ' ' + canal : ''}`;
        const nom = nomDe(cle) || r.nom || cle.slice(0, 8);
        const v = String(Math.round(d.valeur * 100) / 100).replace('.', ',');
        l.push({ cle: `mc-capteur:${cle}:${d.mesure}`, noeud: cle, type: 'capteur', niveau: 'attention', nom, depuis: d.heure,
          message: `${nom} · ${libelle} : ${v} ${d.unite || ''}`.trim() + ` (${bas ? 'sous ' + String(s.min).replace('.', ',') : 'au-dessus de ' + String(s.max).replace('.', ',')} ${d.unite || ''})`.replace(' )', ')') });
      }
    }
    return l;
  }
  // Export CSV (séparateur « ; », virgule décimale, pour un tableur français)
  function csv(cle, jours = 90) {
    const r = reglages[cle] || {};
    const lignes = ['date;heure;mesure;libellé;valeur;unité'];
    for (const p of q.serie.all(cle, Date.now() - jours * 86400000)) {
      const d = new Date(p.heure);
      const jour = d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }), h = d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' });
      const lib = String((r.libelles && r.libelles[p.mesure]) || '').replace(/[;\r\n"]/g, ' ');
      lignes.push([jour, h, p.mesure, lib, String(p.valeur).replace('.', ','), p.unite || ''].join(';'));
    }
    return '\ufeff' + lignes.join('\r\n') + '\r\n';
  }

  // Oubli complet d'un nœud (suppression volontaire, pas une simple absence temporaire) : retire son réglage de
  // relevé automatique et son historique, pour qu'il n'alerte plus jamais « relevés automatiques suspendus ».
  // Sans cet appel, un nœud supprimé restait indéfiniment dans `reglages` (marqué `absent`) et alertait sans fin.
  function oublier(cle) {
    const existait = cle in reglages;
    if (existait) { delete reglages[cle]; sauver(); }
    try { q.effacerTout.run(cle); } catch { /* ignoré */ }
    return existait;
  }

  return { noter, lire, regler, reinitialiser, alertes, csv, oublier, arreter: () => { clearInterval(minut); clearInterval(purge); }, INTERVALLES };
}

module.exports = { creerCapteursMc };
