'use strict';
// Dossier PDF de l'étude de couverture par commune (bouton « Exporter en dossier », voir server.js et communes.js).
// Document léger construit avec pdfkit (pur JS, pas de dépendance lourde type Chromium) à partir du résultat déjà
// calculé par relief.js (planZone) : mêmes données que celles affichées dans la carte, mises en forme pour impression
// ou archivage dans le dossier du plan communal de sauvegarde (PCS).

const PDFDocument = require('pdfkit');

const COULEUR_TITRE = '#0f3b36';
const COULEUR_TEXTE = '#1f2933';
const COULEUR_DOUX = '#52606d';
const COULEUR_ALERTE = '#92400e';
const ROLES = { bourg: 'Hub bourg', plateau: 'Relais plateau', vallee: 'Relais vallée' };

// Prix indicatifs repris du dossier de présentation générale « Meshtastic pour votre commune » (prix TTC en ligne,
// hors installation ou intervention en hauteur) : un hub bourg (site facile d'accès, secteur ou solaire léger)
// coûte moins cher qu'un relais de plateau ou de vallée (souvent isolé, donc solaire renforcé + antenne dédiée).
const PRIX_HUB_BOURG = 100; // relais solaire compact
const PRIX_RELAIS_RENFORCE = 280; // relais solaire renforcé (sites moins accessibles)
const PRIX_ANTENNE = 50; // antenne dédiée du relais renforcé
const PRIX_DIVERS = 100; // forfait câbles, fixations, frais de port — dès qu'au moins un relais est proposé

// Matériel décrit à la main par le responsable PCS (voir src/secours.js, CATEGORIES_MATERIEL et le champ « Matériel
// souhaité » de l'espace Secours) : tracker portatif pour les agents de terrain et nœud fixe secteur (montage
// intérieur, mairie/salle des fêtes…), en plus des deux types de relais solaires ci-dessus.
const PRIX_TRACKER = 45; // Heltec Mesh Node T1 (TTC indicatif)
const PRIX_FIXE_SECTEUR = 55; // Heltec V4 + antenne extérieure améliorée (TTC indicatif) — montage intérieur, pas de forfait mât
const POSTES_MATERIEL = {
  'solaire-compact': { poste: 'Nœud solaire (compact)', pu: PRIX_HUB_BOURG },
  'solaire-renforce': { poste: 'Nœud solaire (renforcé + antenne)', pu: PRIX_RELAIS_RENFORCE + PRIX_ANTENNE },
  tracker: { poste: 'Tracker agent (type Heltec Mesh Node T1)', pu: PRIX_TRACKER },
  'fixe-secteur': { poste: 'Nœud fixe secteur (Heltec V4 + antenne, intérieur)', pu: PRIX_FIXE_SECTEUR },
};

const fmtDate = (t) => new Date(t).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'long', year: 'numeric' });
const fmtNb = (v) => (v == null ? '—' : Number(v).toLocaleString('fr-FR'));
const fmtEuros = (v) => `${v.toLocaleString('fr-FR')} €`;
const nomSite = (s) => s.nom || (s.commune ? `Point haut de ${s.commune}` : `Point haut (${s.alt} m)`);

// Construit les lignes du budget prévisionnel à partir des sites retenus (rôle bourg / plateau / vallée).
function lignesBudget(sites) {
  const nbBourg = sites.filter((s) => s.role === 'bourg').length;
  const nbRenforce = sites.filter((s) => s.role === 'plateau' || s.role === 'vallee').length;
  const lignes = [];
  if (nbBourg) lignes.push({ poste: 'Relais solaire compact (hub bourg)', qte: nbBourg, pu: PRIX_HUB_BOURG, total: nbBourg * PRIX_HUB_BOURG });
  if (nbRenforce) {
    const puRenforce = PRIX_RELAIS_RENFORCE + PRIX_ANTENNE;
    lignes.push({ poste: 'Relais solaire renforcé + antenne (plateau/vallée)', qte: nbRenforce, pu: puRenforce, total: nbRenforce * puRenforce });
  }
  if (sites.length) lignes.push({ poste: 'Divers (câbles, fixations, frais de port)', qte: 1, pu: PRIX_DIVERS, total: PRIX_DIVERS });
  return lignes;
}

