'use client'
import { useState } from 'react'
import Link from 'next/link'
import { inscrireAutocaristeAction, renvoyerLienAction } from '../partenaire/actions'

export default function FormulaireInscription() {
  const [envoi, setEnvoi] = useState(false)
  const [erreurs, setErreurs] = useState<string[]>([])
  const [fait, setFait] = useState(false)
  const [perdu, setPerdu] = useState<'non' | 'saisie' | 'envoye'>('non')

  async function soumettre(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    setEnvoi(true); setErreurs([])
    const r = await inscrireAutocaristeAction({
      siren: String(fd.get('siren') ?? ''),
      raison_sociale: String(fd.get('raison_sociale') ?? ''),
      email: String(fd.get('email') ?? ''),
      telephone: String(fd.get('telephone') ?? ''),
      departements: String(fd.get('departements') ?? '').toUpperCase().split(/[\s,;]+/).filter(Boolean).map(d => d.padStart(2, '0')),
      places_max: Number(fd.get('places_max')),
      nb_vehicules: Number(fd.get('nb_vehicules')),
      adresse_siege: String(fd.get('adresse_siege') ?? ''),
      tva_intracom: String(fd.get('tva_intracom') ?? ''),
      accepte_cgu: fd.get('cgu') === 'on',
    })
    setEnvoi(false)
    if (r.ok) setFait(true); else setErreurs(r.erreurs)
  }

  async function lienPerdu(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    await renvoyerLienAction(String(new FormData(e.currentTarget).get('siren') ?? ''))
    setPerdu('envoye')
  }

  if (fait) return (
    <div className="ac-ok" role="status">
      C&apos;est enregistré. Un lien vers votre espace vient de partir à l&apos;adresse indiquée : déposez-y vos pièces (licence, assurance, URSSAF, Kbis).
    </div>
  )

  return (
    <>
      <form onSubmit={soumettre} className="ac-champs" noValidate>
        <div className="ac-champs ac-champs-2">
          <label>SIREN<input name="siren" inputMode="numeric" autoComplete="off" placeholder="414 125 559" required /></label>
          <label>Raison sociale<input name="raison_sociale" autoComplete="organization" required /></label>
          <label>E-mail des réservations<input name="email" type="email" autoComplete="email" required /></label>
          <label>Téléphone<input name="telephone" type="tel" autoComplete="tel" required /></label>
          <label>Places du plus grand car<input name="places_max" type="number" min={10} max={95} defaultValue={57} required /></label>
          <label>Nombre de cars<input name="nb_vehicules" type="number" min={1} defaultValue={1} required /></label>
        </div>
        <label>Adresse du siège<input name="adresse_siege" autoComplete="street-address" placeholder="12 rue des Tilleuls, 60000 Beauvais" required /></label>
        <label>Numéro de TVA intracommunautaire <span style={{ color: '#AFA496' }}>— laissez vide si vous n&apos;en avez pas</span><input name="tva_intracom" autoComplete="off" placeholder="FR12345678901" /></label>
        <label>Départements de départ desservis<input name="departements" placeholder="60, 95, 80" required /></label>
        <label className="ac-coche">
          <input type="checkbox" name="cgu" required />
          <span>J&apos;accepte les <Link href="/autocar/conditions-autocaristes" style={{ color: 'var(--gold, #E8713C)' }}>conditions des autocaristes</Link>, dont la commission et l&apos;interdiction de conclure en dehors de la plateforme le voyage qu&apos;elle m&apos;a transmis.</span>
        </label>
        {erreurs.length > 0 && <div className="ac-erreurs" role="alert"><ul>{erreurs.map(x => <li key={x}>{x}</li>)}</ul></div>}
        <div><button type="submit" className="ac-btn ac-btn-or" disabled={envoi}>{envoi ? 'Vérification…' : 'Créer mon espace'}</button></div>
      </form>
      <hr className="ac-separe" />
      {perdu === 'non' && <button type="button" className="ac-btn ac-btn-ligne" onClick={() => setPerdu('saisie')}>Déjà inscrit ? Recevoir mon lien</button>}
      {perdu === 'saisie' && (
        <form onSubmit={lienPerdu} className="ac-champs">
          <label>Votre SIREN<input name="siren" inputMode="numeric" required /></label>
          <div><button type="submit" className="ac-btn ac-btn-ligne">Envoyer mon lien</button></div>
        </form>
      )}
      {perdu === 'envoye' && <p className="ac-note" role="status">Si ce SIREN est inscrit, un nouveau lien vient de partir à l&apos;adresse enregistrée.</p>}
    </>
  )
}
