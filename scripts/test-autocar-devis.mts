/**
 * test-autocar-devis.mts — le moteur de devis donne-t-il le BON prix, ou un refus motivé ?
 *
 *   npx tsx scripts/test-autocar-devis.mts
 *
 * Chaque montant attendu est calculé à la main dans le commentaire du cas, à
 * partir des réglages de départ (scripts/autocar-fixe.mts). Lecture seule,
 * aucun réseau.
 */
const { calculerDevis } = await import('../src/modules/autocar/devis')
const { problemesReglages, prixStationnement } = await import('../src/modules/autocar/reglages')
const { FIXE } = await import('./autocar-fixe.mjs')
const { prixPassage } = await import('../src/modules/autocar/peages')
type Demande = Parameters<typeof calculerDevis>[1]
type Jour = Demande['jours'][number]

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }
const copie = () => structuredClone(FIXE)
const H = (h: number, m = 0) => h * 60 + m
const route = (libelle: string, km: number, minutesVoiture: number, kmParPays: Record<string, number> = { FR: km }, peageVoiture = 0) =>
  ({ type: 'route' as const, trajet: { libelle, km, minutesVoiture, kmParPays, peageVoiture } })
const attente = (minutes: number) => ({ type: 'attente' as const, minutes })
const service = (minutes: number) => ({ type: 'service' as const, minutes })
const ligne = (d: any, v: number, code: string) => d.vehicules[v].lignes.find((l: any) => l.code === code)
const devis = (d: Demande, r = FIXE) => calculerDevis(r, d) as any

/* La journée de calage d'AUTOCAR.md § 4 : 200 km et 9 h, dépôt à dépôt.
   100 km en 75 min voiture → 87 min en car (×1,15 arrondi à la minute supérieure).
   30 + 87 + 321 + 87 + 15 = 540 min = 9 h. Service de 8 h à 17 h. */
const journee9h = (date: string): Jour => ({ date, heureDebut: H(8), segments: [service(30), route('Dépôt → visite', 100, 75), attente(321), route('Visite → dépôt', 100, 75), service(15)] })

console.log('\x1b[1m1. La journée de calage (200 km, 9 h, 50 passagers)\x1b[0m')
{
  /* Autocar : 280 + 200 × 2,50 + 9 × 50 = 1 230 € > minimum 950 €.
     Repas : le service (8 h-17 h) couvre 11 h 45-14 h 15 → 1 repas, 25 €.
     1 255 € → arrondi à la dizaine supérieure : 1 260 € HT ; TVA 10 % : 1 386 € TTC.
     Février : aucune saison. Devis le 1er décembre : plus de 28 jours, pas de majoration.
     Acompte 30 % = 415,80 € ; solde 970,20 € au plus tard le 3 février (J-7). */
  const d = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [journee9h('2027-02-10')] })
  verifier(d.ok, `devis établi${d.ok ? '' : ' — ' + d.raisons?.join(' | ')}`)
  if (d.ok) {
    verifier(d.vehicules.length === 1 && d.vehicules[0].categorie.code === 'standard', `un seul autocar standard (${d.vehicules.map((v: any) => v.categorie.code).join(', ')})`)
    verifier(ligne(d, 0, 'km')?.montant === 500 && ligne(d, 0, 'heures')?.montant === 450 && ligne(d, 0, 'prise_en_charge')?.montant === 280, 'km 500 €, heures 450 €, mise à disposition 280 €')
    verifier(!ligne(d, 0, 'minimum'), 'pas de complément au minimum (1 230 € > 950 €)')
    verifier(ligne(d, 0, 'repas')?.quantite === 1, `1 repas de conducteur (${ligne(d, 0, 'repas')?.quantite})`)
    verifier(d.totalHt === 1260 && d.totalTtcCentimes === 138600, `1 260 € HT, 1 386 € TTC (obtenu ${d.totalHt} € HT, ${d.totalTtcCentimes / 100} € TTC)`)
    verifier(d.acompteCentimes === 41580 && d.soldeCentimes === 97020 && d.jourSolde === '2027-02-03', `acompte ${d.acompteCentimes / 100} €, solde ${d.soldeCentimes / 100} € le ${d.jourSolde}`)
    verifier(d.valableJusquAu === '2026-12-31', `devis valable jusqu'au ${d.valableJusquAu}`)
    verifier(d.vehicules[0].jours[0].decision === 'un_conducteur' && d.vehicules[0].jours[0].amplitude === 540, 'un conducteur, amplitude 9 h')
  }
}

console.log('\n\x1b[1m2. Plusieurs cars\x1b[0m')
{
  /* 100 passagers : 2 autocars (2 × 1 260 = 2 520 €) battent grand tourisme + autocar
     (1 300 + 1 260 = 2 560 €) et trois midibus (3 × 1 140 = 3 420 €). 50 + 50. */
  const d = devis({ passagers: 100, jourDevis: '2026-12-01', jours: [journee9h('2027-02-10')] })
  verifier(d.ok && d.vehicules.length === 2 && d.vehicules.every((v: any) => v.categorie.code === 'standard'), `100 passagers → 2 autocars (${d.ok ? d.vehicules.map((v: any) => v.categorie.code).join(' + ') : d.raisons})`)
  verifier(d.ok && d.vehicules.map((v: any) => v.passagers).join('+') === '50+50' && d.totalHt === 2520, `… 50 + 50 passagers, 2 520 € HT (obtenu ${d.totalHt})`)
  const g = devis({ passagers: 60, jourDevis: '2026-12-01', jours: [journee9h('2027-02-10')] })
  /* Grand tourisme : 300 + 520 + 450 + 25 = 1 295 → 1 300 € ; il bat autocar + minibus (1 260 + 970). */
  verifier(g.ok && g.vehicules.length === 1 && g.vehicules[0].categorie.code === 'grand_tourisme' && g.totalHt === 1300, `60 passagers → un grand tourisme à 1 300 € (${g.ok ? g.vehicules.map((v: any) => v.categorie.code + ' ' + v.totalHt).join(' + ') : g.raisons})`)
}

