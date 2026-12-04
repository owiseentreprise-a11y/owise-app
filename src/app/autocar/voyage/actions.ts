'use server'
/**
 * La veille du départ (lot 1) : l'autocariste choisi indique qui conduit, quel car, quel numéro
 * appeler le jour même. Le lien est personnel (empreinte dans autocar_offres.jeton_voyage_hash) ;
 * chaque relance en émet un nouveau, qui remplace l'ancien.
 *
 * Le client est prévenu :
 *  - par le cron, la veille (relance veil:<offre>:client), si l'autocariste a répondu plus tôt ;
 *  - AUSSITÔT, si l'autocariste répond la veille ou le jour même (le cron est peut-être déjà passé) ;
 *  - AUSSITÔT, si l'autocariste MODIFIE des informations que le client a déjà reçues.
 */
import { aujourdhuiParis } from '@/lib/heure'
import { envoyerInfosVoyageClient } from '@/lib/email'
import { erreursInfosVoyage, normaliserPlaque, type InfosVoyage } from '@/modules/autocar/plateforme'
import { joursEntre } from '@/modules/autocar/reglages'
import { admin, SITE, offreParJetonVoyage } from '../serveur'

type R = { ok: true; clientPrevenu: boolean } | { ok: false; erreurs: string[] }

export async function enregistrerInfosVoyageAction(jeton: string, saisie: InfosVoyage): Promise<R> {
  const o = await offreParJetonVoyage(jeton)
  if (!o) return { ok: false, erreurs: ['Lien invalide ou remplacé par un lien plus récent : utilisez le dernier e-mail reçu.'] }
  const d = o.demande as { id: string; reference: string; jour_depart: string; client_email: string; client_nom: string; jeton_acces: string; etat: string }
  const jour = aujourdhuiParis()
  if (d.etat !== 'offre_acceptee' || d.jour_depart < jour) return { ok: false, erreurs: ['Ce voyage est déjà parti : les informations ne peuvent plus être changées ici.'] }
  const e = erreursInfosVoyage(saisie)
  if (e.length) return { ok: false, erreurs: e }

  const nouvelles = {
    voyage_conducteur: saisie.conducteur.trim(), voyage_plaque: normaliserPlaque(saisie.plaque),
    voyage_modele: saisie.modele.trim() || null, voyage_telephone: saisie.telephone.trim(), voyage_lieu: saisie.lieu.trim() || null,
  }
  const change = (['voyage_conducteur', 'voyage_plaque', 'voyage_modele', 'voyage_telephone', 'voyage_lieu'] as const).some(k => (o[k] ?? null) !== nouvelles[k])
  const db = admin()
  const { error } = await db.from('autocar_offres').update({ ...nouvelles, voyage_donne_le: new Date().toISOString() }).eq('id', o.id)
  if (error) return { ok: false, erreurs: ['Enregistrement impossible. Réessayez.'] }

  const dejaPrevenu = !!o.voyage_client_prevenu_le
  const imminent = joursEntre(jour, d.jour_depart) <= 1
  if (!(dejaPrevenu ? change : imminent)) return { ok: true, clientPrevenu: false }

  const parti = await envoyerInfosVoyageClient({
    email: d.client_email, nom: d.client_nom, reference: d.reference, autocariste: (o.transporteur as { raison_sociale: string }).raison_sociale,
    jourDepart: d.jour_depart.split('-').reverse().join('/'), conducteur: nouvelles.voyage_conducteur, plaque: nouvelles.voyage_plaque,
    modele: nouvelles.voyage_modele, telephone: nouvelles.voyage_telephone, lieu: nouvelles.voyage_lieu,
    lien: `${SITE}/autocar/offres/${d.jeton_acces}`, miseAJour: dejaPrevenu,
  })
  if (parti) {
    await db.from('autocar_offres').update({ voyage_client_prevenu_le: new Date().toISOString() }).eq('id', o.id)
    /* Le cron ne renverra pas le message de la veille : il est parti. */
    await db.from('autocar_relances_envoyees').upsert({ cle: `veil:${o.id}:client`, destinataire: 'client' }, { onConflict: 'cle', ignoreDuplicates: true })
  }
  return { ok: true, clientPrevenu: parti }
}
