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

const fmtDate = (t) => new Date(t).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'long', year: 'numeric' });
const fmtNb = (v) => (v == null ? '—' : Number(v).toLocaleString('fr-FR'));
const nomSite = (s) => s.nom || (s.commune ? `Point haut de ${s.commune}` : `Point haut (${s.alt} m)`);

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
    para(`Avec les ${d.sites.length} site${d.sites.length > 1 ? 's' : ''} proposé${d.sites.length > 1 ? 's' : ''} ci-dessous : ${fmtNb(d.finalPct)} % — objectif visé ${d.objectifPct} % (${d.atteint ? 'atteint' : 'non atteint avec ces critères'}).`);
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
          String(s.rang), nomSite(s) + (s.commune ? `\n${s.commune}` : ''), ROLES[s.role] || '—', `${s.alt} m`,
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

    titre('6. Matériel');
    para("Matériel indicatif (relais LoRa, alimentation solaire ou secteur, mât ou support) : voir le dossier de présentation générale « Meshtastic pour votre commune » remis par ailleurs, qui détaille les coûts et le matériel par type de site.");

    doc.fontSize(8).fillColor(COULEUR_DOUX).font('Helvetica')
      .text('Document produit par la carte live Meshtastic/MeshCore du réseau radioamateur de la Haute-Loire — étude à usage interne du plan communal de sauvegarde.', 50, doc.page.height - 40, { width: largeurUtile, align: 'center' });

    doc.end();
  });
}

module.exports = { construireDossierCommune };
