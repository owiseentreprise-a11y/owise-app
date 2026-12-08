/**
 * /admin/autocar — POSTE DE PILOTAGE de la plateforme autocar (phase de lancement).
 * Les demandes à solliciter, les autocaristes autorisés de la zone (registre national),
 * les offres, les pièces à vérifier, les commissions.
 */
import '../../autocar/autocar.css'
import Link from 'next/link'
import { requireAdminClient } from '@/lib/supabase/server'
import { aujourdhuiParis } from '@/lib/heure'
import { formaterMontant } from '@/lib/montant'
import { etatAutocariste } from '@/modules/autocar/registre'
import { LIBELLE_RECURRENCE, LIBELLE_SOUPLESSE, LIBELLE_CANAL, type Qualification, annulationObligatoire, delaiAnnonceHeures, offreVisibleClient, raisonsNonSollicitable, etatCommission, type OrigineOffre, type Offre } from '@/modules/autocar/plateforme'
import { admin, reglagesPlateforme, registreRecent, versDemande, LIBELLE_PRESTATION, LIBELLE_DOCUMENT, type LigneDemande } from '../../autocar/serveur'
import { Solliciter, SaisirPrix, Refus, Piece, Commission, Fermer, Decision, PhotoCar } from './Pilotage'

export const dynamic = 'force-dynamic'

/* L'onglet du navigateur affichait « Owise — Chauffeur privé VTC », le titre
   général du site : avec plusieurs onglets ouverts, l'exploitant ne retrouvait
   pas son poste de pilotage. Vu à l'écran le 2026-12-08. */
export const metadata = { title: 'Poste de pilotage autocar — Owise' }

type Candidat = { siren: string; nom: string; dep: string; cars: number; deja: boolean; bloque: string }