console.log('\n\x1b[1m3. Saison, réservation tardive, minimum court\x1b[0m')
{
  /* Mai = printemps +20 % sur la prestation (1 230 € → +246 €), pas sur le repas : 1 501 → 1 510 €. */
  const d = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [journee9h('2027-05-10')] })
  verifier(d.ok && ligne(d, 0, 'saison')?.montant === 246 && d.totalHt === 1510, `printemps : +246 €, 1 510 € HT (obtenu ${d.ok ? ligne(d, 0, 'saison')?.montant + ' / ' + d.totalHt : d.raisons})`)
  /* Devis le 25 janvier pour le 10 février : 16 jours < 28 → +15 % = 184,50 € ; 1 439,50 → 1 440 €. */
  const t = devis({ passagers: 50, jourDevis: '2027-01-25', jours: [journee9h('2027-02-10')] })
  verifier(t.ok && ligne(t, 0, 'tardif')?.montant === 184.5 && t.totalHt === 1440, `réservation tardive : +184,50 €, 1 440 € HT (obtenu ${t.ok ? ligne(t, 0, 'tardif')?.montant + ' / ' + t.totalHt : t.raisons})`)
  /* 5 jours avant : tout se paie à la réservation. */
  const v = devis({ passagers: 50, jourDevis: '2027-02-05', jours: [journee9h('2027-02-10')] })
  verifier(v.ok && v.toutALaReservation && v.soldeCentimes === 0, 'départ dans 5 jours → tout à la réservation')
  /* Transfert 30 km + 30 km : 40 min voiture → 46 min en car ; 15 + 46 + 58 + 46 + 15 = 180 min, 8 h-11 h.
     280 + 60 × 2,50 + 3 × 50 = 580 € < minimum court 650 € → +70 €, aucun repas. */
  const c = devis({ passagers: 40, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [service(15), route('Dépôt → gare', 30, 40), attente(58), route('Gare → hôtel', 30, 40), service(15)] }] })
  verifier(c.ok && c.vehicules[0].jours[0].amplitude === 180, `transfert : amplitude 3 h (${c.ok ? c.vehicules[0].jours[0].amplitude : c.raisons})`)
  verifier(c.ok && ligne(c, 0, 'minimum')?.montant === 70 && c.totalHt === 650 && !ligne(c, 0, 'repas'), `transfert : complément de 70 € au minimum court, 650 € HT (obtenu ${c.totalHt})`)
}

console.log('\n\x1b[1m3 bis. Repas : la plage doit être couverte ENTIÈREMENT (protocole du 30/04/1974, art. 3)\x1b[0m')
{
  /* Amplitude = 15 + 87 + X + 87 + 15 = 204 + X minutes.
     8 h 00 + 374 min = 14 h 14 → pas de repas ; 8 h 00 + 375 min = 14 h 15 → 1 repas.
     11 h 46 → 18 h 01 : la plage de midi n'est pas couverte en entier → 0. */
  const jour = (debut: number, x: number) => devis({ passagers: 40, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: debut, segments: [service(15), route('a', 100, 75), attente(x), route('b', 100, 75), service(15)] }] })
  const repas = (d: any) => d.ok ? d.vehicules[0].jours[0].repasParConducteur : `refus : ${d.raisons}`
  verifier(repas(jour(H(8), 170)) === 0, `service de 8 h 00 à 14 h 14 → aucun repas (${repas(jour(H(8), 170))})`)
  verifier(repas(jour(H(8), 171)) === 1, `service de 8 h 00 à 14 h 15 → 1 repas (${repas(jour(H(8), 171))})`)
  verifier(repas(jour(H(11, 46), 171)) === 0, `service de 11 h 46 à 18 h 01 → aucun repas (${repas(jour(H(11, 46), 171))})`)
  verifier(repas(jour(H(11, 45), 171)) === 1, `service de 11 h 45 à 18 h 00 → 1 repas (${repas(jour(H(11, 45), 171))})`)
  /* 7 h 00 + 855 min = 21 h 15 : midi ET soir (amplitude 14 h 15 → deux conducteurs, 2 repas chacun). */
  const long = jour(H(7), 651)
  verifier(repas(long) === 2 && ligne(long, 0, 'repas')?.quantite === 4, `service de 7 h 00 à 21 h 15 → 2 repas par conducteur, ${ligne(long, 0, 'repas')?.quantite} au total (2 conducteurs)`)
}

console.log('\n\x1b[1m4. Temps de conduite : second conducteur ou refus\x1b[0m')
{
  /* Paris-Lyon et retour dans la journée : 465 km en 274 min voiture → 316 min en car, deux fois. */
  const d = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: H(6), segments: [service(30), route('Paris → Lyon', 465, 274), attente(H(4)), route('Lyon → Paris', 465, 274), service(15)] }] })
  const j = d.ok ? d.vehicules[0].jours[0] : null
  verifier(d.ok && j.conducteurs === 2, `aller-retour Paris-Lyon dans la journée → 2 conducteurs (${d.ok ? j.decision : d.raisons})`)
  /* Second conducteur : le plus élevé de 500 € et de ses heures (amplitude × 50 €). */
  const attendu = Math.round(Math.max(500, (j?.amplitude ?? 0) / 60 * 50) * 100) / 100
  verifier(d.ok && ligne(d, 0, 'deuxieme_conducteur')?.montant === attendu, `… second conducteur facturé ${ligne(d, 0, 'deuxieme_conducteur')?.montant} € (attendu ${attendu} €)`)
  /* Paris → Madrid d'une traite : refusé pour les temps de conduite (TVA espagnole
     renseignée dans une copie, pour que ce soit bien CETTE raison qui joue). */
  const rES = copie(); rES.pays.find(p => p.code === 'ES')!.tva_pct = 10
  const m = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: H(6), segments: [service(30), route('Paris → Madrid', 1270, 760, { FR: 800, ES: 470 }), service(15)] }] }, rES)
  verifier(!m.ok && m.raisons.some((r: string) => /nuit/.test(r)), `Paris → Madrid d'une traite → refusé : ${m.ok ? 'CHIFFRÉ À TORT' : m.raisons[0].slice(0, 90)}…`)
  /* Fin à 23 h, reprise à 6 h : 7 h de repos → refusé. */
  const r = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [
    { date: '2027-02-10', heureDebut: H(14), segments: [service(30), route('aller', 200, 150), attente(H(4, 30)), route('retour', 100, 90), service(15)] },
    { date: '2027-02-11', heureDebut: H(6), segments: [service(30), route('trajet', 100, 75), service(15)] },
  ] })
  verifier(!r.ok && r.raisons.some((x: string) => /repos/.test(x)), `fin vers 23 h et reprise à 6 h → refusé pour repos insuffisant (${r.ok ? 'CHIFFRÉ À TORT' : r.raisons[0].slice(0, 80)})`)
}

