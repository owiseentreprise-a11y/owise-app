/**
 * test-autocar-registre.mts — la lecture du registre national des transporteurs est-elle sûre ?
 *
 *   npx tsx scripts/test-autocar-registre.mts                      (fichiers fabriqués)
 *   npx tsx scripts/test-autocar-registre.mts --fichier=<Voyageurs.csv>   (+ le VRAI fichier de l'État)
 *
 * Lecture seule. Un mauvais lecteur suspendrait des autocaristes à tort, ou en laisserait passer
 * un sans licence : les deux erreurs sont cherchées.
 */
const { lireRegistre, etatAutocariste, decisionsRegistre, MOTIF_REGISTRE } = await import('../src/modules/autocar/registre')

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }
const leve = (f: () => unknown, motif: string) => { try { f(); return false } catch (e) { return String((e as Error).message).includes(motif) } }

const ENTETE = '"Situation au : 30/11/2026","Code_departement","Departement","SIRET","Raison_sociale","Categorie_juridique","Code_Postal","Commune","Siege_O_N","Gestionnaire_de_transport","Numero_LTI","Date_de_debut_de_validite_LTI","Date_de_fin_de_validite_LTI","Nombre_de_copies_LTI_valides","Numero_LC","Date_de_debut_de_validite_LC","Date_de_fin_de_validite_LC","Nombre_de_copies_LC_valides"'
type L = { dep?: string; siret: string; nom: string; siege?: 'O' | 'N'; lti?: [string, string, string, number]; lc?: [string, string, string, number] }
const ligne = (x: L) => [
  '', x.dep ?? '60', 'OISE', x.siret, x.nom, 'SAS', '60100', 'CREIL', x.siege ?? 'O', 'GESTIONNAIRE',
  ...(x.lti ? [x.lti[0], x.lti[1], x.lti[2], String(x.lti[3])] : ['', '', '', '0']),
  ...(x.lc ? [x.lc[0], x.lc[1], x.lc[2], String(x.lc[3])] : ['', '', '', '0']),
].map(v => `"${v.replace(/"/g, '""')}"`).join(',')
const fichier = (lignes: L[]) => [ENTETE, ...lignes.map(ligne)].join('\r\n') + '\r\n'
const lire = (lignes: L[]) => lireRegistre(fichier(lignes), 1)

const reg = lire([
  { siret: '11111111100011', nom: 'CARS EN RÈGLE', lc: ['2024 32 0000001', '01/01/2024', '31/12/2029', 4] },
  { siret: '22222222200011', nom: 'TAXI SEUL', lti: ['2023 84 0000002', '01/01/2023', '31/12/2033', 1] },
  { siret: '33333333300011', nom: 'LICENCE PÉRIMÉE', lc: ['2016 32 0000003', '01/01/2016', '30/11/2026', 3] },
  { siret: '44444444400011', nom: 'PAS ENCORE', lc: ['2026 32 0000004', '15/12/2026', '14/12/2036', 2] },
  { siret: '55555555500011', nom: 'SANS COPIE', lc: ['2025 32 0000005', '01/01/2025', '31/12/2035', 0] },
  /* Même SIREN, deux établissements : l'agence (non siège) a une LC qui finit plus tard. */
  { siret: '66666666600011', nom: 'GROUPE, SIÈGE "NORD"', siege: 'O', lc: ['2017 32 0000006', '01/01/2017', '31/12/2027', 10] },
  { siret: '66666666600029', nom: 'GROUPE AGENCE OISE', siege: 'N', dep: '60', lc: ['2022 32 0000007', '01/01/2022', '31/12/2032', 3] },
])
const JOUR = '2026-12-01'

console.log('\n— Lecture')
verifier(reg.situation_au === '2026-11-30', 'date de situation du fichier lue : 30/11/2026')
verifier(reg.entreprises.size === 6, '7 lignes, 6 entreprises : deux établissements du même SIREN regroupés')
verifier(reg.entreprises.get('666666666')?.raison_sociale === 'GROUPE, SIÈGE "NORD"', 'nom du SIÈGE retenu, virgule et guillemets dans le nom bien lus')
verifier(reg.entreprises.get('666666666')?.lc?.fin === '2032-12-31', 'la licence qui finit le plus tard est retenue (2032 plutôt que 2027)')

console.log('\n— Qui peut faire rouler un autocar le 1er décembre 2026 ?')
const e1 = etatAutocariste(reg, '111111111', JOUR)
verifier(e1.autorise && e1.copies === 4 && e1.numero_lc === '2024 32 0000001', 'licence communautaire valide, 4 copies : autorisé pour 4 cars')
const r = (siren: string) => { const e = etatAutocariste(reg, siren, JOUR); return e.autorise ? 'AUTORISÉ' : e.raison }
verifier(r('222222222').includes('moins de 10 places'), 'licence de transport intérieur seule (taxi, VTC) : PAS un autocariste')
verifier(r('333333333').includes('expirée le 2026-11-30'), 'licence expirée la veille : refusé')
verifier(etatAutocariste(reg, '333333333', '2026-11-30').autorise, 'la même licence le 30 novembre, son dernier jour : encore autorisé')
verifier(r('444444444').includes('à partir du 2026-12-15'), 'licence qui commence le 15 décembre : refusé aujourd\'hui')
verifier(etatAutocariste(reg, '444444444', '2026-12-15').autorise, '… et autorisé le 15 décembre')
verifier(r('555555555').includes('copie'), 'licence sans aucune copie valide : refusé')
verifier(r('999999999').includes('absent'), 'SIREN inconnu du registre : refusé')
const e6 = etatAutocariste(reg, '666666666', JOUR)
verifier(e6.autorise && e6.fin_lc === '2032-12-31', 'groupe à deux établissements : autorisé sur sa meilleure licence')

