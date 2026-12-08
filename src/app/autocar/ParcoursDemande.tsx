'use client'
/**
 * LE PARCOURS « UNE QUESTION À LA FOIS » — demande d'autocar.
 *
 * POURQUOI IL REMPLACE LE FORMULAIRE D'UN SEUL BLOC
 *
 * Mesuré le 2026-12-08 sur `FormulaireDemande.tsx` : le visiteur affrontait
 * **8 à 10 champs d'un coup** avant de voir le moindre prix — type, départ,
 * destination, date, heure, date de retour, heure de retour, passagers,
 * mineurs, programme. Quelqu'un qui organise un voyage pour cinquante
 * personnes ne remplit pas ça debout dans un couloir.
 *
 * Ici, une question remplit l'écran, et le récapitulatif se construit à côté.
 * Décision de l'exploitant le 2026-12-08 : « 6 questions, une par écran ».
 *
 * CE QUI N'A PAS CHANGÉ, ET C'EST VOULU
 *
 * - Le serveur reçoit exactement le même objet `SaisieVoyage` qu'avant. Aucune
 *   action, aucun calcul, aucune table n'est touché.
 * - Les coordonnées restent demandées **après** le prix. C'était déjà le bon
 *   choix : on ne fait pas payer son e-mail à quelqu'un qui n'a rien vu.
 * - `AddressInput` est réutilisé, pas réécrit : il porte les correctifs sur les
 *   noms d'aéroports gagnés sur de vraies saisies de visiteurs.
 *
 * LE COMPTEUR NE MENT PAS
 *
 * Le nombre d'étapes DÉPEND du type de voyage : un aller simple n'a pas de
 * retour à renseigner, un circuit a un programme. Annoncer « 6 » à tout le
 * monde ferait du compteur un décor. Il est calculé, donc « sur 5 » pour un
 * aller simple et « sur 7 » pour un circuit, et c'est honnête.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import AddressInput from '@/components/AddressInput'
import { estimerAction, creerDemandeAction, type SaisieVoyage, type ResultatEstimation } from './actions'

type Type = SaisieVoyage['type_prestation']

const TYPES: { code: Type; libelle: string; aide: string }[] = [
  { code: 'aller_retour',       libelle: 'Aller-retour',               aide: 'On vous emmène et on vient vous rechercher.' },
  { code: 'aller_simple',       libelle: 'Aller simple',               aide: 'Un seul trajet, sans retour.' },
  { code: 'transfert',          libelle: 'Transfert gare / aéroport',  aide: 'Une navette vers un point de départ.' },
  { code: 'circuit',            libelle: 'Circuit de plusieurs jours', aide: 'Le car reste avec vous plusieurs jours.' },
  { code: 'mise_a_disposition', libelle: 'Mise à disposition',         aide: 'Le car et son conducteur à vos horaires.' },
]

/* Quelles questions ce type de voyage appelle réellement. */
type Cle = 'type' | 'depart' | 'arrivee' | 'aller' | 'retour' | 'groupe' | 'programme'

function questionsPour(type: Type): Cle[] {
  const avecRetour = type === 'aller_retour' || type === 'circuit' || type === 'mise_a_disposition'
  const avecProgramme = type === 'circuit' || type === 'mise_a_disposition'
  return [
    'type', 'depart', 'arrivee', 'aller',
    ...(avecRetour ? ['retour' as Cle] : []),
    'groupe',
    ...(avecProgramme ? ['programme' as Cle] : []),
  ]
}

/* ── La date, écrite comme on la lit ────────────────────────────────────────
   « 2027-04-12 » est un format de machine. Le récapitulatif est relu par
   quelqu'un qui vérifie son voyage : il doit y lire « lundi 12 avril 2027 ».
   Le mois EN TOUTES LETTRES, parce qu'un client de ce poste a déjà confondu
   12/01 et 01/12 sur sa propre réservation.

   Midi, et non minuit : `new Date('2027-04-12')` est lu en temps universel, et
   un fuseau à l'ouest renverrait la veille. À midi, aucun décalage de fuseau
   ne peut faire changer de jour. */