console.log('\n\x1b[1m5. Voyage de deux jours, nuit à Lourdes\x1b[0m')
{
  /* Jour 1 : 7 h-? ; nuit à Lourdes (75 €) ; jour 2 : retour. Minimum : 2 × 950 €. */
  const d = devis({ passagers: 45, jourDevis: '2026-12-01', jours: [
    { date: '2027-02-10', heureDebut: H(7), segments: [service(30), route('Paris → Tours', 240, 150), attente(60), route('Tours → Lourdes', 370, 240), service(15)], nuit: { pays: 'FR', codePostal: '65100', commune: 'Lourdes' } },
    { date: '2027-02-11', heureDebut: H(9), segments: [service(30), route('Lourdes → Paris', 830, 480), service(15)] },
  ] })
  verifier(d.ok, `voyage de 2 jours chiffré${d.ok ? '' : ' — ' + d.raisons?.join(' | ')}`)
  if (d.ok) {
    verifier(ligne(d, 0, 'nuit')?.prixUnitaire === 75 && ligne(d, 0, 'nuit')?.quantite === d.vehicules[0].jours[0].conducteurs, `nuit à Lourdes : 75 € × ${ligne(d, 0, 'nuit')?.quantite} conducteur(s)`)
    /* 480 min voiture → 552 min en car = 9 h 12 de conduite : permis à UN conducteur grâce à
       l'une de ses deux journées à 10 h ; deux pauses de 45 min (après 4 h 30 et 9 h) ;
       travail effectif 30 + 552 + 15 = 597 min < 10 h. */
    const r2 = d.vehicules[0].jours[1]
    verifier(r2.conducteurs === 1 && r2.conduite === 552 && r2.pausesAjoutees === 90, `retour de 830 km : 1 conducteur, 9 h 12 de conduite, 2 pauses de 45 min (${r2.decision}, ${r2.conduite} min, pauses ${r2.pausesAjoutees} min)`)
    verifier(ligne(d, 0, 'km')?.quantite === 1440, `1 440 km facturés (${ligne(d, 0, 'km')?.quantite})`)
  }
  const offerte = devis({ passagers: 45, jourDevis: '2026-12-01', jours: [
    { date: '2027-02-10', heureDebut: H(7), segments: [service(30), route('Paris → Tours', 240, 150), attente(60), route('Tours → Lourdes', 370, 240), service(15)], nuit: { pays: 'FR', codePostal: '65100', commune: 'Lourdes', chambreOfferte: true } },
    { date: '2027-02-11', heureDebut: H(9), segments: [service(30), route('Lourdes → Paris', 830, 480), service(15)] },
  ] })
  verifier(offerte.ok && !ligne(offerte, 0, 'nuit'), 'chambre offerte par l’hôtel du groupe → aucune ligne d’hébergement')
}

console.log('\n\x1b[1m6. Péages et TVA hors de France\x1b[0m')
{
  /* Péage voiture 20 € en France : ×2,5 pour un car à 2 essieux = 50 €, ×3,4 pour 3 essieux = 68 €. */
  const d = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [{ ...journee9h('2027-02-10'), segments: [service(30), route('aller', 100, 75, { FR: 100 }, 20), attente(321), route('retour', 100, 75), service(15)] }] })
  verifier(d.ok && ligne(d, 0, 'peages')?.montant === 50, `péage 20 € voiture → 50 € pour un autocar (${ligne(d, 0, 'peages')?.montant})`)
  const g = devis({ passagers: 60, jourDevis: '2026-12-01', jours: [{ ...journee9h('2027-02-10'), segments: [service(30), route('aller', 100, 75, { FR: 100 }, 20), attente(321), route('retour', 100, 75), service(15)] }] })
  verifier(g.ok && ligne(g, 0, 'peages')?.montant === 68, `… 68 € pour un grand tourisme à 3 essieux (${ligne(g, 0, 'peages')?.montant})`)
  /* Espagne : TVA non vérifiée en base → refus, jamais un taux inventé. */
  const es = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [service(30), route('Perpignan → Gérone', 100, 75, { FR: 30, ES: 70 }), attente(321), route('retour', 100, 75, { FR: 30, ES: 70 }), service(15)] }] })
  verifier(!es.ok && es.raisons.some((x: string) => /TVA non vérifiée/.test(x)), 'trajet en Espagne sans TVA vérifiée → refusé')
  /* Avec une TVA espagnole renseignée (10 %) : 140 km × 0,1324 € = 18,54 € de péage espagnol. */
  const r = copie(); r.pays.find(p => p.code === 'ES')!.tva_pct = 10
  const es2 = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [service(30), route('Perpignan → Gérone', 100, 75, { FR: 30, ES: 70 }), attente(321), route('retour', 100, 75, { FR: 30, ES: 70 }), service(15)] }] }, r)
  verifier(es2.ok && ligne(es2, 0, 'peages')?.montant === 18.54, `… avec TVA renseignée : 140 km × 0,1324 € = 18,54 € de péage (${es2.ok ? ligne(es2, 0, 'peages')?.montant : es2.raisons})`)
}

