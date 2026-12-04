/**
 * Relances automatiques de la plateforme autocar — une fois par jour.
 *
 * Les RÈGLES sont dans src/modules/autocar/relances-plateforme.ts (qui relancer,
 * quand) ; ce fichier photographie la base, envoie, puis inscrit la clé dans
 * autocar_relances_envoyees. Une clé n'est inscrite QUE si l'e-mail est parti :
 * un échec est retenté le lendemain, une réussite ne repart jamais.
 *
 * Fait aussi prendre effet les fins de participation notifiées avec préavis
 * (conditions des autocaristes, art. 12 ; règlement (UE) 2019/1150, art. 4).
 */
import { NextResponse } from 'next/server'
import { aujourdhuiParis, decalerJour, jourParis } from '@/lib/heure'
import { formaterMontant } from '@/lib/montant'
import {
  envoyerRappelSollicitationAutocariste, envoyerRappelConfirmationPrix, envoyerAdminDemandeSansOffre,
  envoyerOffreBientotExpireeClient, envoyerVoyageADeclarer, envoyerRelanceCommission, envoyerAdminCommissionImpayee,
  envoyerInfosVoyageDemandees, envoyerAdminInfosVoyageManquantes, envoyerInfosVoyageClient,
} from '@/lib/email'
import { relancesDues, type Relance } from '@/modules/autocar/relances-plateforme'
import { joursEntre } from '@/modules/autocar/reglages'
import { delaiAnnonceHeures, offreVisibleClient, type Offre, type OrigineOffre } from '@/modules/autocar/plateforme'
import { appliquerConservation } from '@/app/autocar/conservation-serveur'
import { admin, SITE, nouveauJeton, reglagesPlateforme, versDemande, lignesDemande, type LigneDemande } from '@/app/autocar/serveur'

export const dynamic = 'force-dynamic'

const fr = (j: string) => j.split('-').reverse().join('/')