/**
 * Construit les lignes du budget prévisionnel à partir du matériel décrit à la main par le responsable PCS
 * (liste de { categorie, qte, lieu }, voir src/secours.js). Remplace lignesBudget(sites) ci-dessus quand une
 * description manuelle existe pour la commune (voir construireDossierCommune et server.js) : le chiffrage colle
 * alors à ce que la commune a vraiment demandé plutôt qu'aux seuls sites proposés par l'algorithme de couverture.
 */
function lignesBudgetManuel(description) {
  const lignes = [];
  for (const cle of Object.keys(POSTES_MATERIEL)) {
    const items = description.filter((x) => x && x.categorie === cle);
    if (!items.length) continue;
    const qte = items.reduce((s, x) => s + (Number(x.qte) || 0), 0);
    if (!qte) continue;
    const { poste, pu } = POSTES_MATERIEL[cle];
    // Les lieux précisés (surtout utile pour le nœud fixe secteur : « Mairie », « Salle des fêtes »…) sont rappelés
    // dans le libellé du poste, sans changer le calcul (chaque ligne de la description compte pour sa quantité).
    const lieux = [...new Set(items.map((x) => x.lieu).filter(Boolean))];
    const libelle = lieux.length ? `${poste} — ${lieux.join(', ')}` : poste;
    lignes.push({ poste: libelle, qte, pu, total: qte * pu });
  }
  if (lignes.length) lignes.push({ poste: 'Divers (câbles, fixations, frais de port)', qte: 1, pu: PRIX_DIVERS, total: PRIX_DIVERS });
  return lignes;
}

/**
 * Construit le dossier PDF à partir d'un résultat de /api/relief/plan-commune (voir server.js, clé « dossier »
 * du cache de couverture) : commune, sites proposés, paramètres et image PNG de la couverture.
 * Renvoie une Promise<Buffer>.
 */