console.log('\n\x1b[1m7. Options\x1b[0m')
{
  /* Wi-Fi 14 € × 1 jour ; car accessible 91 € × 1 jour ; parking « au réel » : une mention, aucun montant. */
  const d = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [journee9h('2027-02-10')], options: [{ code: 'wifi' }, { code: 'pmr' }, { code: 'parking' }] })
  verifier(d.ok && ligne(d, 0, 'option_wifi')?.montant === 14 && ligne(d, 0, 'option_pmr')?.montant === 91, 'Wi-Fi 14 € et car accessible 91 € pour une journée')
  /* 1 255 + 14 + 91 = 1 360 € : déjà une dizaine ronde. */
  verifier(d.ok && d.totalHt === 1360 && !ligne(d, 0, 'arrondi'), `total 1 360 € HT, sans arrondi (${d.totalHt})`)
  verifier(d.ok && d.mentions.some((m: string) => /Stationnement payant : facturé au réel/.test(m)), 'parking : mention « au réel », aucun montant inventé')
  const x = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [journee9h('2027-02-10')], options: [{ code: 'jacuzzi' }] })
  verifier(!x.ok && x.raisons.some((m: string) => /jacuzzi/.test(m)), 'option inconnue → refusée')
}

console.log('\n\x1b[1m8. Garde-fous\x1b[0m')
{
  const base = { passagers: 50, jourDevis: '2026-12-01' }
  const pb = (d: Demande, motif: RegExp, quoi: string, r = FIXE) => { const x = devis(d, r); verifier(!x.ok && x.raisons.some((m: string) => motif.test(m)), `${quoi} → refus${x.ok ? ' ATTENDU, devis établi à tort' : ''}`) }
  pb({ ...base, jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [route('x', 100, 75, { FR: 60 })] }] }, /km par pays/, 'km par pays incohérents')
  pb({ ...base, jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [route('x', 100, 75, { ZZ: 100 })] }] }, /pays ZZ/, 'pays inconnu')
  pb({ ...base, jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [route('x', 0, 75)] }] }, /non mesurée/, 'distance non mesurée')
  pb({ ...base, jours: [{ date: '2027-02-10', heureDebut: NaN, segments: [route('x', 100, 75)] }] }, /heure/, 'heure de prise de service manquante')
  pb({ ...base, jourDevis: '2027-03-01', jours: [journee9h('2027-02-10')] }, /passé/, 'départ déjà passé')
  pb({ ...base, passagers: 501, jours: [journee9h('2027-02-10')] }, /500/, '501 passagers')
  pb({ ...base, jours: [journee9h('2027-02-11'), journee9h('2027-02-10')] }, /ordre/, 'jours dans le désordre')
  const r = copie(); r.categories[1].places_min = 21
  pb({ ...base, jours: [journee9h('2027-02-10')] }, /réglages/, 'réglages incohérents (trou dans les tranches)', r)
}