export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const db = admin()
  const rp = await reglagesPlateforme()
  const jour = aujourdhuiParis()

  /* 1. Fins de participation arrivées à échéance. */
  const { data: fins } = await db.from('autocar_transporteurs').update({ statut: 'exclu' })
    .lte('fin_participation_le', jour).neq('statut', 'exclu').select('id')

  /* 2. La photographie. Fenêtre large : 120 jours en arrière suffisent à tout ce qu'une relance peut viser. */
  const depuis = decalerJour(jour, -120)
  const [{ data: demandes }, { data: sollicitations }, { data: offres }, { data: commissions }, { data: envoyees }] = await Promise.all([
    db.from('autocar_demandes').select('*').gte('jour_retour', depuis),
    db.from('autocar_sollicitations').select('id, demande_id, transporteur_id, canal, envoyee_le, reponse'),
    db.from('autocar_offres').select('id, demande_id, transporteur_id, prix_ttc_centimes, valable_jusqu_au, etat, origine, confirmee_le, recue_le, voyage_conducteur, voyage_plaque, voyage_modele, voyage_telephone, voyage_lieu, voyage_donne_le'),
    db.from('autocar_commissions').select('id, etat, transporteur_dit, client_dit, echeance, facture_numero, montant_centimes, offre:autocar_offres(transporteur_id, demande_id)').not('etat', 'in', '(payee,annulee)'),
    db.from('autocar_relances_envoyees').select('cle'),
  ])
  const lesDemandes = (demandes ?? []) as LigneDemande[]
  const parDemande = new Map(lesDemandes.map(d => [d.id, d]))
  type InfosOffre = { voyage_conducteur: string | null; voyage_plaque: string | null; voyage_modele: string | null; voyage_telephone: string | null; voyage_lieu: string | null; voyage_donne_le: string | null }
  const lesOffres = (offres ?? []) as (Offre & InfosOffre & { id: string; demande_id: string; transporteur_id: string; origine: OrigineOffre; confirmee_le: string | null; recue_le: string })[]
  const offreDe = (demandeId: string, transporteurId: string) => lesOffres.find(o => o.demande_id === demandeId && o.transporteur_id === transporteurId)
  const visibles = (demandeId: string) => lesOffres.filter(o => o.demande_id === demandeId && offreVisibleClient(o, jour))
  const lesCommissions = (commissions ?? []).map(c => ({ ...c, offre: c.offre as unknown as { transporteur_id: string; demande_id: string } }))

  const dues = relancesDues({
    aujourdhui: jour,
    confirmationTaciteJours: rp.confirmation_tacite_jours,
    demandes: lesDemandes.map(d => ({
      id: d.id, etat: d.etat, creeLe: jourParis(d.cree_le), jourDepart: d.jour_depart,
      delaiHeures: delaiAnnonceHeures(rp, versDemande(d)),
      validitesOffresVisibles: visibles(d.id).map(o => o.valable_jusqu_au),
    })),
    sollicitations: (sollicitations ?? []).filter(s => parDemande.has(s.demande_id)).map(s => ({
      id: s.id, demandeId: s.demande_id, canal: s.canal, envoyeeLe: jourParis(s.envoyee_le),
      repondu: !!s.reponse || !!offreDe(s.demande_id, s.transporteur_id),
    })),
    prixAConfirmer: lesOffres.filter(o => o.origine === 'saisie_exploitant' && !o.confirmee_le && o.etat === 'envoyee')
      .map(o => ({ offreId: o.id, demandeId: o.demande_id, saisiLe: jourParis(o.recue_le) })),
    commissions: lesCommissions.filter(c => parDemande.has(c.offre.demande_id)).map(c => ({
      id: c.id, jourRetour: parDemande.get(c.offre.demande_id)!.jour_retour, etat: c.etat,
      transporteurDit: c.transporteur_dit, clientDit: c.client_dit, echeance: c.echeance,
    })),
    voyages: lesOffres.filter(o => o.etat === 'acceptee' && parDemande.get(o.demande_id)?.etat === 'offre_acceptee')
      .map(o => ({ offreId: o.id, jourDepart: parDemande.get(o.demande_id)!.jour_depart, infosDonnees: !!o.voyage_donne_le && !!o.voyage_conducteur })),
    dejaEnvoyees: new Set((envoyees ?? []).map(e => e.cle)),
  })

  const transporteur = async (id: string) => (await db.from('autocar_transporteurs').select('email, raison_sociale, telephone').eq('id', id).single()).data

  async function envoyer(r: Relance): Promise<boolean> {
    switch (r.type) {
      case 'sollicitation_sans_reponse': {
        const s = sollicitations!.find(x => x.id === r.cible)!
        const d = parDemande.get(s.demande_id)!
        const t = await transporteur(s.transporteur_id)
        if (!t) return false
        /* Seule l'empreinte du premier lien est connue : on en émet un nouveau, qui ne
           remplace l'ancien QUE si l'e-mail est parti — sinon l'autocariste perdrait le
           seul lien valable qu'il a. */
        const { jeton, hash } = nouveauJeton()
        const parti = await envoyerRappelSollicitationAutocariste({ email: t.email, raisonSociale: t.raison_sociale, reference: d.reference, lignes: lignesDemande(d), lien: `${SITE}/autocar/repondre/${jeton}` })
        if (parti) await db.from('autocar_sollicitations').update({ jeton_hash: hash }).eq('id', s.id)
        return parti
      }
      case 'prix_a_confirmer': {
        const o = lesOffres.find(x => x.id === r.cible)!
        const d = parDemande.get(o.demande_id)!
        const t = await transporteur(o.transporteur_id)
        if (!t) return false
        const { jeton, hash } = nouveauJeton()
        const parti = await envoyerRappelConfirmationPrix({ email: t.email, raisonSociale: t.raison_sociale, reference: d.reference, prix: formaterMontant(o.prix_ttc_centimes / 100), lien: `${SITE}/autocar/confirmer/${jeton}` })
        if (parti) await db.from('autocar_offres').update({ jeton_confirmation_hash: hash }).eq('id', o.id)
        return parti
      }
      case 'demande_sans_offre': {
        const d = parDemande.get(r.cible)!
        return envoyerAdminDemandeSansOffre({ reference: d.reference, lignes: lignesDemande(d) })
      }
      case 'offre_bientot_expiree': {
        const d = parDemande.get(r.cible)!
        const prochaine = visibles(d.id).map(o => o.valable_jusqu_au).filter(v => v >= jour).sort()[0]
        return envoyerOffreBientotExpireeClient({ email: d.client_email, nom: d.client_nom, reference: d.reference, expireLe: fr(prochaine), lien: `${SITE}/autocar/offres/${d.jeton_acces}` })
      }
      case 'voyage_a_declarer':
      case 'voyage_a_declarer_dernier': {
        const c = lesCommissions.find(x => x.id === r.cible)!
        const d = parDemande.get(c.offre.demande_id)!
        const reputeLe = fr(decalerJour(d.jour_retour, rp.confirmation_tacite_jours))
        if (r.destinataire === 'client') {
          return envoyerVoyageADeclarer({ email: d.client_email, nom: d.client_nom, reference: d.reference, role: 'client', jourRetour: fr(d.jour_retour), reputeLe, lien: `${SITE}/autocar/offres/${d.jeton_acces}` })
        }
        const t = await transporteur(c.offre.transporteur_id)
        return !!t && envoyerVoyageADeclarer({ email: t.email, nom: t.raison_sociale, reference: d.reference, role: 'autocariste', jourRetour: fr(d.jour_retour), reputeLe, dernier: r.type === 'voyage_a_declarer_dernier' })
      }
      case 'infos_voyage_demande':
      case 'infos_voyage_rappel': {
        const o = lesOffres.find(x => x.id === r.cible)!
        const d = parDemande.get(o.demande_id)!
        const t = await transporteur(o.transporteur_id)
        if (!t) return false
        /* Comme pour les sollicitations : le nouveau lien ne remplace l'ancien QUE si l'e-mail est parti. */
        const { jeton, hash } = nouveauJeton()
        const parti = await envoyerInfosVoyageDemandees({ email: t.email, raisonSociale: t.raison_sociale, reference: d.reference, jourDepart: fr(d.jour_depart), lien: `${SITE}/autocar/voyage/${jeton}`, rappel: r.type === 'infos_voyage_rappel' })
        if (parti) await db.from('autocar_offres').update({ jeton_voyage_hash: hash }).eq('id', o.id)
        return parti
      }
      case 'infos_voyage_alerte': {
        const o = lesOffres.find(x => x.id === r.cible)!
        const d = parDemande.get(o.demande_id)!
        const t = await transporteur(o.transporteur_id)
        return envoyerAdminInfosVoyageManquantes({ reference: d.reference, raisonSociale: t?.raison_sociale ?? '(autocariste inconnu)', telephone: t?.telephone ?? null, jourDepart: fr(d.jour_depart) })
      }
      case 'infos_voyage_client': {
        const o = lesOffres.find(x => x.id === r.cible)!
        const d = parDemande.get(o.demande_id)!
        const t = await transporteur(o.transporteur_id)
        if (!t || !o.voyage_conducteur || !o.voyage_plaque || !o.voyage_telephone) return false
        const parti = await envoyerInfosVoyageClient({
          email: d.client_email, nom: d.client_nom, reference: d.reference, autocariste: t.raison_sociale, jourDepart: fr(d.jour_depart),
          conducteur: o.voyage_conducteur, plaque: o.voyage_plaque, modele: o.voyage_modele, telephone: o.voyage_telephone, lieu: o.voyage_lieu,
          lien: `${SITE}/autocar/offres/${d.jeton_acces}`, miseAJour: false,
        })
        if (parti) await db.from('autocar_offres').update({ voyage_client_prevenu_le: new Date().toISOString() }).eq('id', o.id)
        return parti
      }
      case 'commission_impayee':
      case 'commission_impayee_second':
      case 'commission_impayee_alerte': {
        const c = lesCommissions.find(x => x.id === r.cible)!
        if (!c.facture_numero || !c.echeance) return false
        const { data: f } = await db.from('factures').select('id, statut, montant_ttc').eq('numero', c.facture_numero).single()
        if (!f || f.statut === 'payee') return false
        const t = await transporteur(c.offre.transporteur_id)
        if (!t) return false
        const joursRetard = joursEntre(String(c.echeance).slice(0, 10), jour)
        if (r.type === 'commission_impayee_alerte') {
          return envoyerAdminCommissionImpayee({ raisonSociale: t.raison_sociale, numero: c.facture_numero, montant: Number(f.montant_ttc), joursRetard })
        }
        return envoyerRelanceCommission({ email: t.email, raisonSociale: t.raison_sociale, numero: c.facture_numero, montant: Number(f.montant_ttc), echeance: fr(String(c.echeance)), joursRetard, second: r.type === 'commission_impayee_second', factureId: f.id })
      }
    }
  }

  const resultats: { cle: string; envoye: boolean }[] = []
  for (const r of dues) {
    let envoye = false
    try { envoye = await envoyer(r) } catch (e) { console.error(`[AUTOCAR RELANCE] ${r.cle} :`, e) }
    if (envoye) await db.from('autocar_relances_envoyees').insert({ cle: r.cle, destinataire: r.destinataire })
    resultats.push({ cle: r.cle, envoye })
  }

  /* 3. Durées de conservation promises par les conditions (clients art. 12, autocaristes art. 11). */
  const conservation = await appliquerConservation(jour)
  if (conservation.erreurs.length) console.error('[AUTOCAR CONSERVATION]', conservation.erreurs.join(' | '))

  return NextResponse.json({
    jour, finsDeParticipation: fins?.length ?? 0, dues: dues.length, envoyees: resultats.filter(r => r.envoye).length, resultats,
    conservation: {
      demandesSupprimees: conservation.demandesASupprimer.length, demandesEffacees: conservation.demandesAEffacer.length,
      autocaristesEffaces: conservation.transporteursAEffacer.length, autocaristesSupprimes: conservation.transporteursASupprimer.length,
      infosConducteurEffacees: conservation.infosVoyageAEffacer.length,
      erreurs: conservation.erreurs,
    },
  })
}
