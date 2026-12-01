/**
 * Essai RÉEL du document de facture de commission autocariste.
 *
 * ÉCRIT EN BASE (table factures), puis EFFACE ce qu'il a créé — et seulement ça.
 * La ligne d'essai porte le numéro « ESSAI-AC-… », hors de la série OW-AAAAMM-NNNN :
 * genererNumeroFacture() ne la voit pas, aucun numéro réel n'est consommé et la
 * numérotation continue des vraies factures n'est pas touchée.
 *
 * Vérifie, sur le PDF réellement produit (celui joint à l'e-mail) : le bloc client
 * vient de `factures.destinataire` (nom, adresse, SIREN), la ligne de commission,
 * le montant au format français, le délai de CETTE facture (30 jours, pas le
 * réglage général de 15), le taux de pénalités BCE + 10 points, la franchise de TVA.
 *
 * Usage : npx tsx scripts/essai-facture-commission.mts
 */
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { lireTextePdf } = await import('./lire-pdf.mjs')
const { createAdminClient } = await import('../src/lib/supabase/admin')
const { chargerDocumentFacture } = await import('../src/lib/facture-document')
const { rendreFacturePdf, nettoyerPourPdf } = await import('../src/lib/facture-pdf')
const { aujourdhuiParis, decalerJour } = await import('../src/lib/heure')

let ok = 0
const echecs: string[] = []
const verifier = (c: boolean, m: string) => { if (c) ok++; else echecs.push(m) }
const plat = (s: string) => nettoyerPourPdf(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase()

const db = createAdminClient()
const numero = `ESSAI-AC-${randomBytes(3).toString('hex').toUpperCase()}`
const jour = aujourdhuiParis()
const libelle = 'Commission de mise en relation (prestation de services) — demande AC-270310-ESSAI, voyage du 10/03/2027 — 15 % de 1 240,00 € TTC'

const { data: f, error } = await db.from('factures').insert({
  client_id: null, numero, statut: 'en_attente', montant_ht: 186, tva: 0, montant_ttc: 186,
  notes: `${libelle}|186`, date_emission: jour, date_echeance: `${decalerJour(jour, 30)}T12:00:00+01:00`,
  destinataire: { nom: 'AUTOCARS ESSAI SARL', adresse: '12 place de la Gare, 60100 Creil, SIREN 552 100 554', email: 'essai@example.invalid' },
}).select('id').single()
if (error || !f) { console.error('Insertion impossible :', error?.message); process.exit(1) }

try {
  const doc = await chargerDocumentFacture(f.id)
  verifier(!!doc, 'le document se charge')
  if (doc) {
    verifier(doc.client.nom === 'AUTOCARS ESSAI SARL', `bloc client : nom (${doc.client.nom})`)
    verifier(doc.client.email === 'essai@example.invalid', 'bloc client : e-mail du destinataire')
    verifier(doc.delaiPaiement === 30, `délai imprimé = délai de cette facture (${doc.delaiPaiement})`)
    verifier(doc.lignes.length === 1 && doc.lignes[0].libelle === libelle && doc.lignes[0].montantHt === 186, 'une ligne : la commission')
    verifier(doc.mentionTva === 'non applicable', 'TVA non applicable')
    const txt = plat(lireTextePdf(await rendreFacturePdf(doc)))
    for (const [attendu, quoi] of [
      ['autocars essai sarl', 'nom de l’autocariste'],
      ['siren 552 100 554', 'SIREN de l’autocariste'],
      ['60100 creil', 'adresse du siège'],
      ['commission de mise en relation', 'nature de la prestation'],
      ['ac-270310-essai', 'référence de la demande'],
      ['186,00', 'montant au format français'],
      ['sous 30 jours', 'délai de paiement de 30 jours'],
      ['majore de 10 points', 'pénalités : BCE + 10 points'],
      ['293 b', 'franchise de TVA'],
      [numero.toLowerCase(), 'numéro de facture'],
    ] as const) verifier(txt.includes(attendu), `PDF : ${quoi}`)
    verifier(!txt.includes('taux legal'), 'PDF : plus de « taux légal »')
    verifier(!txt.includes('sous 15 jours'), 'PDF : pas le délai général de 15 jours')
  }
} finally {
  await db.from('factures').delete().eq('id', f.id).like('numero', 'ESSAI-AC-%')
  const { data: reste } = await db.from('factures').select('id').eq('id', f.id)
  verifier(!reste?.length, 'la facture d’essai est effacée (et elle seule)')
}

console.log(`${ok} contrôles au vert${echecs.length ? `, ${echecs.length} ÉCHEC(S)` : ''}`)
for (const e of echecs) console.log('  ✗ ' + e)
process.exit(echecs.length ? 1 : 0)