function dateEnClair(jour: string): string {
  if (!jour) return ''
  const d = new Date(`${jour}T12:00:00`)
  if (Number.isNaN(d.getTime())) return jour
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function Erreurs({ e }: { e: string[] }) {
  return e.length ? <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div> : null
}

export default function ParcoursDemande({ demain, delaiHeures, delaiCircuitHeures }: {
  demain: string
  /* Le délai annoncé était dans le chapô de la page. Celui-ci a été raccourci
     pour que la première question reste visible sur un téléphone : le délai
     descend donc ici, où il est lu au moment où il compte. */
  delaiHeures: number
  delaiCircuitHeures: number
}) {
  const router = useRouter()

  /* ── Les réponses, toutes au même endroit ──────────────────────────────────
     Chaque question démonte son champ en passant à la suivante. Si la valeur
     vivait dans le DOM (`FormData`), elle disparaîtrait au retour en arrière.
     Elle vit donc ici, et les champs sont contrôlés. */
  const [type, setType]             = useState<Type>('aller_retour')
  const [depart, setDepart]         = useState('')
  const [arrivee, setArrivee]       = useState('')
  const [jourAller, setJourAller]   = useState('')
  const [heureAller, setHeureAller] = useState('08:00')
  const [jourRetour, setJourRetour] = useState('')
  const [heureRetour, setHeureRetour] = useState('18:00')
  const [passagers, setPassagers]   = useState(50)
  const [enfants, setEnfants]       = useState(false)
  const [programme, setProgramme]   = useState('')

  const [index, setIndex]   = useState(0)
  const [res, setRes]       = useState<ResultatEstimation | null>(null)
  const [saisie, setSaisie] = useState<SaisieVoyage | null>(null)
  const [erreurs, setErreurs] = useState<string[]>([])
  const [calcul, setCalcul] = useState(false)
  const [envoi, setEnvoi]   = useState(false)
  const [clientType, setClientType] = useState('association')

  const questions = useMemo(() => questionsPour(type), [type])
  /* Changer de type peut raccourcir la liste : on ne reste jamais sur une
     question qui n'existe plus. */
  const position = Math.min(index, questions.length - 1)
  const courante = questions[position]

  const titre = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    /* Le lecteur d'écran et le clavier doivent suivre : à chaque question, le
       focus se pose sur son titre, pas sur le début de la page. */
    titre.current?.focus()
  }, [position, res])

  function valeurs(): SaisieVoyage {
    const avecRetour = type === 'aller_retour' || type === 'circuit' || type === 'mise_a_disposition'
    return {
      type_prestation: type,
      depart, arrivee,
      jour_aller: jourAller, heure_aller: heureAller,
      jour_retour: avecRetour ? jourRetour : '',
      heure_retour: type === 'aller_retour' || type === 'mise_a_disposition' ? heureRetour : '',
      passagers, enfants, programme,
    }
  }

  /* ── Ce qui manque pour passer à la suite ────────────────────────────────
     On ne bloque JAMAIS sans dire quoi : un bouton grisé sans explication est
     la façon la plus sûre de perdre quelqu'un. */
  function manque(q: Cle): string | null {
    if (q === 'depart'  && depart.trim().length   < 2) return 'Indiquez d’où part le groupe.'
    if (q === 'arrivee' && arrivee.trim().length  < 2) return 'Indiquez où va le groupe.'
    if (q === 'aller'   && !jourAller)                 return 'Choisissez le jour du départ.'
    if (q === 'aller'   && !heureAller)                return 'Choisissez l’heure de prise en charge.'
    if (q === 'retour'  && !jourRetour)                return type === 'aller_retour' ? 'Choisissez le jour du retour.' : 'Choisissez le dernier jour.'
    if (q === 'retour'  && jourAller && jourRetour < jourAller) return 'Le retour ne peut pas précéder le départ.'
    if (q === 'groupe'  && (!passagers || passagers < 1)) return 'Indiquez combien de personnes voyagent.'
    return null
  }

  async function suivant() {
    const souci = manque(courante)
    if (souci) { setErreurs([souci]); return }
    setErreurs([])
    if (position < questions.length - 1) { setIndex(position + 1); return }

    /* Dernière question : on chiffre. */
    const s = valeurs()
    setCalcul(true); setRes(null)
    const r = await estimerAction(s)
    setCalcul(false)
    if (r.ok) { setRes(r); setSaisie(s) } else setErreurs(r.erreurs)
  }

  function precedent() {
    setErreurs([])
    if (res) { setRes(null); return }          /* revenir du prix aux questions */
    if (position > 0) setIndex(position - 1)
  }

  function revenirA(q: Cle) {
    const i = questions.indexOf(q)
    if (i >= 0) { setRes(null); setErreurs([]); setIndex(i) }
  }

  async function envoyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!saisie) return
    const fd = new FormData(e.currentTarget)
    setEnvoi(true); setErreurs([])
    const r = await creerDemandeAction(saisie, {
      client_type: String(fd.get('client_type')) as 'particulier',
      nom: String(fd.get('nom') ?? ''), structure: String(fd.get('structure') ?? ''),
      email: String(fd.get('email') ?? ''), telephone: String(fd.get('telephone') ?? ''),
      accepte_conditions: fd.get('conditions') === 'on',
    })
    if (r.ok) router.push(r.lien); else { setEnvoi(false); setErreurs(r.erreurs) }
  }

  /* ── Le récapitulatif, qui se construit sous ses yeux ────────────────────── */
  const dejaDit: { cle: Cle; etiquette: string; valeur: string }[] = []
  const vu = (q: Cle) => questions.indexOf(q) < position || !!res
  if (vu('type'))    dejaDit.push({ cle: 'type',    etiquette: 'Voyage',      valeur: TYPES.find(t => t.code === type)!.libelle })
  if (vu('depart')  && depart)  dejaDit.push({ cle: 'depart',  etiquette: 'Départ',  valeur: depart })
  if (vu('arrivee') && arrivee) dejaDit.push({ cle: 'arrivee', etiquette: 'Vers',    valeur: arrivee })
  if (vu('aller')   && jourAller) dejaDit.push({ cle: 'aller', etiquette: 'Aller',   valeur: `${dateEnClair(jourAller)} à ${heureAller}` })
  if (vu('retour')  && jourRetour) dejaDit.push({ cle: 'retour', etiquette: type === 'aller_retour' ? 'Retour' : 'Dernier jour', valeur: `${dateEnClair(jourRetour)}${type === 'aller_retour' || type === 'mise_a_disposition' ? ` à ${heureRetour}` : ''}` })
  if (vu('groupe'))  dejaDit.push({ cle: 'groupe',  etiquette: 'Groupe',      valeur: `${passagers} personne${passagers > 1 ? 's' : ''}${enfants ? ' · avec des mineurs' : ''}` })

  const LIBELLE: Record<Cle, string> = {
    type: 'Quel genre de voyage ?', depart: 'Vous partez d’où ?', arrivee: 'Vous allez où ?',
    aller: 'Vous partez quand ?',
    retour: type === 'aller_retour' ? 'Vous rentrez quand ?' : 'Jusqu’à quand gardez-vous le car ?',
    groupe: 'Vous êtes combien ?', programme: 'Votre programme, jour par jour',
  }

  return (
    <div className="ac-grille ac-grille-2">
      <section className="ac-carte" aria-labelledby="t-question">
        {!res ? (
          <>
            <p className="ac-sur" style={{ margin: 0 }} aria-live="polite">
              Question {position + 1} sur {questions.length}
            </p>
            {/* La progression se VOIT, elle ne se devine pas. */}
            <div className="ac-progres" aria-hidden="true" style={{ display: 'flex', gap: 6, margin: '10px 0 18px' }}>
              {questions.map((q, i) => (
                <span key={q} style={{
                  height: 4, flex: 1, borderRadius: 2,
                  background: i <= position ? 'var(--gold, #E8713C)' : 'rgba(255,255,255,.14)',
                }} />
              ))}
            </div>

            <h2 id="t-question" ref={titre} tabIndex={-1} style={{ outline: 'none' }}>{LIBELLE[courante]}</h2>

            <div className="ac-champs" style={{ marginTop: 14 }}>
              {courante === 'type' && (
                <div className="ac-champs" role="radiogroup" aria-label="Type de voyage">
                  {TYPES.map(t => (
                    <button
                      key={t.code} type="button" role="radio" aria-checked={type === t.code}
                      onClick={() => { setType(t.code); setErreurs([]); setIndex(1) }}
                      className="ac-choix"
                      style={{
                        textAlign: 'left', padding: '14px 16px', borderRadius: 10, cursor: 'pointer',
                        border: `1px solid ${type === t.code ? 'var(--gold, #E8713C)' : 'rgba(255,255,255,.16)'}`,
                        background: type === t.code ? 'rgba(232,113,60,.10)' : 'transparent', color: 'inherit',
                      }}>
                      <span style={{ display: 'block', fontWeight: 600 }}>{t.libelle}</span>
                      <span className="ac-note" style={{ display: 'block' }}>{t.aide}</span>
                    </button>
                  ))}
                </div>
              )}

              {courante === 'depart' && (
                <label>Adresse ou ville de départ
                  <AddressInput name="depart" placeholder="Gare de Creil" theme="none" zone="europe" value={depart} onChange={setDepart} />
                </label>
              )}

              {courante === 'arrivee' && (
                <label>Adresse ou ville d’arrivée
                  <AddressInput name="arrivee" placeholder="Mont-Saint-Michel ou Barcelone" theme="none" zone="europe" value={arrivee} onChange={setArrivee} />
                </label>
              )}

              {courante === 'aller' && (
                <div className="ac-champs ac-champs-2">
                  <label>Jour du départ<input type="date" min={demain} value={jourAller} onChange={e => setJourAller(e.target.value)} /></label>
                  <label>Heure de prise en charge<input type="time" value={heureAller} onChange={e => setHeureAller(e.target.value)} /></label>
                </div>
              )}

              {courante === 'retour' && (
                <div className="ac-champs ac-champs-2">
                  <label>{type === 'aller_retour' ? 'Jour du retour' : 'Dernier jour'}
                    <input type="date" min={jourAller || demain} value={jourRetour} onChange={e => setJourRetour(e.target.value)} />
                  </label>
                  {(type === 'aller_retour' || type === 'mise_a_disposition') && (
                    <label>{type === 'aller_retour' ? 'Heure de départ du retour' : 'Heure de fin, chaque jour'}
                      <input type="time" value={heureRetour} onChange={e => setHeureRetour(e.target.value)} />
                    </label>
                  )}
                </div>
              )}

              {courante === 'groupe' && (
                <>
                  <label>Nombre de passagers
                    <input type="number" min={1} max={500} value={passagers}
                      onChange={e => setPassagers(Number(e.target.value))} />
                  </label>
                  <label className="ac-coche">
                    <input type="checkbox" checked={enfants} onChange={e => setEnfants(e.target.checked)} />
                    <span>Le groupe comprend des mineurs (règles du transport d&apos;enfants)</span>
                  </label>
                </>
              )}

              {courante === 'programme' && (
                <label>Dites-nous ce que vous comptez faire
                  <textarea maxLength={3000} value={programme} onChange={e => setProgramme(e.target.value)}
                    placeholder="Jour 1 : Creil → Lourdes. Jour 2 : visites sur place…" />
                </label>
              )}
            </div>

            <Erreurs e={erreurs} />

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 16 }}>
              {/* `ac-btn-ligne` et non `ac-btn` nu : sans elle, le bouton sortait
                  gris sur gris et se lisait comme désactivé. Vu à l'écran le
                  2026-12-08, pas déduit du code. */}
              {position > 0 && (
                <button type="button" className="ac-btn ac-btn-ligne" onClick={precedent}>← Retour</button>
              )}
              {courante !== 'type' && (
                <button type="button" className="ac-btn ac-btn-or" onClick={suivant} disabled={calcul}>
                  {calcul ? 'Calcul de l’itinéraire…'
                    : position === questions.length - 1 ? 'Voir mon estimation' : 'Continuer →'}
                </button>
              )}
            </div>
          </>
        ) : (
          /* ── Le prix, puis seulement là, les coordonnées ─────────────────── */
          <>
            <h2 id="t-question" ref={titre} tabIndex={-1} style={{ outline: 'none', marginTop: 0 }}>Votre estimation</h2>
            {res.ok && res.estimation ? (
              <>
                <p style={{ margin: '6px 0 2px' }}>
                  <span className="ac-chiffre" style={{ fontSize: 34, color: 'var(--gold, #E8713C)' }}>{res.estimation.totalTtc}</span>{' '}
                  <span className="ac-note">{res.estimation.horsTaxes ? 'HT' : 'TTC'}</span>
                </p>
                {res.estimation.horsTaxes && (
                  <p className="ac-petit" style={{ margin: '0 0 6px' }}>
                    Voyage hors de France : prix <b>hors taxes</b>. La TVA dépend des pays traversés ; l&apos;autocariste la chiffre dans son offre.
                  </p>
                )}
                <p className="ac-note" style={{ margin: 0 }}>
                  {res.estimation.vehicules.join(' + ')} · {res.estimation.conducteurs} conducteur{res.estimation.conducteurs > 1 ? 's' : ''} · {res.estimation.solution}
                </p>
                <details style={{ marginTop: 12 }}>
                  <summary className="ac-note" style={{ cursor: 'pointer' }}>Voir le détail (HT)</summary>
                  <dl className="ac-kv">
                    {res.estimation.lignes.map((l, i) => (
                      <Fragment key={i}><dt>{l.libelle}</dt><dd className="ac-chiffre" style={{ textAlign: 'right' }}>{l.montant}</dd></Fragment>
                    ))}
                  </dl>
                </details>
                <p className="ac-petit">Estimation indicative. Chaque autocariste propose librement son prix ferme ; vous choisissez.</p>
              </>
            ) : res.ok ? (
              <p className="ac-note">Pas d&apos;estimation automatique pour ce voyage ({res.sansEstimation}). Les autocaristes vous répondent avec leurs prix.</p>
            ) : null}

            {res.ok && (
              <>
                <p className="ac-petit">De : {res.depart}<br />À : {res.arrivee}</p>
                {(res.departLocalise || res.arriveeLocalise) && (
                  <p className="ac-petit" style={{ color: 'var(--amber, #E9A23B)' }}>
                    {`Distance calculée depuis « ${res.departLocalise ?? res.depart} » jusqu’à « ${res.arriveeLocalise ?? res.arrivee} ».`}{' '}
                    Si ce n&apos;est pas le bon endroit, précisez l&apos;adresse : c&apos;est elle que recevra votre autocariste.
                  </p>
                )}
                <div style={{ marginTop: 10 }}>
                  <button type="button" className="ac-btn ac-btn-ligne" onClick={precedent}>← Modifier mon voyage</button>
                </div>

                <hr className="ac-separe" />
                <h3>Recevoir les offres fermes</h3>
                <p className="ac-note" style={{ marginTop: 0 }}>
                  Sans engagement. Les autocaristes disposent de {res.delaiHeures} h, à titre indicatif, après transmission de votre demande.
                </p>
                <form className="ac-champs" onSubmit={envoyer} noValidate>
                  <label>Vous êtes
                    <select name="client_type" value={clientType} onChange={e => setClientType(e.target.value)}>
                      <option value="particulier">Un particulier</option>
                      <option value="association">Une association, un club</option>
                      <option value="professionnel">Une entreprise</option>
                      <option value="public">Un établissement public, une école</option>
                    </select>
                  </label>
                  <label>Votre nom et prénom<input name="nom" autoComplete="name" required /></label>
                  {clientType !== 'particulier' && (
                    <label>Nom de votre {clientType === 'professionnel' ? 'entreprise' : clientType === 'public' ? 'établissement' : 'association ou de votre club'}
                      <input name="structure" autoComplete="organization" required />
                    </label>
                  )}
                  <label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
                  <label>Téléphone<input name="telephone" type="tel" autoComplete="tel" required /></label>
                  <label className="ac-coche">
                    <input type="checkbox" name="conditions" required />
                    <span>J&apos;accepte les <Link href="/autocar/conditions" style={{ color: 'var(--gold, #E8713C)' }}>conditions de la plateforme</Link> : Owise transmet ma demande ; je contracte avec l&apos;autocariste que je choisis.</span>
                  </label>
                  <Erreurs e={erreurs} />
                  <div><button type="submit" className="ac-btn ac-btn-or" disabled={envoi}>{envoi ? 'Envoi…' : 'Envoyer ma demande aux autocaristes'}</button></div>
                </form>
              </>
            )}
          </>
        )}
      </section>

      <aside className="ac-pile">
        {dejaDit.length > 0 && (
          <section className="ac-carte" aria-label="Ce que vous avez déjà dit">
            <h3 style={{ marginTop: 0 }}>Votre voyage</h3>
            <dl className="ac-kv">
              {dejaDit.map(d => (
                <Fragment key={d.cle}>
                  <dt>{d.etiquette}</dt>
                  <dd style={{ textAlign: 'right' }}>
                    {/* Chaque réponse est CLIQUABLE : se corriger ne doit pas
                        demander de tout recommencer. */}
                    <button type="button" onClick={() => revenirA(d.cle)}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', textDecoration: 'underline dotted', font: 'inherit' }}>
                      {d.valeur}
                    </button>
                  </dd>
                </Fragment>
              ))}
            </dl>
            {!res && <p className="ac-petit" style={{ marginBottom: 0 }}>Touchez une réponse pour la corriger.</p>}
          </section>
        )}
        {!res && (
          <section className="ac-carte">
            <h3>Ce que l&apos;estimation compte</h3>
            <ul className="ac-note" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              <li>Les temps de conduite et de repos légaux, et le second conducteur si nécessaire</li>
              <li>Les péages au tarif autocar et les parkings payants</li>
              <li>Le repas et l&apos;hôtel du conducteur quand il dort sur place</li>
              <li>Le retour du car à vide, la saison, plusieurs cars si le groupe l&apos;exige</li>
            </ul>
            <p className="ac-petit">Estimation tout compris : conducteurs, carburant, péages, frais de route. Chaque offre précise ce qu&apos;elle comprend.</p>
            <p className="ac-petit" style={{ marginBottom: 0 }}>
              Les autocaristes sont invités à répondre sous {delaiHeures} h{delaiCircuitHeures > delaiHeures ? ` (${delaiCircuitHeures} h pour un voyage de plusieurs jours)` : ""} —
              délai indicatif, qui court à compter de la transmission de votre demande.
            </p>
          </section>
        )}
      </aside>
    </div>
  )
}
