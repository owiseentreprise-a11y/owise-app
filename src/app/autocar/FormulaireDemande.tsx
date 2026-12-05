'use client'
import { Fragment, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import AddressInput from '@/components/AddressInput'
import { estimerAction, creerDemandeAction, type SaisieVoyage, type ResultatEstimation } from './actions'

const TYPES: { code: SaisieVoyage['type_prestation']; libelle: string }[] = [
  { code: 'aller_retour', libelle: 'Aller-retour' },
  { code: 'aller_simple', libelle: 'Aller simple' },
  { code: 'transfert', libelle: 'Transfert gare / aéroport' },
  { code: 'circuit', libelle: 'Circuit de plusieurs jours' },
  { code: 'mise_a_disposition', libelle: 'Mise à disposition' },
]

function Erreurs({ e }: { e: string[] }) {
  return e.length ? <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div> : null
}

export default function FormulaireDemande({ demain }: { demain: string }) {
  const router = useRouter()
  const [type, setType] = useState<SaisieVoyage['type_prestation']>('aller_retour')
  const [saisie, setSaisie] = useState<SaisieVoyage | null>(null)
  const [res, setRes] = useState<ResultatEstimation | null>(null)
  const [erreurs, setErreurs] = useState<string[]>([])
  const [calcul, setCalcul] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  /* Pilote l affichage du champ « structure » : un particulier n en voit pas. */
  const [clientType, setClientType] = useState('association')
  const avecRetour = type === 'aller_retour' || type === 'circuit' || type === 'mise_a_disposition'

  async function estimer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const s: SaisieVoyage = {
      type_prestation: type, depart: String(fd.get('depart') ?? ''), arrivee: String(fd.get('arrivee') ?? ''),
      jour_aller: String(fd.get('jour_aller') ?? ''), heure_aller: String(fd.get('heure_aller') ?? ''),
      jour_retour: avecRetour ? String(fd.get('jour_retour') ?? '') : '', /* La mise a disposition a aussi une heure de fin : c est elle qui donne l amplitude,
         donc le prix. Sans cette ligne l ecran repondait « Heure de fin invalide » alors que
         le champ etait rempli -- trouve au navigateur le 2026-12-05, invisible pour un
         controle qui appelle le calcul sans passer par le formulaire. */
      heure_retour: type === 'aller_retour' || type === 'mise_a_disposition' ? String(fd.get('heure_retour') ?? '') : '',
      passagers: Number(fd.get('passagers')), enfants: fd.get('enfants') === 'on', programme: String(fd.get('programme') ?? ''),
    }
    setCalcul(true); setErreurs([]); setRes(null)
    const r = await estimerAction(s)
    setCalcul(false)
    if (r.ok) { setRes(r); setSaisie(s) } else setErreurs(r.erreurs)
  }

  async function envoyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!saisie) return
    const fd = new FormData(e.currentTarget)
    setEnvoi(true); setErreurs([])
    const r = await creerDemandeAction(saisie, {
      client_type: String(fd.get('client_type')) as 'particulier', nom: String(fd.get('nom') ?? ''), structure: String(fd.get('structure') ?? ''), email: String(fd.get('email') ?? ''),
      telephone: String(fd.get('telephone') ?? ''), accepte_conditions: fd.get('conditions') === 'on',
    })
    if (r.ok) router.push(r.lien); else { setEnvoi(false); setErreurs(r.erreurs) }
  }

  return (
    <div className="ac-grille ac-grille-2">
      <section className="ac-carte" aria-labelledby="t-voyage">
        <h2 id="t-voyage">Votre voyage</h2>
        <form className="ac-champs" onSubmit={estimer} onChange={() => { if (res) setRes(null) }} noValidate>
          <label>Type de voyage
            <select name="type" value={type} onChange={e => setType(e.target.value as SaisieVoyage['type_prestation'])}>
              {TYPES.map(t => <option key={t.code} value={t.code}>{t.libelle}</option>)}
            </select>
          </label>
          <div className="ac-champs ac-champs-2">
            {/* SAISIE AVEC SUGGESTIONS, et c'est le MÊME composant que le VTC.

                Mesuré le 2026-12-05 au navigateur : « Parc Astérix » tapé à l'aveugle
                devenait « Les Arènes Romaines, Parc Astérix, 60128 Plailly » — Google
                choisissait seul un point à l'intérieur du parc, et le client ne voyait
                jamais ce qu'il avait réellement demandé.

                CE CHAMP NE SUFFISAIT PAS, et ce commentaire l'a prétendu à tort :
                il corrige ce que le client VOIT en tapant, mais le serveur réécrivait
                ensuite son choix avec l'étiquette de Google. Mesuré le même jour en
                base : choix « Gare de Creil SNCF… », enregistré « 41 Place Charles De
                Gaulle… ». La correction est dans `actions.ts` (voir `memeLieu`) :
                l'adresse de référence est celle du client.

                On réutilise `AddressInput` plutôt que d'en écrire un second : il porte
                les correctifs sur les noms d'aéroports (CDG, Orly) gagnés sur de vraies
                saisies de visiteurs. Thème « none » : aucun style en ligne, donc le champ
                prend l'apparence de l'autocar au lieu du blanc du VTC.

                `name` est inchangé : `fd.get('depart')` continue de marcher tel quel, et
                le serveur reçoit exactement ce qu'il recevait avant. */}
            {/* `zone="europe"` : un voyage de groupe sort de France, et le moteur sait
                deja le chiffrer hors taxes. Sans ce reglage, le champ n'acceptait que la
                France et la Belgique — Barcelone etait impossible a SAISIR. */}
            <label>Départ (adresse ou ville)<AddressInput name="depart" placeholder="Gare de Creil" theme="none" zone="europe" /></label>
            <label>Destination<AddressInput name="arrivee" placeholder="Mont-Saint-Michel ou Barcelone" theme="none" zone="europe" /></label>
            <label>Date de départ<input name="jour_aller" type="date" min={demain} required /></label>
            <label>Heure de prise en charge<input name="heure_aller" type="time" defaultValue="08:00" required /></label>
            {avecRetour && <label>{type === 'aller_retour' ? 'Date du retour' : 'Dernier jour'}<input name="jour_retour" type="date" min={demain} required /></label>}
            {(type === 'aller_retour' || type === 'mise_a_disposition') && (
              <label>{type === 'aller_retour' ? 'Heure de départ du retour' : 'Heure de fin, chaque jour'}<input name="heure_retour" type="time" defaultValue="18:00" required /></label>
            )}
            <label>Nombre de passagers<input name="passagers" type="number" min={1} max={500} defaultValue={50} required /></label>
          </div>
          <label className="ac-coche"><input type="checkbox" name="enfants" /><span>Le groupe comprend des mineurs (règles du transport d&apos;enfants)</span></label>
          {(type === 'circuit' || type === 'mise_a_disposition') && (
            <label>Votre programme, jour par jour<textarea name="programme" maxLength={3000} placeholder="Jour 1 : Creil → Lourdes. Jour 2 : visites sur place…" /></label>
          )}
          <Erreurs e={res ? [] : erreurs} />
          <div><button type="submit" className="ac-btn ac-btn-or" disabled={calcul}>{calcul ? 'Calcul de l’itinéraire…' : 'Voir mon estimation'}</button></div>
        </form>
      </section>

      <aside className="ac-pile">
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
          </section>
        )}
        {res?.ok && (
          <section className="ac-carte" aria-live="polite">
            <p className="ac-sur" style={{ margin: 0 }}>Estimation Owise</p>
            {res.estimation ? (
              <>
                <p style={{ margin: '6px 0 2px' }}><span className="ac-chiffre" style={{ fontSize: 34, color: 'var(--gold, #E8713C)' }}>{res.estimation.totalTtc}</span> <span className="ac-note">{res.estimation.horsTaxes ? 'HT' : 'TTC'}</span></p>
                {res.estimation.horsTaxes && <p className="ac-petit" style={{ margin: '0 0 6px' }}>Voyage hors de France : prix <b>hors taxes</b>. La TVA dépend des pays traversés ; l&apos;autocariste la chiffre dans son offre.</p>}
                <p className="ac-note" style={{ margin: 0 }}>{res.estimation.vehicules.join(' + ')} · {res.estimation.conducteurs} conducteur{res.estimation.conducteurs > 1 ? 's' : ''} · {res.estimation.solution}</p>
                <details style={{ marginTop: 12 }}>
                  <summary className="ac-note" style={{ cursor: 'pointer' }}>Voir le détail (HT)</summary>
                  <dl className="ac-kv">{res.estimation.lignes.map((l, i) => <Fragment key={i}><dt>{l.libelle}</dt><dd className="ac-chiffre" style={{ textAlign: 'right' }}>{l.montant}</dd></Fragment>)}</dl>
                </details>
                <p className="ac-petit">Estimation indicative. Chaque autocariste propose librement son prix ferme ; vous choisissez.</p>
              </>
            ) : <p className="ac-note">Pas d&apos;estimation automatique pour ce voyage ({res.sansEstimation}). Les autocaristes vous répondent avec leurs prix.</p>}
            <p className="ac-petit">De : {res.depart}<br />À : {res.arrivee}</p>
            {/* LES ESPACES SONT ÉCRITS À LA MAIN : l'espace qui ouvre un texte placé
                juste après une expression est supprimée à la compilation, en silence.
                Une phrase entière par expression, et un {' '} à chaque jointure. */}
            {(res.departLocalise || res.arriveeLocalise) && (
              <p className="ac-petit" style={{ color: 'var(--amber, #E9A23B)' }}>
                {`Distance calculée depuis « ${res.departLocalise ?? res.depart} » jusqu’à « ${res.arriveeLocalise ?? res.arrivee} ».`}{' '}
                Si ce n&apos;est pas le bon endroit, précisez l&apos;adresse : c&apos;est elle que recevra votre autocariste.
              </p>
            )}
            <hr className="ac-separe" />
            <h3>Recevoir les offres fermes</h3>
            {/* « Sous X h ouvrées » promettait plus que les conditions clients, qui parlent d'un
                délai INDICATIF en heures simples (article 4), et le compte à rebours ne part
                pas de l'envoi du formulaire : il part de la transmission aux autocaristes,
                faite à la main pendant la phase de lancement. */}
            <p className="ac-note" style={{ marginTop: 0 }}>Sans engagement. Les autocaristes disposent de {res.delaiHeures} h, à titre indicatif, après transmission de votre demande.</p>
            <form className="ac-champs" onSubmit={envoyer} noValidate>
              <label>Vous êtes
                <select name="client_type" value={clientType} onChange={e => setClientType(e.target.value)}>
                  <option value="particulier">Un particulier</option><option value="association">Une association, un club</option>
                  <option value="professionnel">Une entreprise</option><option value="public">Un établissement public, une école</option>
                </select>
              </label>
              {/* Un seul champ « Nom ou structure » ne disait pas à QUI on parle : au rappel,
                  impossible de savoir si on demande Martin Dupont ou le club de handball.
                  Deux champs, et le second n'apparaît que s'il a un sens : un particulier
                  n'en voit qu'un, donc aucune demande perdue. */}
              <label>Votre nom et prénom<input name="nom" autoComplete="name" required /></label>
              {clientType !== 'particulier' && (
                <label>Nom de votre {clientType === 'professionnel' ? 'entreprise' : clientType === 'public' ? 'établissement' : 'association ou de votre club'}<input name="structure" autoComplete="organization" required /></label>
              )}
              <label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
              <label>Téléphone<input name="telephone" type="tel" autoComplete="tel" required /></label>
              <label className="ac-coche"><input type="checkbox" name="conditions" required /><span>J&apos;accepte les <Link href="/autocar/conditions" style={{ color: 'var(--gold, #E8713C)' }}>conditions de la plateforme</Link> : Owise transmet ma demande ; je contracte avec l&apos;autocariste que je choisis.</span></label>
              <Erreurs e={erreurs} />
              <div><button type="submit" className="ac-btn ac-btn-or" disabled={envoi}>{envoi ? 'Envoi…' : 'Envoyer ma demande aux autocaristes'}</button></div>
            </form>
          </section>
        )}
      </aside>
    </div>
  )
}
