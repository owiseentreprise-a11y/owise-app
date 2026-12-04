import type { Metadata } from 'next'
import Link from 'next/link'
import { aujourdhuiParis } from '@/lib/heure'
import { formaterMontant } from '@/lib/montant'
import { annulationObligatoire, raisonsInadmissible, tauxCommission, commissionCentimes, TYPES_DOCUMENT } from '@/modules/autocar/plateforme'
import {
  admin, reglagesPlateforme, transporteurParJeton, documentsDe, versRegles, versDemande, photosDe,
  LIBELLE_PRESTATION, LIBELLE_DOCUMENT, type LigneDemande,
} from '../../serveur'
import { confirmerCarte, deposerPhotoAction, retirerPhotoAction } from '../actions'
import DepotPhotos from '../../DepotPhotos'
import { BoutonConditions, BoutonCarte, FormulaireDocument, FormulaireOffre, BoutonRetirer, DeclarationVoyage, BoutonVoyage } from './Interactions'

export const metadata: Metadata = { title: 'Espace autocariste | Owise', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const jourFr = (j: string) => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function EspacePartenaire({ params, searchParams }: { params: Promise<{ jeton: string }>; searchParams: Promise<{ carte?: string }> }) {
  const { jeton } = await params
  const { carte } = await searchParams
  let t = await transporteurParJeton(jeton)
  if (!t) return (
    <main className="ac-carte" style={{ maxWidth: 560 }}>
      <h2>Lien invalide ou remplacé</h2>
      <p className="ac-note">Ce lien n&apos;ouvre aucun espace. Si vous avez demandé un nouveau lien, seul le dernier fonctionne.</p>
      <Link className="ac-btn ac-btn-ligne" href="/autocar/partenaires">Recevoir un nouveau lien</Link>
    </main>
  )
  let carteMessage: string | null = null
  if (carte) {
    /* Ce message annonçait un prélèvement qui n'existe nulle part : les conditions ne
   prévoient que le virement à 30 jours (art. 9), et aucun code ne débite cette carte.
   Relecture juridique du 2026-12-04. */
    carteMessage = (await confirmerCarte(jeton, carte)) ? 'Carte enregistrée. Aucune somme n\'y est prélevée : les commissions vous sont facturées et payables par virement à 30 jours.' : 'La carte n\'a pas pu être confirmée. Réessayez.'
    t = (await transporteurParJeton(jeton))!
  }

  const jour = aujourdhuiParis()
  const r = await reglagesPlateforme()
  const docs = await documentsDe(t.id)
  const regles = versRegles(t, docs)
  const db = admin()

  /* Ce qui manque avant de recevoir des demandes. */
  const docsValides = new Set(regles.documents.map(d => d.type))
  const enAttente = new Set(docs.filter(d => !d.valide && !d.verifie_le).map(d => d.type))
  const etapes = [
    { fait: t.cgu_version === r.cgu_transporteur_version, texte: 'Conditions en vigueur acceptées' },
    { fait: t.au_registre, texte: t.au_registre ? `Licence communautaire vérifiée au registre (${t.copies_lc} car(s) autorisé(s))` : 'Licence communautaire non trouvée au registre national' },
    { fait: r.documents_obligatoires.every(d => docsValides.has(d)), texte: 'Pièces déposées et vérifiées' },
    ...(r.carte_obligatoire ? [{ fait: t.moyen_paiement_ok, texte: 'Carte enregistrée pour la commission' }] : []),
    { fait: t.statut === 'verifie', texte: t.statut === 'verifie' ? 'Compte validé' : t.statut === 'en_attente' ? 'Validation par Owise' : `Compte ${t.statut}${t.motif_statut ? ` — ${t.motif_statut}` : ''}` },
  ]
  const pret = etapes.every(e => e.fait)

  /* Demandes ouvertes de ses départements, filtrées par les MÊMES règles que l'envoi. */
  const { data: ouvertes } = await db.from('autocar_demandes').select('*').eq('etat', 'ouverte').in('departement_depart', t.departements.length ? t.departements : ['—']).gte('jour_depart', jour).order('jour_depart')
  const { data: mesOffres } = await db.from('autocar_offres').select('*, demande:autocar_demandes(*), commission:autocar_commissions(*)').eq('transporteur_id', t.id).order('recue_le', { ascending: false })
  const dejaRepondu = new Set((mesOffres ?? []).map(o => o.demande_id as string))
  const aRepondre = ((ouvertes ?? []) as LigneDemande[]).filter(d => !dejaRepondu.has(d.id) && raisonsInadmissible(r, regles, versDemande(d), jour).length === 0)

  return (
    <main className="ac-pile">
      <div>
        <p className="ac-sur">Espace autocariste</p>
        <h1 style={{ fontSize: 'clamp(28px,4vw,40px)' }}>{t.raison_sociale}</h1>
        <p className="ac-petit">SIREN {t.siren} · départements {t.departements.join(', ')} · {t.nb_vehicules} car(s), {t.places_max} places au plus</p>
      </div>
      {carteMessage && <div className={carteMessage.startsWith('Carte') ? 'ac-ok' : 'ac-erreurs'} role="status">{carteMessage}</div>}

      <div className="ac-grille ac-grille-2">
        <section className="ac-carte">
          <h2>{pret ? 'Demandes à chiffrer' : 'Avant de recevoir des demandes'}</h2>
          {!pret && (
            <ol className="ac-etapes" style={{ marginTop: 14 }}>
              {etapes.map(e => <li key={e.texte} className={e.fait ? 'fait' : ''}><span>{e.texte}</span></li>)}
            </ol>
          )}
          {pret && aRepondre.length === 0 && <p className="ac-note">Aucune demande en attente dans vos départements. Chaque nouvelle demande vous est aussi envoyée par e-mail.</p>}
          {pret && aRepondre.length > 0 && (
            <ul className="ac-liste" style={{ marginTop: 12 }}>
              {aRepondre.map(d => {
                const prog = d.programme as { depart?: string; arrivee?: string; resume?: string }
                return (
                  <li key={d.id} className="ac-ligne" style={{ display: 'block' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <h3>{LIBELLE_PRESTATION[d.type_prestation]} · {d.passagers} passagers</h3>
                      <span className="ac-chiffre ac-petit">{d.reference}</span>
                    </div>
                    <dl className="ac-kv">
                      <dt>Départ</dt><dd>{jourFr(d.jour_depart)}{prog.depart ? ` — ${prog.depart}` : ''}</dd>
                      <dt>Retour</dt><dd>{jourFr(d.jour_retour)}{prog.arrivee ? ` — ${prog.arrivee}` : ''}</dd>
                      {prog.resume && <><dt>Programme</dt><dd>{prog.resume}</dd></>}
                      <dt>Commission</dt><dd>{String(tauxCommission(r, versDemande(d))).replace('.', ',')} % du prix TTC, si le voyage a lieu</dd>
                    </dl>
                    <FormulaireOffre jeton={jeton} demandeId={d.id} jourDepart={d.jour_depart} demain={jour} annulationRequise={annulationObligatoire(versDemande(d))} />
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <aside className="ac-pile">
          {t.cgu_version !== r.cgu_transporteur_version && (
            <section className="ac-carte"><h3>Nouvelles conditions</h3><p className="ac-note">Elles doivent être acceptées pour recevoir des demandes.</p><BoutonConditions jeton={jeton} /></section>
          )}
          {r.carte_obligatoire && <section className="ac-carte">
            <h3>Carte pour la commission</h3>
            <p className="ac-note">{t.moyen_paiement_ok ? 'Enregistrée. Aucune somme n’y est prélevée : les commissions sont payables par virement.' : 'Aucune carte : vous ne recevez pas de demandes.'}</p>
            <BoutonCarte jeton={jeton} libelle={t.moyen_paiement_ok ? 'Changer de carte' : 'Enregistrer une carte'} />
          </section>}
          <section className="ac-carte">
            <h3>Photos de vos cars</h3>
            <DepotPhotos depot={deposerPhotoAction.bind(null, jeton)} retirer={retirerPhotoAction.bind(null, jeton)} photos={await photosDe(t.id)} />
          </section>
          <section className="ac-carte">
            <h3>Vos pièces</h3>
            <ul className="ac-liste" style={{ marginTop: 10 }}>
              {TYPES_DOCUMENT.filter(ty => r.documents_obligatoires.includes(ty)).map(ty => {
                const v = regles.documents.find(d => d.type === ty)
                return (
                  <li key={ty} className="ac-ligne">
                    <span style={{ fontSize: 13 }}>{LIBELLE_DOCUMENT[ty]}</span>
                    {v ? <span className="ac-pastille ac-p-vert">Vérifiée{v.expire_le ? ` · ${v.expire_le.split('-').reverse().join('/')}` : ''}</span>
                      : enAttente.has(ty) ? <span className="ac-pastille ac-p-bleu">En vérification</span>
                      : <span className="ac-pastille ac-p-ambre">À déposer</span>}
                  </li>
                )
              })}
            </ul>
            <FormulaireDocument jeton={jeton} types={r.documents_obligatoires.map(ty => ({ code: ty, libelle: LIBELLE_DOCUMENT[ty] }))} />
          </section>
        </aside>
      </div>

      <section className="ac-carte">
        <h2>Vos offres</h2>
        {!mesOffres?.length && <p className="ac-note">Aucune offre pour l&apos;instant.</p>}
        <ul className="ac-liste" style={{ marginTop: 12 }}>
          {(mesOffres ?? []).map(o => {
            const d = o.demande as LigneDemande
            const c = (Array.isArray(o.commission) ? o.commission[0] : o.commission) as { montant_centimes: number; transporteur_dit: string | null; etat: string } | null
            const pastille = ({ envoyee: ['ac-p-bleu', 'Envoyée'], vue: ['ac-p-bleu', 'Vue par le client'], acceptee: ['ac-p-vert', 'Acceptée'], refusee: ['', 'Non retenue'], expiree: ['', 'Expirée'], retiree: ['', 'Retirée'] } as Record<string, [string, string]>)[o.etat as string]
            return (
              <li key={o.id} className="ac-ligne" style={{ display: 'block' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <h3>{d.reference} · {LIBELLE_PRESTATION[d.type_prestation]} · {jourFr(d.jour_depart)}</h3>
                  <span className={`ac-pastille ${pastille[0]}`}>{pastille[1]}</span>
                </div>
                <p className="ac-note" style={{ margin: '6px 0' }}><span className="ac-chiffre">{formaterMontant(o.prix_ttc_centimes / 100)}</span> TTC · valable jusqu&apos;au {(o.valable_jusqu_au as string).split('-').reverse().join('/')}</p>
                {o.etat === 'acceptee' && (
                  <dl className="ac-kv">
                    <dt>Client</dt><dd>{d.client_nom}</dd>
                    <dt>E-mail</dt><dd><a href={`mailto:${d.client_email}`} style={{ color: 'var(--gold, #C9A84C)' }}>{d.client_email}</a></dd>
                    {d.client_telephone && <><dt>Téléphone</dt><dd><a href={`tel:${d.client_telephone}`} style={{ color: 'var(--gold, #C9A84C)' }}>{d.client_telephone}</a></dd></>}
                    <dt>Commission</dt><dd className="ac-chiffre">{formaterMontant((c?.montant_centimes ?? commissionCentimes(o.prix_ttc_centimes, tauxCommission(r, versDemande(d)))) / 100)}</dd>
                  </dl>
                )}
                {(o.etat === 'envoyee' || o.etat === 'vue') && <BoutonRetirer jeton={jeton} offreId={o.id} />}
                {o.etat === 'acceptee' && d.jour_depart >= jour && (<>
                  <p className="ac-petit" style={{ margin: '6px 0' }}>{o.voyage_donne_le ? `Conducteur annoncé : ${o.voyage_conducteur} · ${o.voyage_plaque}.` : 'Au plus tard la veille : prénom du conducteur, immatriculation et numéro du jour, pour le client.'}</p>
                  <BoutonVoyage jeton={jeton} offreId={o.id} fait={!!o.voyage_donne_le} />
                </>)}
                {o.etat === 'acceptee' && c && !c.transporteur_dit && d.jour_retour < jour && <DeclarationVoyage jeton={jeton} offreId={o.id} />}
                {o.etat === 'acceptee' && c?.transporteur_dit && <p className="ac-petit">Voyage déclaré {c.transporteur_dit === 'realise' ? 'réalisé' : 'non réalisé'}.</p>}
              </li>
            )
          })}
        </ul>
      </section>
    </main>
  )
}