console.log('\n— Fichier douteux : on REFUSE de mettre à jour plutôt que de suspendre à tort')
verifier(leve(() => lireRegistre(fichier([{ siret: '11111111100011', nom: 'X' }]), 5000), 'tronqué'), 'fichier de 1 ligne alors qu\'on en attend des milliers : refusé')
verifier(leve(() => lireRegistre(fichier([{ siret: '11111111100011', nom: 'X' }]).replace('"Numero_LC"', '"Numero_licence"'), 1), 'colonne'), 'une colonne renommée par l\'État : refusé')
verifier(leve(() => lireRegistre(fichier([{ siret: '11111111100011', nom: 'X' }]).replace('Situation au', 'Etat au'), 1), 'en-tête'), 'en-tête changé : refusé')
const cent = Array.from({ length: 100 }, (_, i) => ({ siret: String(10000000000000 + i * 1000000), nom: 'C' + i, lc: ['N', '01/01/2024', '31/12/2029', 1] as [string, string, string, number] }))
const unMal = lire([...cent, { siret: '45142218200O27', nom: 'COQUILLE', lc: ['N', '01/01/2024', '31/12/2029', 2] }, { siret: 'ABC', nom: 'ILLISIBLE' }])
verifier(unMal.entreprises.has('451422182') && unMal.anomalies.length === 2, 'une lettre O dans la fin du SIRET : SIREN lu quand même, anomalie signalée ; SIRET sans chiffres : ligne écartée et signalée')
verifier(leve(() => lire([...cent, ...Array.from({ length: 3 }, (_, i) => ({ siret: 'X' + i, nom: 'MAL' }))]), 'fichier refusé'), '3 lignes illisibles sur 103 (plus de 1 %) : fichier refusé')
const dateMal = lire([...cent, { siret: '11111111100011', nom: 'DATE', lc: ['N', '2024-01-01', '31/12/2029', 1] }])
verifier(!dateMal.entreprises.has('111111111') && dateMal.anomalies.some(a => a.includes('date illisible')), 'date dans un autre format : ligne écartée et signalée, jamais devinée')
verifier(lireRegistre('﻿' + fichier([{ siret: '11111111100011', nom: 'X' }]), 1).entreprises.size === 1, 'marque d\'encodage en tête de fichier tolérée')

console.log('\n— Ce que le registre change pour les autocaristes inscrits')
const dec = decisionsRegistre(reg, [
  { id: 'ok', siren: '111111111', statut: 'verifie', motif_statut: null },
  { id: 'perime', siren: '333333333', statut: 'verifie', motif_statut: null },
  { id: 'revenu', siren: '111111111', statut: 'suspendu', motif_statut: MOTIF_REGISTRE + 'licence communautaire expirée le 2026-11-30' },
  { id: 'suspendu_admin', siren: '111111111', statut: 'suspendu', motif_statut: 'Plainte client : retard de 2 h' },
  { id: 'exclu', siren: '111111111', statut: 'exclu', motif_statut: 'Note moyenne 2,7' },
  { id: 'exclu_registre', siren: '111111111', statut: 'exclu', motif_statut: MOTIF_REGISTRE + 'licence expirée, puis exclu par l administrateur' },
  { id: 'attente', siren: '222222222', statut: 'en_attente', motif_statut: null },
], JOUR)
const d = (id: string) => dec.find(x => x.id === id)!
verifier(d('ok').statut === undefined && d('ok').copies_lc === 4 && d('ok').registre_lu_le === '2026-11-30', 'en règle : reste vérifié, 4 cars autorisés notés, date du registre notée')
verifier(d('perime').statut === 'suspendu' && (d('perime').motif_statut ?? '').includes('expirée'), 'licence expirée : SUSPENDU automatiquement, avec le motif')
verifier(d('revenu').statut === 'verifie', 'suspendu par le registre puis revenu en règle : réactivé automatiquement')
verifier(d('suspendu_admin').statut === undefined, 'suspendu par l\'administrateur : JAMAIS réactivé par le registre')
verifier(d('exclu_registre').statut === undefined, 'exclu après un motif du registre : jamais réactivé non plus')
verifier(d('exclu').statut === undefined, 'exclu : jamais réactivé par le registre')
verifier(d('attente').statut === undefined && !d('attente').au_registre, 'en attente, taxi seulement : reste en attente, marqué absent du registre')

const arg = process.argv.find(a => a.startsWith('--fichier='))
if (arg) {
  console.log('\n— Le VRAI fichier de l\'État')
  const { readFileSync } = await import('node:fs')
  const vrai = lireRegistre(readFileSync(arg.slice(10), 'utf8'))
  const tous = [...vrai.entreprises.values()]
  const autorises = tous.filter(e => etatAutocariste(vrai, e.siren, JOUR).autorise)
  verifier(tous.length > 10000, `${tous.length} entreprises lues (situation au ${vrai.situation_au}), ${vrai.anomalies.length} anomalie(s) de saisie : ${vrai.anomalies.join(' | ')}`)
  verifier(autorises.length > 2000 && autorises.length < tous.length / 2, `${autorises.length} autorisées à faire rouler des autocars`)
  const oise = autorises.filter(e => e.departement === '60')
  verifier(oise.length > 10, `${oise.length} autocaristes autorisés dont le siège est dans l'Oise`)
  verifier(etatAutocariste(vrai, '414125559', JOUR).autorise, 'Cars STEPA (Oise, SIREN 414 125 559) : autorisé')
}

console.log(`\n${ok} contrôles au vert, ${ko} au rouge`)
process.exit(ko ? 1 : 0)