console.log('\n\x1b[1m9. Stationnement aux lieux payants (lieux d’essai, pas les vrais tarifs)\x1b[0m')
{
  /* Des lieux d'essai, pour éprouver le CALCUL indépendamment des tarifs réels. */
  const SRC = { paliers: [] as { heures: number; prix_ht: number }[], source_url: 'https://exemple.invalid/tarifs', verifie_le: '2026-11-30', actif: true, note: null, commune: 'Essai', code_postal: null, reservation_obligatoire: false, prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null }
  const avecLieux = () => {
    const r = copie()
    r.stationnements = [
      { ...SRC, code: 'essai_passage', nom: 'Site au passage', mode: 'forfait_passage', prix_ht: 90, prix_haute_ht: 110, mois_haute: [7, 8] },
      { ...SRC, code: 'essai_24h', nom: 'Site à la journée', mode: 'forfait_24h', prix_ht: 30 },
      { ...SRC, code: 'essai_heure', nom: 'Ville à l’heure', mode: 'par_heure', prix_ht: 8, plafond_jour_ht: 40, reservation_obligatoire: true },
      { ...SRC, code: 'essai_gratuit', nom: 'Parc gratuit', mode: 'gratuit', prix_ht: null, source_url: null, verifie_le: null },
      { ...SRC, code: 'essai_reel', nom: 'Site au réel', mode: 'au_reel', prix_ht: null, source_url: null, verifie_le: null },
      { ...SRC, code: 'essai_paliers', nom: 'Ville par tranches', mode: 'paliers', prix_ht: null, paliers: [{ heures: 2, prix_ht: 100 }, { heures: 6, prix_ht: 250 }] },
      { ...SRC, code: 'essai_ferme', nom: 'Site désactivé', mode: 'forfait_passage', prix_ht: 50, actif: false },
    ] as any
    return r
  }
  const R = avecLieux()
  verifier(problemesReglages(R).length === 0, `les lieux d’essai sont des réglages valides${problemesReglages(R).length ? ' : ' + problemesReglages(R).join(' | ') : ''}`)
  /* La journée de calage, le groupe attend 321 min au lieu payant. */
  const sur = (code: string | null, date = '2027-02-10', attenteMin = 321): Jour => ({ date, heureDebut: H(8), segments: [service(30), route('Dépôt → visite', 100, 75), { type: 'attente', minutes: attenteMin, stationnement: code }, route('Visite → dépôt', 100, 75), service(15)] })
  const dv = (code: string | null, extra: Partial<Demande> = {}, date?: string, att?: number) => devis({ passagers: 50, jourDevis: '2026-12-01', jours: [sur(code, date, att)], ...extra }, R)

  /* Forfait au passage, 90 € : 1 255 + 90 = 1 345 → 1 350 € HT. */
  const a = dv('essai_passage')
  verifier(a.ok && ligne(a, 0, 'stationnement_essai_passage')?.montant === 90 && a.totalHt === 1350, `forfait au passage : +90 €, 1 350 € HT (obtenu ${a.ok ? a.totalHt : a.raisons})`)
  /* Deux cars : chacun paie sa place. 2 × 1 350 = 2 700 €. */
  const a2 = dv('essai_passage', { passagers: 100 })
  verifier(a2.ok && a2.vehicules.length === 2 && a2.vehicules.every((v: any) => v.lignes.some((l: any) => l.code === 'stationnement_essai_passage' && l.montant === 90)) && a2.totalHt === 2700, `100 passagers : chaque car paie 90 €, 2 700 € HT (obtenu ${a2.ok ? a2.totalHt : a2.raisons})`)
  /* Haute saison (juillet) : 110 € au lieu de 90 €. */
  const h = dv('essai_passage', {}, '2027-07-10')
  verifier(h.ok && ligne(h, 0, 'stationnement_essai_passage')?.montant === 110, `haute saison : 110 € (obtenu ${h.ok ? ligne(h, 0, 'stationnement_essai_passage')?.montant : h.raisons})`)
  /* Forfait 24 h : 321 min → une tranche de 30 €. */
  const j = dv('essai_24h')
  verifier(j.ok && ligne(j, 0, 'stationnement_essai_24h')?.quantite === 1 && ligne(j, 0, 'stationnement_essai_24h')?.montant === 30, 'forfait 24 h : 321 min → une tranche, 30 €')
  /* À l'heure, 8 €/h plafonné à 40 €/jour : 321 min = 6 h entamées = 48 € → plafond 40 €. */
  const p = dv('essai_heure')
  verifier(p.ok && ligne(p, 0, 'stationnement_essai_heure')?.montant === 40, `à l’heure : 6 h × 8 € = 48 € plafonnés à 40 € (obtenu ${p.ok ? ligne(p, 0, 'stationnement_essai_heure')?.montant : p.raisons})`)
  /* 2 h d'attente : 2 × 8 = 16 €, sous le plafond. Il faut rallonger la visite pour garder 9 h : on teste la ligne seule. */
  const p2 = dv('essai_heure', {}, undefined, 120)
  verifier(p2.ok && ligne(p2, 0, 'stationnement_essai_heure')?.montant === 16, `à l’heure : 2 h → 16 € (obtenu ${p2.ok ? ligne(p2, 0, 'stationnement_essai_heure')?.montant : p2.raisons})`)
  /* 2 h 01 : 3 heures entamées → 24 €. */
  const p3 = dv('essai_heure', {}, undefined, 121)
  verifier(p3.ok && ligne(p3, 0, 'stationnement_essai_heure')?.montant === 24, `à l’heure : 2 h 01 → 3 heures entamées, 24 € (obtenu ${p3.ok ? ligne(p3, 0, 'stationnement_essai_heure')?.montant : p3.raisons})`)
  verifier(p.ok && p.mentions.some((m: string) => /Ville à l’heure : réservation obligatoire/.test(m)), 'réservation obligatoire : dite dans le devis')
  /* Dépose sans attente : rien à payer. */
  const z = dv('essai_passage', {}, undefined, 0)
  verifier(z.ok && !ligne(z, 0, 'stationnement_essai_passage'), 'dépose de 0 minute : aucun stationnement facturé')
  /* Gratuit : aucune ligne, aucune mention. Au réel : aucune ligne, une mention. */
  const g = dv('essai_gratuit')
  verifier(g.ok && !g.vehicules[0].lignes.some((l: any) => l.code.startsWith('stationnement')) && !g.mentions.some((m: string) => /Parc gratuit/.test(m)) && g.totalHt === 1260, 'lieu gratuit : rien ajouté, 1 260 € HT')
  const re = dv('essai_reel')
  verifier(re.ok && !re.vehicules[0].lignes.some((l: any) => l.code.startsWith('stationnement')) && re.mentions.some((m: string) => /Site au réel : facturé au réel/.test(m)), 'lieu au réel : pas de montant inventé, une mention « au réel »')
  /* Par tranches : 2 h → 100 € ; 2 h 01 → tranche « jusqu'à 6 h », 250 € ; 6 h 01 → 2 × 250 €. */
  const tr = (att: number) => { const x = dv('essai_paliers', {}, undefined, att); return x.ok ? ligne(x, 0, 'stationnement_essai_paliers')?.montant : x.raisons }
  verifier(tr(120) === 100, `par tranches : 2 h → 100 € (obtenu ${tr(120)})`)
  verifier(tr(121) === 250, `par tranches : 2 h 01 → 250 € (obtenu ${tr(121)})`)
  verifier(tr(361) === 500, `par tranches : 6 h 01 → 2 × 250 € (obtenu ${tr(361)})`)
  /* Les VRAIS lieux de départ. Mont-Saint-Michel, 5 h 21 sur place : palier 1-24 h, 225 €. */
  const reel = (code: string, att = 321) => devis({ passagers: 50, jourDevis: '2026-12-01', jours: [sur(code, '2027-02-10', att)] })
  const msm = reel('mont_saint_michel')
  verifier(msm.ok && ligne(msm, 0, 'stationnement_mont_saint_michel')?.montant === 225 && msm.mentions.some((m: string) => /Mont-Saint-Michel.*réservation obligatoire/.test(m)), `Mont-Saint-Michel : 225 € par car, réservation dite (obtenu ${msm.ok ? ligne(msm, 0, 'stationnement_mont_saint_michel')?.montant : msm.raisons})`)
  const ast = reel('parc_asterix')
  verifier(ast.ok && ast.totalHt === 1260, `Parc Astérix : gratuit, 1 260 € HT (obtenu ${ast.ok ? ast.totalHt : ast.raisons})`)
  /* Paris centre (grille 2025, « sur place ») : 4 h → 241,50 € ; 5 h 21 → forfait 6 h, 304 € ; 8 h → 2 × 304 €. */
  const st = (code: string, att: number) => { const x = reel(code, att); return x.ok ? ligne(x, 0, `stationnement_${code}`)?.montant ?? 0 : x.raisons }
  verifier(st('paris_centre', 240) === 241.5, `Paris centre, demi-journée (4 h) : 241,50 € (obtenu ${st('paris_centre', 240)})`)
  verifier(st('paris_centre', 321) === 304, `Paris centre, 5 h 21 : forfait 6 h, 304 € (obtenu ${st('paris_centre', 321)})`)
  verifier(st('paris_peripherie', 321) === 152 && st('paris_peripherie', 240) === 124.5, 'Paris périphérie : 4 h 124,50 €, 6 h 152 €')
  /* Étretat (mairie, 2025) : 25 min gratuit ; 5 h → 100 € ; 5 h 21 → journée 200 €. */
  verifier(st('etretat', 25) === 0 && st('etretat', 300) === 100 && st('etretat', 321) === 200, `Étretat : < 30 min gratuit, demi-journée 100 €, journée 200 € (obtenu ${st('etretat', 25)} / ${st('etretat', 300)} / ${st('etretat', 321)})`)
  verifier(st('disneyland_paris', 321) === 60 && st('chantilly_chateau', 321) === 0, 'Disneyland 60 € la journée ; château de Chantilly gratuit')
  const tous = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [sur('paris_centre', '2027-02-10', 240)] })
  verifier(tous.ok && !tous.mentions.some((m: string) => /Paris.*au réel/.test(m)), 'Paris : plus de mention « au réel »')
  const ver = reel('versailles_place_armes')
  verifier(ver.ok && ligne(ver, 0, 'stationnement_versailles_place_armes')?.montant === 60, 'Versailles, place d’Armes : 60 € par car')
  /* Aéroports : minimum de l'exploitant (60 € à CDG et Orly), même pour une dépose de 0 min ; la grille ADP
     reprend la main quand elle est plus chère (5 h → 75 €). Sans le minimum : 0 / 14 / 38 / 58 €. */
  verifier(st('cdg', 0) === 60 && st('cdg', 5) === 60 && st('cdg', 45) === 60 && st('cdg', 120) === 60 && st('cdg', 180) === 60 && st('cdg', 300) === 75, `CDG : dépose 60 €, 45 min 60 €, 3 h 60 €, 5 h 75 € (obtenu ${[0, 5, 45, 120, 180, 300].map(m => st('cdg', m)).join(' / ')})`)
  verifier(st('orly', 0) === 60 && st('orly', 181) === 75, `Orly : dépose 60 €, 3 h 01 → 75 € (obtenu ${st('orly', 0)} / ${st('orly', 181)})`)
  verifier(st('beauvais_aeroport', 0) === 40 && st('lyon_saint_exupery', 0) === 60 && st('bruxelles_zaventem', 60) === 60 && st('schiphol', 0) === 60, `Beauvais 40 €, Lyon, Bruxelles et Schiphol 60 € au minimum (obtenu ${st('beauvais_aeroport', 0)} / ${st('lyon_saint_exupery', 0)} / ${st('bruxelles_zaventem', 60)} / ${st('schiphol', 0)})`)
  verifier(st('etretat', 0) === 0 && st('paris_centre', 0) === 0, 'sans minimum, un arrêt de 0 min ne coûte rien (Étretat, Paris)')
  {
    const r = copie(); r.stationnements.find((x: { code: string }) => x.code === 'cdg')!.mode = 'au_reel'
    verifier(problemesReglages(r).some((m: string) => /minimum ne s'applique pas/.test(m)), 'un minimum sur un prix « au réel » est signalé')
  }
  const bva = reel('beauvais_aeroport', 50)
  verifier(bva.ok && ligne(bva, 0, 'stationnement_beauvais_aeroport')?.montant === 40, `Beauvais, parking dépose bus : 50 min → 40 € (obtenu ${bva.ok ? ligne(bva, 0, 'stationnement_beauvais_aeroport')?.montant : bva.raisons})`)
  /* Paliers longs (car laissé sur place plusieurs jours) : lus directement, une journée de 24 h n'étant pas permise. */
  const bvaSite = FIXE.stationnements.find((x: { code: string }) => x.code === 'beauvais_aeroport')!
  const pbva = (min: number) => { const x = prixStationnement(bvaSite, min, 1); return x ? x.quantite * x.prixUnitaire : null }
  verifier(pbva(240) === 40 && pbva(241) === 50 && pbva(1440) === 50 && pbva(1441) === 69 && pbva(7200) === 173 && pbva(7201) === 346, `Beauvais : 4 h 40 €, 4 h 01 → 50 €, 24 h 50 €, 24 h 01 → 69 €, 5 j 173 €, au-delà 346 € (obtenu ${[240, 241, 1440, 1441, 7200, 7201].map(pbva).join(' / ')})`)
  /* Arrivée d'un vol : la mention d'attente s'imprime ; sans arrivée, elle n'apparaît pas. */
  const vol = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [service(30), route('Dépôt → CDG', 100, 75), { type: 'attente', minutes: 60, stationnement: 'cdg', arrivee: true }, route('CDG → hôtel', 100, 75), service(15)] }] })
  verifier(vol.ok && vol.mentions.some((m: string) => /60 minutes d'attente sont comprises/.test(m)) && ligne(vol, 0, 'stationnement_cdg')?.montant === 60, `arrivée d’un vol à CDG : 60 min d’attente chiffrées (parking 60 € au minimum) et dites au devis (obtenu ${vol.ok ? ligne(vol, 0, 'stationnement_cdg')?.montant : vol.raisons})`)
  verifier(!reel('cdg', 60).mentions?.some((m: string) => /minutes d'attente sont comprises/.test(m)), 'sans arrivée de vol, pas de mention d’attente')
  /* Refus : lieu inconnu, lieu désactivé. */
  const inc = dv('essai_inconnu')
  verifier(!inc.ok && inc.raisons.some((m: string) => /essai_inconnu inconnu/.test(m)), 'lieu inconnu → refus')
  const fe = dv('essai_ferme')
  verifier(!fe.ok && fe.raisons.some((m: string) => /essai_ferme inconnu ou désactivé/.test(m)), 'lieu désactivé → refus')
  /* Réglages : un prix sans source, un gratuit avec prix, un plafond sur un forfait. */
  const mauvais = (f: (r: any) => void, motif: RegExp, quoi: string) => { const r = avecLieux(); f(r); verifier(problemesReglages(r).some(x => motif.test(x)), quoi) }
  mauvais(r => { r.stationnements[0].source_url = null }, /sans source/, 'un prix sans source est signalé')
  mauvais(r => { r.stationnements[3].prix_ht = 20 }, /gratuit/, 'un lieu gratuit avec un prix est signalé')
  mauvais(r => { r.stationnements[1].plafond_jour_ht = 50 }, /plafond/, 'un plafond sur un forfait est signalé')
  mauvais(r => { r.stationnements[0].mois_haute = [] }, /haute saison/, 'un prix de haute saison sans ses mois est signalé')
  const iP = (r: any) => r.stationnements.findIndex((x: any) => x.code === 'essai_paliers')
  mauvais(r => { r.stationnements[iP(r)].paliers[1].prix_ht = 80 }, /moins cher/, 'un palier plus long mais moins cher est signalé')
  mauvais(r => { r.stationnements[iP(r)].paliers = [] }, /paliers/, 'le mode « paliers » sans paliers est signalé')
}

console.log('\n\x1b[1m10. Mentions du devis et transport d’enfants\x1b[0m')
{
  const d = devis({ passagers: 50, jourDevis: '2026-12-01', jours: [journee9h('2027-02-10')], options: [{ code: 'parking' }] })
  verifier(d.ok && /seul responsable envers le client/.test(d.mentions[0]), 'la responsabilité du transporteur est la PREMIÈRE mention du devis')
  verifier(d.ok && d.mentions.some((m: string) => /prix du carburant/.test(m)) && d.mentions.some((m: string) => /trois fois le taux d.intérêt légal.*40 €/.test(m)), 'mentions carburant et retard de paiement présentes')
  const r = copie(); r.mentions = r.mentions.filter(m => m.code !== 'responsabilite')
  verifier(problemesReglages(r).some(p => /responsabilite/.test(p)), 'supprimer la mention de responsabilité est refusé par les réglages')
  const r2 = copie(); r2.mentions.find(m => m.code === 'responsabilite')!.actif = false
  verifier(problemesReglages(r2).some(p => /responsabilite/.test(p)), 'la désactiver aussi')
  /* Samedi 1er août 2026 : groupe d'enfants refusé, sauf trajet local ; adultes acceptés. */
  const ao = (enfants: boolean, local = false) => devis({ passagers: 50, enfants, jourDevis: '2026-06-01', jours: [{ ...journee9h('2026-08-01'), trajetLocal: local }] })
  const e = ao(true)
  verifier(!e.ok && e.raisons.some((m: string) => /transport d'enfants est interdit/.test(m)), 'enfants le samedi 1er août 2026 → refus')
  verifier(ao(true, true).ok, 'enfants le 1er août, trajet dans le département ou un voisin → accepté')
  verifier(ao(false).ok, 'adultes le 1er août → accepté')
  verifier(devis({ passagers: 50, enfants: true, jourDevis: '2026-06-01', jours: [journee9h('2026-08-02')] }).ok, 'enfants le 2 août → accepté')
  /* Voyage de deux jours dont le second est le jour interdit. */
  const deux = devis({ passagers: 50, enfants: true, jourDevis: '2026-06-01', jours: [{ ...journee9h('2026-07-31'), nuit: { pays: 'FR', commune: 'Rouen' } }, journee9h('2026-08-01')] })
  verifier(!deux.ok, 'voyage du 31 juillet au 1er août avec enfants → refus (le second jour est interdit)')
}

console.log('\n\x1b[1m11. Péages réels (grilles Sanef et SAPN au 1er février 2026)\x1b[0m')
{
  /* Montants relus à la main dans les PDF officiels (dépôt privé, peages/2026/) : classe 3 / classe 4, TTC. */
  const pp = (e: string, s: string, ess: number) => prixPassage({ entree: e, sortie: s }, ess)
  const CHAMANT = 'sanef-paris-roissy-peage-de-chamant', FRESNES = 'sanef-lille-dourges-peage-de-fresnes', COUTEVROULT = 'sanef-paris-noisy-le-grand-peage-de-coutevroult', POISSY = 'sapn-poissy-orgeval-n7-a-mantes-sud-n12'
  verifier(pp(CHAMANT, FRESNES, 2) === 3980 && pp(CHAMANT, FRESNES, 3) === 5530, `Chamant → Lille : 39,80 € (2 essieux), 55,30 € (3 essieux) (obtenu ${pp(CHAMANT, FRESNES, 2)} / ${pp(CHAMANT, FRESNES, 3)})`)
  verifier(pp(FRESNES, CHAMANT, 2) === 3980, 'même prix dans l’autre sens')
  verifier(pp('sanef-senlis-n8', CHAMANT, 2) === 550 && pp('sanef-senlis-n8', CHAMANT, 3) === 700, 'Senlis → Chamant : 5,50 € / 7,00 €')
  verifier(pp(COUTEVROULT, 'sanef-strasbourg-peage-de-schwindratzheim', 2) === 10380 && pp(COUTEVROULT, 'sanef-strasbourg-peage-de-schwindratzheim', 3) === 13840, 'Paris → Strasbourg (A4) : 103,80 € / 138,40 €')
  verifier(pp(POISSY, 'sapn-caen', 2) === 3800 && pp(POISSY, 'sapn-caen', 3) === 5810, 'Paris → Caen (A13) : 38,00 € / 58,10 €')
  verifier(pp('sanef-beauvais-centre-n14', 'sanef-l-isle-adam-peage-d-amblainville', 2) === 1080 && pp('sanef-beauvais-centre-n14', 'sanef-l-isle-adam-peage-d-amblainville', 3) === 1370, 'Beauvais → L’Isle-Adam (A16) : 10,80 € / 13,70 €')
  verifier(pp('aprr-fleury-en-biere', 'aprr-villefranche-limas', 2) === 10100 && pp('aprr-fleury-en-biere', 'aprr-villefranche-limas', 3) === 13910, `APRR, Paris → Lyon (Fleury → Villefranche-Limas) : 101,00 € / 139,10 € (obtenu ${pp('aprr-fleury-en-biere', 'aprr-villefranche-limas', 2)} / ${pp('aprr-fleury-en-biere', 'aprr-villefranche-limas', 3)})`)
  verifier(pp('aprr-villefranche-limas', 'aprr-fleury-en-biere', 3) === 13910, 'APRR : même prix dans l’autre sens')
  verifier(pp('area-aiguebelette', 'area-chambery-nord', 2) === 380 && pp('area-aiguebelette', 'area-chambery-nord', 3) === 510, 'AREA, Aiguebelette → Chambéry Nord : 3,80 € / 5,10 €')
  verifier(prixPassage({ barriere: 'asf-paris-la-folie-bessin-bordeaux-virsac' }, 2) === 14610 && prixPassage({ barriere: 'asf-paris-la-folie-bessin-bordeaux-virsac' }, 3) === 18760, 'Vinci (ASF), Paris → Bordeaux : 146,10 € / 187,60 €')
  verifier(prixPassage({ barriere: 'asf-lyon-marseille-aix' }, 2) === 6030 && prixPassage({ barriere: 'asf-lyon-marseille-aix' }, 3) === 8170, 'Vinci (ASF), Lyon → Marseille : 60,30 € / 81,70 €')
  verifier(prixPassage({ barriere: 'sapn-montesson' }, 2) === 4570, 'A14, Montesson : un car à 2 essieux paie la classe 4 (45,70 €)')
  verifier(pp(COUTEVROULT, 'sanef-coutevroult-n15', 2) === null, 'case grise de la grille → aucun prix (pas de devinette)')
  verifier(pp(CHAMANT, POISSY, 2) === null && pp('inconnue', FRESNES, 2) === null, 'gares de réseaux différents ou inconnues → aucun prix')
  /* Dans un devis : Paris → Lille 220 km avec le trajet d'autoroute « paris_lille ». */
  const pl = (liaison: string | null, r = FIXE) => devis({ passagers: 50, jourDevis: '2026-12-01', jours: [{ date: '2027-02-10', heureDebut: H(8), segments: [service(30), { type: 'route' as const, trajet: { libelle: 'Paris → Lille', km: 220, minutesVoiture: 140, kmParPays: { FR: 220 }, peageVoiture: 20, liaisonPeage: liaison } }, attente(180), { type: 'route' as const, trajet: { libelle: 'Lille → Paris', km: 220, minutesVoiture: 140, kmParPays: { FR: 220 }, peageVoiture: 20, liaisonPeage: liaison } }, service(15)] }] }, r)
  const avec = pl('paris_lille')
  verifier(avec.ok && ligne(avec, 0, 'peages_reels')?.montant === 79.6 && !ligne(avec, 0, 'peages'), `aller-retour Paris ↔ Lille : 2 × 39,80 = 79,60 € de péages réels, plus d’estimation (obtenu ${avec.ok ? ligne(avec, 0, 'peages_reels')?.montant + ' / estimation ' + ligne(avec, 0, 'peages')?.montant : avec.raisons})`)
  const sans = pl(null)
  verifier(sans.ok && !ligne(sans, 0, 'peages_reels') && ligne(sans, 0, 'peages')?.montant > 0, 'sans trajet d’autoroute connu : l’estimation d’avant reste')
  const r3 = copie(); r3.categories.forEach((c: { essieux: number }) => { c.essieux = 3 })
  const trois = pl('paris_lille', r3)
  verifier(trois.ok && ligne(trois, 0, 'peages_reels')?.montant === 110.6, `car à 3 essieux : 2 × 55,30 = 110,60 € (obtenu ${trois.ok ? ligne(trois, 0, 'peages_reels')?.montant : trois.raisons})`)
  const inconnu = pl('nulle_part')
  verifier(!inconnu.ok && inconnu.raisons.some((m: string) => /trajet d'autoroute nulle_part inconnu/.test(m)), 'trajet d’autoroute inconnu → refus motivé')
  const rb = copie(); rb.liaisonsPeage[0].passages = [{ entree: 'sanef-coutevroult-n15', sortie: 'sanef-paris-noisy-le-grand-peage-de-coutevroult' }]
  verifier(problemesReglages(rb).some((m: string) => /absent des grilles/.test(m)), 'un trajet d’autoroute dont un passage n’est pas tarifé est signalé dans les réglages')
  verifier(problemesReglages(FIXE).length === 0, `les 22 trajets d’autoroute de départ sont tous tarifés (${problemesReglages(FIXE).join(' | ') || 'aucun problème'})`)
}

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