function construireDossierCommune(d) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true, info: { Title: `Étude de couverture — ${d.commune.nom}`, Author: 'Carte live Meshtastic/MeshCore' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const largeurUtile = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const titre = (t) => doc.moveDown(0.6).fontSize(14).fillColor(COULEUR_TITRE).font('Helvetica-Bold').text(t).moveDown(0.3);
    const para = (t, opts = {}) => doc.fontSize(10.5).fillColor(COULEUR_TEXTE).font('Helvetica').text(t, opts);
    const ligne = () => doc.moveTo(doc.x, doc.y).lineTo(doc.x + largeurUtile, doc.y).strokeColor('#d9e2ec').lineWidth(1).stroke().moveDown(0.4);

    // ---- En-tête ------------------------------------------------------------------------------------------
    doc.fontSize(18).fillColor(COULEUR_TITRE).font('Helvetica-Bold').text(`Étude de couverture radio — ${d.commune.nom}`);
    doc.fontSize(11).fillColor(COULEUR_DOUX).font('Helvetica').text('Volet radio Meshtastic/MeshCore du plan communal de sauvegarde (PCS)');
    doc.fontSize(9.5).fillColor(COULEUR_DOUX).text(`Document généré automatiquement le ${fmtDate(d.date)} par la carte live Meshtastic/MeshCore (Haute-Loire)`);
    ligne();

    // ---- 1. Contexte et données de la commune --------------------------------------------------------------
    titre('1. La commune');
    const c = d.commune;
    para(`${c.nom} (code INSEE ${c.code}, département ${c.codeDepartement})`);
    const infosCommune = [
      c.population != null ? `${fmtNb(c.population)} habitants` : null,
      c.surfaceKm2 != null ? `${c.surfaceKm2} km² (superficie officielle)` : null,
      `${d.surfaceZoneKm2} km² effectivement étudiés par cette étude`,
    ].filter(Boolean).join(' · ');
    para(infosCommune);
    if (c.anneauxEcartes) para(`Remarque : ${c.anneauxEcartes} partie(s) isolée(s) du territoire communal (îlot, enclave) n'ont pas pu être étudiée(s) dans cette version de l'outil.`, { oblique: true });
    doc.moveDown(0.4);
    para('Relief utilisé : modèle numérique de terrain IGN RGE ALTI (pas 250 m), avec courbure terrestre et diffraction (lame de couteau, recommandation ITU-R P.526).');

    // ---- 2. Résultat de l'étude -----------------------------------------------------------------------------
    titre('2. Couverture radio estimée');
    para(`Réseau actuel : ${fmtNb(d.departPct)} % de la commune couverte.`);
    // d.sites mélange les sites pour atteindre l'objectif de base et, le cas échéant, les sites de densification
    // (renforcement du maillage) ajoutés à la suite — d.densification en donne le nombre.
    const baseN = d.sites.length - (d.densification || 0);
    if (baseN) {
      para(`Avec les ${baseN} site${baseN > 1 ? 's' : ''} proposé${baseN > 1 ? 's' : ''} ci-dessous : ${fmtNb(d.finalPct)} % — objectif visé ${d.objectifPct} % (${d.atteint ? 'atteint' : 'non atteint avec ces critères'}).`);
    } else if (d.atteint) {
      para(`Objectif déjà atteint par le réseau actuel (${fmtNb(d.departPct)} % ≥ objectif visé ${d.objectifPct} %) : aucun site n'était nécessaire pour l'atteindre.`);
    }
    if (d.densification) {
      para(`${d.densification} site${d.densification > 1 ? 's' : ''} supplémentaire${d.densification > 1 ? 's' : ''} proposé${d.densification > 1 ? 's' : ''} pour renforcer la résilience du maillage (redondance) : la panne d'un seul relais ne doit pas faire perdre la couverture.`);
    }
    // Note : planZone() ne renvoie pas de marge de sécurité dédiée (contrairement à planDepartement) — on s'en tient
    // donc au préréglage, aux pertes d'environnement et à la portée maximale réellement utilisés pour cette étude.
    if (d.parametres) para(`Préréglage radio : ${d.parametres.preset}, pertes d'environnement ${d.parametres.env} dB, portée maximale étudiée ${d.parametres.rayonKm} km.`, { oblique: true });
    doc.moveDown(0.3);

    if (d.image) {
      try {
        const w = Math.min(380, largeurUtile);
        const x = doc.x + (largeurUtile - w) / 2;
        doc.image(d.image, x, doc.y, { width: w });
        doc.moveDown(0.2);
        doc.y += w * 0.78; // l'image n'étant pas forcément carrée, une marge large évite tout chevauchement
      } catch { /* image illisible : le dossier continue sans elle */ }
      doc.fontSize(8.5).fillColor(COULEUR_DOUX).font('Helvetica-Oblique')
        .text('Zone de couverture (vue de dessus, nord en haut) : bleu = déjà couvert par le réseau actuel, turquoise = apporté par les sites proposés, rouge = encore non couvert.', { width: largeurUtile });
      doc.moveDown(0.5);
    }

    // ---- 3. Sites de relais proposés -------------------------------------------------------------------------
    if (doc.y > doc.page.height - 220) doc.addPage();
    titre('3. Sites de relais proposés');
    if (!d.sites.length) {
      para('Aucun site ne répond aux critères retenus pour cette étude.');
    } else {
      const colonnes = [['#', 28], ['Site', 150], ['Rôle', 90], ['Alt.', 40], ['Coordonnées', 110], ['Apport', 55]];
      const xDep = doc.x;
      let y = doc.y;
      doc.fontSize(9).font('Helvetica-Bold').fillColor(COULEUR_TEXTE);
      let x = xDep;
      for (const [nom, w] of colonnes) { doc.text(nom, x, y, { width: w }); x += w; }
      y += 14;
      doc.moveTo(xDep, y - 2).lineTo(xDep + largeurUtile, y - 2).strokeColor('#9aa5b1').lineWidth(0.75).stroke();
      doc.font('Helvetica').fontSize(8.5);
      for (const s of d.sites) {
        if (y > doc.page.height - 90) { doc.addPage(); y = doc.y; }
        x = xDep;
        const cellules = [
          String(s.rang), nomSite(s) + (s.commune ? `\n${s.commune}` : ''), (ROLES[s.role] || '—') + (s.densification ? ' (secours)' : ''), `${s.alt} m`,
          `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`, `+${s.gainKm2} km²\ncumul ${fmtNb(s.totalPct)} %`,
        ];
        let hauteurMax = 10;
        cellules.forEach((t, i) => { const h = doc.heightOfString(t, { width: colonnes[i][1] }); if (h > hauteurMax) hauteurMax = h; });
        cellules.forEach((t, i) => { doc.text(t, x, y, { width: colonnes[i][1] }); x += colonnes[i][1]; });
        y += hauteurMax + 6;
      }
      doc.y = y;
    }

    // ---- 4 et 5. Limites et rappel secours --------------------------------------------------------------
    if (doc.y > doc.page.height - 240) doc.addPage();
    // Encadré simple (fond clair + filet de couleur à gauche), sans dépendre d'une hauteur calculée à l'avance :
    // le texte s'écrit d'abord normalement (il peut s'étendre sur plusieurs lignes), puis le cadre est tracé autour.
    const encadre = (titreCourt, texte, couleur) => {
      doc.moveDown(0.5);
      const xDep = 50, largeur = largeurUtile, yDep = doc.y;
      doc.x = xDep + 12;
      doc.fontSize(9.5).font('Helvetica-Bold').fillColor(couleur).text(titreCourt, xDep + 12, yDep + 8, { width: largeur - 24 });
      doc.font('Helvetica').fillColor(COULEUR_TEXTE).text(texte, xDep + 12, doc.y + 2, { width: largeur - 24 });
      const yFin = doc.y + 8;
      doc.rect(xDep, yDep, largeur, yFin - yDep).lineWidth(1).stroke(couleur);
      doc.rect(xDep, yDep, 4, yFin - yDep).fill(couleur);
      doc.x = xDep;
      doc.y = yFin + 10;
    };
    encadre('Attention', "Étude automatique basée sur un modèle numérique de terrain public (IGN RGE ALTI) — à valider par un test de terrain avant toute installation. Le taux de couverture donné ci-dessus est un indicateur, pas une garantie : la végétation et le bâti ne sont pas finement modélisés.", COULEUR_ALERTE);
    if (doc.y > doc.page.height - 160) doc.addPage();
    encadre('Rappel', "Ce réseau radio est un moyen de communication complémentaire pour l'organisation du PCS : il ne remplace en aucun cas les numéros d'urgence (112, 18, 15, 17) ni les moyens de secours officiels.", '#9f1239');

    // ---- 6. Budget prévisionnel ----------------------------------------------------------------------------
    if (doc.y > doc.page.height - 200) doc.addPage();
    // Matériel décrit à la main par le responsable PCS (espace Secours), s'il y en a un : prioritaire sur le
    // chiffrage automatique basé sur les sites proposés (voir lignesBudgetManuel ci-dessus et server.js).
    const materielManuel = !!(d.materielManuel && d.materielManuel.length);
    titre(materielManuel ? '6. Budget prévisionnel (matériel souhaité par la commune)' : '6. Budget prévisionnel (relais)');
    const budget = materielManuel ? lignesBudgetManuel(d.materielManuel) : lignesBudget(d.sites);
    if (!budget.length) {
      para("Aucun relais proposé par cette étude : pas de budget à chiffrer ici.");
    } else {
      const colB = [['Poste', 260], ['Qté', 40], ['Prix unitaire', 90], ['Total', 80]];
      const xDep = doc.x;
      let y = doc.y;
      doc.fontSize(9).font('Helvetica-Bold').fillColor(COULEUR_TEXTE);
      let x = xDep;
      for (const [nom, w] of colB) { doc.text(nom, x, y, { width: w }); x += w; }
      y += 14;
      doc.moveTo(xDep, y - 2).lineTo(xDep + largeurUtile, y - 2).strokeColor('#9aa5b1').lineWidth(0.75).stroke();
      doc.font('Helvetica').fontSize(9.5);
      let totalGeneral = 0;
      for (const l of budget) {
        totalGeneral += l.total;
        x = xDep;
        const cellules = [l.poste, String(l.qte), fmtEuros(l.pu), fmtEuros(l.total)];
        let hauteurMax = 12;
        cellules.forEach((t, i) => { const h = doc.heightOfString(t, { width: colB[i][1] }); if (h > hauteurMax) hauteurMax = h; });
        cellules.forEach((t, i) => { doc.text(t, x, y, { width: colB[i][1] }); x += colB[i][1]; });
        y += hauteurMax + 6;
      }
      doc.moveTo(xDep, y).lineTo(xDep + largeurUtile, y).strokeColor('#9aa5b1').lineWidth(0.75).stroke();
      y += 6;
      doc.font('Helvetica-Bold').fontSize(10).fillColor(COULEUR_TITRE);
      doc.text('Total général (relais)', xDep, y, { width: colB[0][1] + colB[1][1] });
      doc.text(fmtEuros(totalGeneral), xDep + colB[0][1] + colB[1][1] + colB[2][1], y, { width: colB[3][1] });
      y += 16;
      doc.x = xDep;
      doc.y = y;
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COULEUR_DOUX)
        .text('Prix indicatifs TTC en ligne, hors installation et hors intervention en hauteur (mât, pylône, toiture).', xDep, y, { width: largeurUtile });
      doc.x = xDep;
      doc.moveDown(0.5);
      // Distinction investissement / fonctionnement (reprise du dossier de présentation générale) : le montant
      // ci-dessus est un achat unique, pas un abonnement — point important pour une commune qui chiffre son PCS.
      doc.x = 50;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COULEUR_TEXTE)
        .text("Ce montant correspond à l'investissement initial (achat du matériel). ", 50, doc.y, { width: largeurUtile, continued: true })
        .font('Helvetica')
        .text("Le fonctionnement est ensuite à coût zéro : aucun abonnement, aucune licence, aucun frais de communication récurrent — le réseau fonctionne en radio libre (bande ISM 868 MHz), sans passer par un opérateur téléphonique ou une box internet. Seule la batterie d'un relais est à prévoir en remplacement tous les 3 à 5 ans.");
      doc.x = 50;
      doc.moveDown(0.4);
    }
    doc.x = 50;
    para(materielManuel
      ? "Ce chiffrage reprend le matériel décrit par le responsable PCS dans son espace Secours (dotation comprise) plutôt que les seuls sites proposés par l'algorithme de couverture ci-dessus."
      : "Ce chiffrage ne porte que sur les relais ci-dessus : le matériel de dotation (terminaux, cartes de poche pour les équipes du PCS) n'entre pas dans le périmètre de cette étude de couverture — voir le dossier de présentation générale « Meshtastic pour votre commune » remis par ailleurs, qui détaille ce matériel et ses coûts.", { width: largeurUtile });

    doc.fontSize(8).fillColor(COULEUR_DOUX).font('Helvetica')
      .text('Document produit par la carte live Meshtastic/MeshCore du réseau radioamateur de la Haute-Loire — étude à usage interne du plan communal de sauvegarde.', 50, doc.page.height - 40, { width: largeurUtile, align: 'center' });

    doc.end();
  });
}

module.exports = { construireDossierCommune, lignesBudget, lignesBudgetManuel };