export default async function PilotageAutocar({ searchParams }: { searchParams: Promise<{ d?: string; deps?: string }> }) {
  await requireAdminClient()
  const { d: choisie, deps } = await searchParams
  const db = admin()
  const jour = aujourdhuiParis()
  const rp = await reglagesPlateforme()

  const { data: demandes } = await db.from('autocar_demandes').select('*').order('cree_le', { ascending: false }).limit(60)
  const liste = (demandes ?? []) as LigneDemande[]
  const ouvertes = liste.filter(d => d.etat === 'ouverte')
  const demande = liste.find(d => d.id === choisie) ?? ouvertes[0] ?? null

  const { data: docs } = await db.from('autocar_transporteur_documents').select('*, transporteur:autocar_transporteurs(raison_sociale)').is('verifie_le', null).order('depose_le')
  const { data: commissions } = await db.from('autocar_commissions').select('*, offre:autocar_offres(prix_ttc_centimes, demande:autocar_demandes(reference, jour_retour), transporteur:autocar_transporteurs(id, raison_sociale, adresse_siege))').in('etat', ['attente_voyage', 'a_confirmer', 'due', 'facturee', 'litige', 'echec_paiement']).order('cree_le')
  const { data: photosBrutes } = await db.from('autocar_transporteur_photos').select('id, fichier, transporteur:autocar_transporteurs(raison_sociale)')
    .is('retiree_le', null).gte('ajoutee_le', new Date(Date.now() - 30 * 86400000).toISOString()).order('ajoutee_le', { ascending: false }).limit(40)
  const liens = photosBrutes?.length ? (await db.storage.from('autocar-documents').createSignedUrls(photosBrutes.map(p => p.fichier), 3600)).data ?? [] : []
  const photosRecentes = (photosBrutes ?? []).map((p, i) => ({ id: p.id, url: liens[i]?.signedUrl ?? '', autocariste: (p.transporteur as unknown as { raison_sociale: string }).raison_sociale })).filter(p => p.url)
  const { data: partenaires } = await db.from('autocar_transporteurs').select('id, raison_sociale, siren, statut, motif_statut, origine, fin_participation_le').order('raison_sociale')

  /* La demande choisie : sollicitations, offres, autocaristes autorisés de la zone. */
  let detail: null | {
    sollicitations: { transporteur_id: string; canal: string; reponse: string | null; envoyee_le: string; transporteur: { raison_sociale: string; siren: string } }[]
    offres: (Offre & { origine: OrigineOffre; confirmee_le: string | null; transporteur: { raison_sociale: string } })[]
    candidats: Candidat[]
    departements: string[]
    registreAu: string | null
  } = null
  if (demande) {
    const [{ data: sol }, { data: off }] = await Promise.all([
      db.from('autocar_sollicitations').select('*, transporteur:autocar_transporteurs(raison_sociale, siren)').eq('demande_id', demande.id),
      db.from('autocar_offres').select('*, transporteur:autocar_transporteurs(raison_sociale)').eq('demande_id', demande.id),
    ])
    const departements = (deps ?? demande.departement_depart).toUpperCase().split(/[\s,;]+/).filter(Boolean)
    const sollicites = new Set((sol ?? []).map(s => (s.transporteur as { siren: string }).siren))
    let candidats: Candidat[] = []
    let registreAu: string | null = null
    try {
      const reg = await registreRecent()
      registreAu = reg.situation_au
      candidats = [...reg.entreprises.values()]
        .filter(e => departements.includes(e.departement))
        .map(e => ({ e, etat: etatAutocariste(reg, e.siren, jour) }))
        .filter(x => x.etat.autorise)
        .map(({ e, etat }) => {
          const copies = etat.autorise ? etat.copies : 0
          const bloque = raisonsNonSollicitable(rp, { statut: 'en_attente', au_registre: true, registre_lu_le: reg.situation_au, places_max: 0, nb_vehicules: 0, copies_lc: copies }, versDemande(demande), jour).join(', ')
          return { siren: e.siren, nom: e.raison_sociale, dep: e.departement, cars: copies, deja: sollicites.has(e.siren), bloque }
        })
        .sort((a, b) => Number(a.deja) - Number(b.deja) || b.cars - a.cars)
    } catch { /* registre injoignable : la liste reste vide, signalée plus bas */ }
    detail = { sollicitations: (sol ?? []) as never, offres: (off ?? []) as never, candidats, departements, registreAu }
  }
  const prog = demande?.programme as { depart?: string; arrivee?: string; heure_aller?: string; heure_retour?: string | null; resume?: string | null; enfants?: boolean; sans_estimation?: string | null } | undefined
  const depuis = (iso: string) => Math.round((Date.now() - Date.parse(iso)) / 3600_000)

  return (
    <div className="ac" style={{ minHeight: 'auto', background: 'transparent', backgroundImage: 'none' }}>
      <div className="ac-pile" style={{ padding: '24px 16px 60px', maxWidth: 1200, margin: '0 auto' }}>
        <div>
          <p className="ac-sur">Plateforme autocar · {rp.mode === 'lancement' ? 'phase de lancement' : 'automatique'}</p>
          <h1 style={{ fontSize: 'clamp(28px,4vw,38px)' }}>Poste de pilotage</h1>
          <p className="ac-note">Commission {String(rp.commission_taux_defaut).replace('.', ',')} % · offres promises sous {rp.delai_reponse_heures} h{rp.delai_reponse_circuit_heures > rp.delai_reponse_heures ? ` (${rp.delai_reponse_circuit_heures} h sur plusieurs jours)` : ""} · commission par virement à {rp.commission_delai_paiement_jours} jours</p>
        </div>

        <div className="ac-grille" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
          <section className="ac-carte">
            <h2>Demandes</h2>
            {/* ÉCRAN VIDE : il disait seulement « aucune demande » et laissait
                l'exploitant devant cinq cartes vides, sans lui dire ce qui se
                passe ensuite ni ce qu'il n'a PAS à faire. Vu à l'écran le
                2026-12-08. On lui dit la suite, en trois temps, et on ne promet
                rien qui ne soit vrai : le registre national est bien là, et
                c'est bien lui qui écrit aux autocaristes en phase de lancement. */}
            {!liste.length && (
              <>
                <p className="ac-note">Aucune demande pour l&apos;instant.</p>
                <ol className="ac-etapes" style={{ marginTop: 12 }}>
                  <li><span>Un client dépose sa demande sur la page Autocar : elle arrive ici toute seule.</span></li>
                  <li><span>Vous voyez alors les autocaristes autorisés de son département, tirés du registre national — rien à inscrire à l&apos;avance.</span></li>
                  <li><span>Vous leur envoyez la demande, ou vous saisissez le prix qu&apos;ils vous donnent au téléphone. Le compteur en tête de chaque demande indique le temps écoulé sur les {rp.delai_reponse_heures} h annoncées au client.</span></li>
                </ol>
              </>
            )}
            <ul className="ac-liste" style={{ marginTop: 10 }}>
              {liste.slice(0, 20).map(d => {
                const h = depuis(d.cree_le); const delai = delaiAnnonceHeures(rp, versDemande(d))
                const retard = d.etat === 'ouverte' && h >= delai
                return (
                  <li key={d.id} className="ac-ligne" style={d.id === demande?.id ? { borderColor: 'var(--gold, #C9A84C)' } : undefined}>
                    <Link href={`/admin/autocar?d=${d.id}`} style={{ color: 'inherit', textDecoration: 'none', flex: 1, minWidth: 220 }}>
                      <b className="ac-chiffre">{d.reference}</b> · {LIBELLE_PRESTATION[d.type_prestation]} · {d.passagers} pass. · {d.jour_depart.split('-').reverse().join('/')} · départ {d.departement_depart}
                    </Link>
                    <span className="ac-chiffre ac-petit">{d.estimation_ttc_centimes ? formaterMontant(d.estimation_ttc_centimes / 100) : 'sans estimation'}</span>
                    <span className={`ac-pastille ${d.etat === 'offre_acceptee' ? 'ac-p-vert' : retard ? 'ac-p-rouge' : d.etat === 'ouverte' ? 'ac-p-ambre' : ''}`}>
                      {d.etat === 'ouverte' ? (retard ? `en retard (${h} h / ${delai} h)` : `ouverte · ${h} h / ${delai} h`) : d.etat === 'offre_acceptee' ? 'offre acceptée' : d.etat === 'close_sans_suite' ? 'close' : d.etat}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>

          {demande && detail && (
            <section className="ac-carte">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <h2>{demande.reference} — {LIBELLE_PRESTATION[demande.type_prestation]}, {demande.passagers} passagers{prog?.enfants ? ' (mineurs)' : ''}</h2>
                {demande.etat === 'ouverte' && <Fermer demandeId={demande.id} />}
              </div>
              <dl className="ac-kv">
                <dt>Aller</dt><dd>{demande.jour_depart} {prog?.heure_aller} — {prog?.depart}</dd>
                <dt>Destination</dt><dd>{prog?.arrivee}</dd>
                <dt>Retour</dt><dd>{demande.jour_retour} {prog?.heure_retour ?? ''}</dd>
                {prog?.resume && <><dt>Programme</dt><dd>{prog.resume}</dd></>}
                <dt>Estimation</dt><dd className="ac-chiffre">{demande.estimation_ttc_centimes ? formaterMontant(demande.estimation_ttc_centimes / 100) + ' TTC' : `aucune (${prog?.sans_estimation ?? '—'})`}</dd>
                <dt>Client</dt><dd>{demande.client_nom}{demande.client_structure ? ` — ${demande.client_structure}` : ''} · {demande.client_type} · {demande.client_email} · {demande.client_telephone}</dd>
                {(() => {
                  /* Ce que le client a bien voulu préciser après l'envoi. Sert à savoir qui
                     rappeler EN PREMIER : celui qui décide et dont l'échéance approche. */
                  const q = demande.qualification as Qualification | null
                  if (!q) return null
                  const dits = [
                    q.fonction,
                    q.decideur === true ? 'décide seul' : q.decideur === false ? 'il faut un accord' : null,
                    q.decision_avant ? `décision avant le ${new Date(q.decision_avant + `T12:00:00Z`).toLocaleDateString(`fr-FR`, { day: `numeric`, month: `long`, year: `numeric`, timeZone: `UTC` })}` : null,
                    q.recurrence ? LIBELLE_RECURRENCE[q.recurrence] : null,
                    q.souplesse ? LIBELLE_SOUPLESSE[q.souplesse] : null,
                    q.canal ? LIBELLE_CANAL[q.canal] : null,
                  ].filter(Boolean)
                  return dits.length ? <><dt>Ce qu’il précise</dt><dd>{dits.join(' · ')}</dd></> : null
                })()}
                <dt>Page client</dt><dd><a href={`/autocar/offres/${demande.jeton_acces}`} target="_blank" style={{ color: 'var(--gold, #C9A84C)' }}>ouvrir</a></dd>
              </dl>

              <hr className="ac-separe" />
              <h3>Offres ({detail.offres.length})</h3>
              <ul className="ac-liste" style={{ marginTop: 8 }}>
                {detail.offres.map(o => (
                  <li key={o.id} className="ac-ligne">
                    <span>{o.transporteur.raison_sociale}</span>
                    <span className="ac-chiffre">{formaterMontant(o.prix_ttc_centimes / 100)}</span>
                    <span className={`ac-pastille ${o.etat === 'acceptee' ? 'ac-p-vert' : offreVisibleClient({ ...o, note: null, nb_avis: 0 }, jour) ? 'ac-p-bleu' : 'ac-p-ambre'}`}>
                      {o.etat === 'acceptee' ? 'acceptée' : o.origine === 'saisie_exploitant' && !o.confirmee_le ? 'à confirmer par l’autocariste' : offreVisibleClient({ ...o, note: null, nb_avis: 0 }, jour) ? 'visible du client' : o.etat}
                    </span>
                  </li>
                ))}
                {!detail.offres.length && <li className="ac-note">Aucune offre.</li>}
              </ul>

              {demande.etat === 'ouverte' && (<>
                <hr className="ac-separe" />
                <h3>Sollicités ({detail.sollicitations.length})</h3>
                <ul className="ac-liste" style={{ marginTop: 8 }}>
                  {detail.sollicitations.map(s => (
                    <li key={s.transporteur_id} className="ac-ligne">
                      <span>{s.transporteur.raison_sociale} <span className="ac-petit">· {s.canal} · il y a {depuis(s.envoyee_le)} h</span></span>
                      <span className={`ac-pastille ${s.reponse === 'offre' ? 'ac-p-vert' : s.reponse === 'refus' ? 'ac-p-rouge' : 'ac-p-ambre'}`}>{s.reponse ?? 'sans réponse'}</span>
                      {!s.reponse && <Refus demandeId={demande.id} transporteurId={s.transporteur_id} />}
                    </li>
                  ))}
                </ul>
                <hr className="ac-separe" />
                <h3>Autocaristes autorisés de la zone</h3>
                <form className="ac-champs ac-champs-2" style={{ margin: '8px 0 12px' }}>
                  <input type="hidden" name="d" value={demande.id} />
                  <label>Départements (siège)<input name="deps" defaultValue={detail.departements.join(', ')} /></label>
                  <div style={{ alignSelf: 'end' }}><button className="ac-btn ac-btn-ligne" type="submit">Afficher</button></div>
                </form>
                <p className="ac-petit">Registre national au {detail.registreAu ?? 'injoignable'} · {detail.candidats.length} entreprise(s) avec licence communautaire valide. Le téléphone et l&apos;e-mail ne figurent pas au registre : à trouver (site, annuaire) avant d&apos;écrire.</p>
                <ul className="ac-liste" style={{ marginTop: 8 }}>
                  {detail.candidats.slice(0, 60).map(c => (
                    <li key={c.siren} className="ac-ligne" style={{ display: 'block' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <span><b>{c.nom}</b> <span className="ac-petit">· SIREN {c.siren} · siège {c.dep} · {c.cars} car(s) autorisé(s)</span></span>
                        {c.deja ? <span className="ac-pastille ac-p-vert">sollicité</span> : c.bloque ? <span className="ac-pastille ac-p-rouge">{c.bloque}</span> : null}
                      </div>
                      {!c.deja && !c.bloque && (
                        <details style={{ marginTop: 8 }}>
                          <summary className="ac-note" style={{ cursor: 'pointer' }}>Solliciter ou saisir un prix reçu</summary>
                          {/* `alignItems: start` : sans lui, la grille étire les deux
                              formulaires à la même hauteur. Celui de gauche a deux
                              champs, celui de droite en a huit — et l'espace en trop
                              partait dans le TITRE de gauche, mesuré à 224 px de haut
                              au lieu de 22, laissant un grand vide avant le premier
                              champ. Vu et mesuré à l'écran le 2026-12-08. */}
                          <div className="ac-grille ac-grille-2" style={{ marginTop: 10, alignItems: 'start' }}>
                            <Solliciter demandeId={demande.id} siren={c.siren} />
                            <SaisirPrix demandeId={demande.id} siren={c.siren} jourDepart={demande.jour_depart} annulationRequise={annulationObligatoire(versDemande(demande))} />
                          </div>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              </>)}
            </section>
          )}

          <section className="ac-carte">
            <h2>Pièces à vérifier ({docs?.length ?? 0})</h2>
            <ul className="ac-liste" style={{ marginTop: 10 }}>
              {(docs ?? []).map(d => (
                <li key={d.id} className="ac-ligne" style={{ display: 'block' }}>
                  <span><b>{(d.transporteur as { raison_sociale: string }).raison_sociale}</b> · {LIBELLE_DOCUMENT[d.type as keyof typeof LIBELLE_DOCUMENT]}{d.expire_le ? ` · valable jusqu’au ${String(d.expire_le).split('-').reverse().join('/')}` : ''}</span>
                  <Piece documentId={d.id} />
                </li>
              ))}
              {!docs?.length && <li className="ac-note">Rien à vérifier.</li>}
            </ul>
          </section>

          <section className="ac-carte">
            <h2>Photos de cars récentes ({photosRecentes.length})</h2>
            <p className="ac-note">Déposées ces 30 derniers jours et visibles des clients. Retirez une photo prise sur internet, montrant un visage, ou qui ne montre pas un car.</p>
            {photosRecentes.length ? (
              <div className="ac-photos" style={{ marginTop: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
                {photosRecentes.map(p => <PhotoCar key={p.id} photoId={p.id} url={p.url} autocariste={p.autocariste} />)}
              </div>
            ) : <p className="ac-note">Aucune photo récente.</p>}
          </section>

          <section className="ac-carte">
            <h2>Commissions</h2>
            <p className="ac-note">Facture établie quand le voyage est confirmé, ou réputé réalisé {rp.confirmation_tacite_jours} jours après le retour sans réponse (article 9 des conditions). Payable par virement à {rp.commission_delai_paiement_jours} jours ; les rappels partent seuls.</p>
            <ul className="ac-liste" style={{ marginTop: 10 }}>
              {(commissions ?? []).map(c => {
                const o = c.offre as { prix_ttc_centimes: number; demande: { reference: string; jour_retour: string }; transporteur: { id: string; raison_sociale: string; adresse_siege: string | null } }
                const facturee = c.etat === 'facturee'
                const calc = etatCommission(rp, { offre_acceptee: true, jour_retour: o.demande.jour_retour, transporteur_dit: c.transporteur_dit, client_dit: c.client_dit }, jour)
                const libelle = facturee ? 'facturée' : calc.etat === 'a_confirmer' ? `à confirmer · réputé fait le ${calc.tacite_le.split('-').reverse().join('/')}` : calc.etat.replace('_', ' ')
                const enRetard = facturee && !!c.echeance && String(c.echeance) < jour
                return (
                  <li key={c.id} className="ac-ligne">
                    <span>{o.demande.reference} · {o.transporteur.raison_sociale} <span className="ac-petit">· retour le {o.demande.jour_retour.split('-').reverse().join('/')}{c.facture_numero ? ` · facture ${c.facture_numero}` : ''}</span></span>
                    <span className="ac-chiffre">{formaterMontant(c.montant_centimes / 100)}</span>
                    <span className={`ac-pastille ${calc.etat === 'litige' || c.etat === 'echec_paiement' || enRetard ? 'ac-p-rouge' : facturee ? 'ac-p-bleu' : calc.etat === 'due' ? 'ac-p-vert' : 'ac-p-ambre'}`}>{libelle}{c.echeance ? ` · échéance ${String(c.echeance).split('-').reverse().join('/')}` : ''}</span>
                    <Commission commissionId={c.id} etat={calc.etat} facturee={facturee} transporteurDit={c.transporteur_dit} clientDit={c.client_dit} adresseManquante={!o.transporteur.adresse_siege} transporteurId={o.transporteur.id} />
                  </li>
                )
              })}
              {!commissions?.length && <li className="ac-note">Aucune commission en cours.</li>}
            </ul>
          </section>

          <section className="ac-carte">
            <h2>Autocaristes ({partenaires?.length ?? 0})</h2>
            <p className="ac-note">Toute suspension ou fin de participation est motivée et notifiée par e-mail ; une fin de participation prend effet après 30 jours, sauf obligation légale, manquements répétés ou sécurité (article 12 des conditions).</p>
            <ul className="ac-liste" style={{ marginTop: 10 }}>
              {(partenaires ?? []).map(t => (
                <li key={t.id} className="ac-ligne" style={{ display: 'block' }}>
                  <span><b>{t.raison_sociale}</b> <span className="ac-petit">· SIREN {t.siren} · {t.origine === 'invitation' ? 'sollicité' : 'inscrit'}</span></span>{' '}
                  <span className={`ac-pastille ${t.statut === 'verifie' ? 'ac-p-vert' : t.statut === 'en_attente' ? 'ac-p-ambre' : 'ac-p-rouge'}`}>{({ en_attente: 'en attente', verifie: 'vérifié', suspendu: 'suspendu', exclu: 'exclu' } as Record<string, string>)[t.statut] ?? t.statut}</span>
                  {t.fin_participation_le && <span className="ac-pastille ac-p-rouge" style={{ marginLeft: 6 }}>fin le {String(t.fin_participation_le).split('-').reverse().join('/')}</span>}
                  {t.motif_statut && <p className="ac-petit" style={{ margin: '6px 0 0' }}>Motif : {t.motif_statut}</p>}
                  <Decision transporteurId={t.id} statut={t.statut} />
                </li>
              ))}
              {!partenaires?.length && <li className="ac-note">Aucun autocariste pour l’instant.</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
