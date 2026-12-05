import type { Metadata } from 'next'
import { aujourdhuiParis, decalerJour } from '@/lib/heure'
import { formaterMontant } from '@/lib/montant'
import { classerOffres, offreVisibleClient, CRITERES_CLASSEMENT, delaiAnnonceHeures, lignesDetailVisibles, sommeDetail, LIBELLE_EQUIPEMENT, type Offre, type OrigineOffre, type DetailPrix, type Equipement, ANNULATION_CONTRAT_TYPE, MENTION_AVIS, qualificationVide, type Qualification } from '@/modules/autocar/plateforme'
import { admin, reglagesPlateforme, versDemande, fichesConfiance, LIBELLE_PRESTATION, type LigneDemande, type FicheConfiance } from '../../serveur'
import AccepterOffre from './AccepterOffre'
import AvisVoyage from './AvisVoyage'
import MieuxVousAider from './MieuxVousAider'

export const metadata: Metadata = { title: 'Vos offres d’autocar | Owise', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const jourFr = (j: string) => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function PageOffres({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const db = admin()
  const { data: d } = /^[A-Za-z0-9_-]{20,60}$/.test(jeton) ? await db.from('autocar_demandes').select('*').eq('jeton_acces', jeton).maybeSingle() : { data: null }
  if (!d) return <main className="ac-carte" style={{ maxWidth: 560 }}><h2>Lien invalide</h2><p className="ac-note">Ce lien ne correspond à aucune demande.</p></main>
  const demande = d as LigneDemande
  const prog = demande.programme as { depart?: string; arrivee?: string; heure_aller?: string; heure_retour?: string | null; resume?: string | null; hors_france?: boolean }
  const jour = aujourdhuiParis()
  const rp = await reglagesPlateforme()

  const { data: brutes } = await db.from('autocar_offres').select('*, transporteur:autocar_transporteurs(raison_sociale, siren, copies_lc, numero_registre)').eq('demande_id', demande.id)
  type O = Offre & {
    origine: OrigineOffre; confirmee_le: string | null; message: string | null; inclus: string | null; paiement: string | null; annulation: string | null
    detail_prix: DetailPrix | null; equipements: Equipement[] | null
    voyage_conducteur: string | null; voyage_plaque: string | null; voyage_modele: string | null; voyage_telephone: string | null; voyage_lieu: string | null
    transporteur: { raison_sociale: string; siren: string; copies_lc: number; numero_registre: string | null }
  }
  const fiches = await fichesConfiance([...new Set((brutes ?? []).map(o => o.transporteur_id as string))])
  /* La VRAIE note des clients sert au classement annoncé (prix, puis note, puis arrivée). */
  const toutes = ((brutes ?? []) as O[]).map(o => ({ ...o, note: fiches.get(o.transporteur_id)?.note ?? null, nb_avis: fiches.get(o.transporteur_id)?.nbAvis ?? 0 }))
  const visibles = toutes.filter(o => offreVisibleClient(o, jour))
  const classees = classerOffres(visibles, jour) as O[]
  const acceptee = toutes.find(o => o.etat === 'acceptee')
  const avisDonne = acceptee ? !!(await db.from('autocar_avis').select('id').eq('offre_id', acceptee.id).maybeSingle()).data : false
  /* Le client a ouvert sa page : ses offres sont « vues » (l'autocariste le voit dans son espace). */
  const aMarquer = visibles.filter(o => o.etat === 'envoyee').map(o => o.id)
  if (aMarquer.length) await db.from('autocar_offres').update({ etat: 'vue', vue_le: new Date().toISOString() }).in('id', aMarquer)

  return (
    <main className="ac-pile">
      <div>
        <p className="ac-sur">Demande {demande.reference}</p>
        <h1 style={{ fontSize: 'clamp(28px,4vw,40px)' }}>{LIBELLE_PRESTATION[demande.type_prestation]}, {demande.passagers} passagers</h1>
        <p className="ac-note">{prog.depart} → {prog.arrivee} · {jourFr(demande.jour_depart)}{prog.heure_aller ? ` à ${prog.heure_aller.replace(':', ' h ')}` : ''}{demande.jour_retour !== demande.jour_depart ? ` · retour le ${jourFr(demande.jour_retour)}` : ''}</p>
      </div>

      <div className="ac-grille ac-grille-2">
        <section className="ac-carte">
          <h2>{acceptee ? 'Votre autocariste' : 'Les offres des autocaristes'}</h2>
          {acceptee && (
            <div className="ac-ok" role="status">
              Vous avez choisi <strong>{acceptee.transporteur.raison_sociale}</strong> pour {formaterMontant(acceptee.prix_ttc_centimes / 100)} TTC.
              Le contrat de transport est conclu avec l&apos;autocariste, aux conditions de son offre. Il vous contacte pour organiser le voyage et vous adresser sa facture ou sa demande d&apos;acompte. Ses coordonnées vous ont été envoyées par e-mail.
            </div>
          )}
          {acceptee && acceptee.voyage_conducteur && demande.jour_retour >= jour && (
            <div className="ac-veille" style={{ marginTop: 14 }}>
              <h3>Qui vient vous chercher</h3>
              <dl className="ac-kv">
                <dt>Conducteur</dt><dd>{acceptee.voyage_conducteur}</dd>
                <dt>Car</dt><dd><span className="ac-chiffre">{acceptee.voyage_plaque}</span>{acceptee.voyage_modele ? ` · ${acceptee.voyage_modele}` : ''}</dd>
                <dt>Le jour même</dt><dd><a href={`tel:${acceptee.voyage_telephone?.replace(/[^\d+]/g, '')}`} style={{ color: 'var(--gold, #E8713C)' }}>{acceptee.voyage_telephone}</a></dd>
                {acceptee.voyage_lieu && <><dt>Prise en charge</dt><dd>{acceptee.voyage_lieu}</dd></>}
              </dl>
              <p className="ac-petit" style={{ margin: '8px 0 0' }}>Informations données par {acceptee.transporteur.raison_sociale}. Partagez-les avec votre groupe.</p>
            </div>
          )}
          {acceptee && !acceptee.voyage_conducteur && demande.jour_depart >= jour && (
            <p className="ac-note" style={{ marginTop: 12 }}>Au plus tard la veille du départ, vous recevrez ici et par e-mail le prénom du conducteur, l&apos;immatriculation du car et un numéro joignable le jour même.</p>
          )}
          {acceptee && demande.jour_retour < jour && <AvisVoyage jeton={jeton} autocariste={acceptee.transporteur.raison_sociale} dejaDonne={avisDonne} />}
          {!acceptee && classees.length === 0 && (
            <p className="ac-note">Nous sollicitons les autocaristes. Ils sont invités à répondre sous {delaiAnnonceHeures(rp, versDemande(demande))} h ; leurs offres arrivent ici et par e-mail.</p>
          )}
          {!acceptee && classees.length > 0 && (
            <>
              <p className="ac-petit">{CRITERES_CLASSEMENT} {MENTION_AVIS}</p>
              <ul className="ac-liste" style={{ marginTop: 10 }}>
                {classees.map((o, i) => (
                  <li key={o.id} className="ac-ligne" style={{ display: 'block' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
                      <h3>{o.transporteur.raison_sociale}</h3>
                      <span className="ac-chiffre" style={{ fontSize: 24, color: i === 0 ? 'var(--gold, #E8713C)' : 'var(--text, #F7F2EA)' }}>{formaterMontant(o.prix_ttc_centimes / 100)} <span className="ac-note">TTC</span></span>
                    </div>
                    <p className="ac-petit" style={{ margin: '2px 0 8px' }}>SIREN {o.transporteur.siren} · licence communautaire {o.transporteur.numero_registre ?? 'vérifiée'} au registre national · offre valable jusqu&apos;au {o.valable_jusqu_au.split('-').reverse().join('/')}</p>
                    <Confiance f={fiches.get(o.transporteur_id)} />
                    {o.detail_prix && sommeDetail(o.detail_prix) === o.prix_ttc_centimes && (
                      <ul className="ac-postes" aria-label="Détail du prix, fixé par l’autocariste">
                        {lignesDetailVisibles(o.detail_prix).map(l => <li key={l.poste}><span>{l.libelle}</span><span className="ac-chiffre">{formaterMontant(l.centimes / 100)}</span></li>)}
                        <li className="total"><span>Prix TTC</span><span className="ac-chiffre">{formaterMontant(o.prix_ttc_centimes / 100)}</span></li>
                      </ul>
                    )}
                    {!!o.equipements?.length && <ul className="ac-puces" aria-label="Équipements du car proposé">{o.equipements.map(e => <li key={e}>{LIBELLE_EQUIPEMENT[e] ?? e}</li>)}</ul>}
                    {/* Ses conditions, AVANT le bouton : elles font partie du contrat (L.221-14 ; conditions clients art. 5 et 7). */}
                    <dl className="ac-kv" style={{ margin: '0 0 10px' }}>
                      <dt>Ce que comprend le prix</dt><dd>{o.inclus ?? '—'}</dd>
                      <dt>Paiement</dt><dd>{o.paiement ?? '—'}</dd>
                      <dt>Annulation</dt><dd>{o.annulation || ANNULATION_CONTRAT_TYPE}</dd>
                      {o.message && <><dt>À savoir</dt><dd>{o.message}</dd></>}
                    </dl>
                    <AccepterOffre jeton={jeton} offreId={o.id} autocariste={o.transporteur.raison_sociale} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <aside className="ac-pile">
          {demande.estimation_ttc_centimes != null && (
            <section className="ac-carte">
              <p className="ac-sur" style={{ margin: 0 }}>Estimation Owise</p>
              <p style={{ margin: '6px 0' }}><span className="ac-chiffre" style={{ fontSize: 26 }}>{formaterMontant(demande.estimation_ttc_centimes / 100)}</span> <span className="ac-note">{prog.hors_france ? 'HT, indicative' : 'TTC, indicative'}</span></p>
              <p className="ac-petit">Repère calculé à votre demande ; chaque autocariste fixe librement son prix.</p>
            </section>
          )}
          {/* Les questions qui n'avaient pas leur place sur le formulaire d'accueil :
              ici le client est déjà engagé, et chaque champ posé avant l'envoi coûte des
              demandes. Disparaît dès qu'il a répondu. */}
          {qualificationVide(demande.qualification as Qualification | null) && (
            <MieuxVousAider jeton={jeton} demain={decalerJour(jour, 1)} />
          )}
          <section className="ac-carte">
            <h3>Comment ça se passe</h3>
            <ol className="ac-etapes" style={{ marginTop: 12 }}>
              <li><span>Vous choisissez une offre : l&apos;autocariste reçoit vos coordonnées.</span></li>
              <li><span>Il vous envoie sa facture ou sa demande d&apos;acompte, et les informations du voyage.</span></li>
              <li><span>Vous payez l&apos;autocariste selon son offre : Owise ne vous demande jamais de paiement.</span></li>
            </ol>
            <p className="ac-petit">Owise vous met en relation avec des autocaristes inscrits. Le transport est assuré et facturé par l&apos;autocariste que vous choisissez, seul responsable de son exécution.</p>
          </section>
        </aside>
      </div>
    </main>
  )
}

/** Ce que la plateforme a MESURÉ sur cet autocariste — rien de ce qu'il déclare lui-même. */
function Confiance({ f }: { f: FicheConfiance | undefined }) {
  if (!f) return null
  const morceaux: React.ReactNode[] = []
  if (f.note !== null) morceaux.push(<span key="n"><b className="ac-chiffre">{String(f.note).replace('.', ',')}/5</b> sur {f.nbAvis} avis</span>)
  if (f.carConforme.sur) morceaux.push(<span key="c">car conforme <b>{f.carConforme.oui} fois sur {f.carConforme.sur}</b></span>)
  if (f.prixConforme.sur) morceaux.push(<span key="p">prix respecté <b>{f.prixConforme.oui} fois sur {f.prixConforme.sur}</b></span>)
  if (f.delaiHeures !== null) morceaux.push(<span key="d">répond en <b>{f.delaiHeures} h</b> en général</span>)
  return (<>
    {f.photos.length > 0 && (
      <div className="ac-photos">
        {/* eslint-disable-next-line @next/next/no-img-element -- liens signés et temporaires du stockage privé : next/image ne peut pas les optimiser */}
        {f.photos.map((u, i) => <img key={u} src={u} alt={`Car de l’autocariste, photo ${i + 1}`} loading="lazy" />)}
      </div>
    )}
    {morceaux.length > 0 ? <p className="ac-confiance">{morceaux}</p> : <p className="ac-confiance">Nouvel autocariste sur Owise : pas encore d’avis.</p>}
  </>)
}
