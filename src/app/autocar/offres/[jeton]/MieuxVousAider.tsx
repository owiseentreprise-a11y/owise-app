'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { qualifierDemandeAction } from '../../actions'
import {
  RECURRENCES, LIBELLE_RECURRENCE, SOUPLESSES, LIBELLE_SOUPLESSE, CANAUX, LIBELLE_CANAL,
  type Qualification, type Recurrence, type Souplesse, type Canal,
} from '@/modules/autocar/plateforme'

/**
 * Pendant que le client attend ses offres, on lui pose les questions qui n'avaient pas leur
 * place sur le formulaire d'accueil : chaque champ ajouté AVANT l'envoi fait perdre des
 * demandes, alors qu'ici il est déjà engagé et répond volontiers.
 *
 * Tout est facultatif, et c'est écrit. Les questions sont rangées par ce qu'elles
 * rapportent : la répétition du voyage d'abord — un club qui part tous les mois vaut vingt
 * fois un mariage, et personne ne la demande.
 */
export default function MieuxVousAider({ jeton, demain }: { jeton: string; demain: string }) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [q, setQ] = useState<Qualification>({})
  const [erreurs, setErreurs] = useState<string[]>([])
  const [envoi, setEnvoi] = useState(false)
  const [fait, setFait] = useState(false)

  const maj = (p: Partial<Qualification>) => setQ(x => ({ ...x, ...p }))

  if (fait) return (
    <section className="ac-carte">
      <h3>Merci</h3>
      <p className="ac-note" style={{ margin: 0 }}>C’est noté. Ces précisions nous aident à vous rappeler au bon moment, et de la bonne façon.</p>
    </section>
  )

  /* LE NOMBRE DE QUESTIONS EST COMPTE A LA MAIN, et il y en a SIX : recurrence,
     souplesse, decideur, date de decision, fonction, canal. La phrase annoncait
     « cinq » — un champ ajoute sans corriger ce nombre, et le client ouvre un
     formulaire plus long que promis. Qui ajoute ou retire un champ dans le
     formulaire ci-dessous corrige ce nombre. */
  if (!ouvert) return (
    <section className="ac-carte">
      <h3>Nous aider à mieux vous servir</h3>
      <p className="ac-note" style={{ margin: '6px 0 12px' }}>Six questions, toutes facultatives. Elles nous disent quand vous rappeler, et permettent parfois d’obtenir un prix plus bas.</p>
      <button type="button" className="ac-btn ac-btn-ligne" onClick={() => setOuvert(true)}>Répondre (1 minute)</button>
    </section>
  )

  async function enregistrer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setEnvoi(true); setErreurs([])
    const r = await qualifierDemandeAction(jeton, q)
    setEnvoi(false)
    if (r.ok) { setFait(true); router.refresh() } else setErreurs(r.erreurs)
  }

  return (
    <section className="ac-carte">
      <h3>Nous aider à mieux vous servir</h3>
      <p className="ac-petit" style={{ margin: '6px 0 12px' }}>Tout est facultatif. Répondez à ce que vous voulez.</p>

      <form className="ac-champs" onSubmit={enregistrer} noValidate>
        <label>Ce voyage se répète-t-il&nbsp;?
          <select value={q.recurrence ?? ''} onChange={e => maj({ recurrence: (e.target.value || null) as Recurrence | null })}>
            <option value="">Je ne sais pas encore</option>
            {RECURRENCES.map(r => <option key={r} value={r}>{LIBELLE_RECURRENCE[r]}</option>)}
          </select>
        </label>

        <label>Vos dates sont-elles souples&nbsp;?
          <select value={q.souplesse ?? ''} onChange={e => maj({ souplesse: (e.target.value || null) as Souplesse | null })}>
            <option value="">Sans réponse</option>
            {SOUPLESSES.map(s => <option key={s} value={s}>{LIBELLE_SOUPLESSE[s]}</option>)}
          </select>
        </label>
        <p className="ac-petit" style={{ margin: '-6px 0 0' }}>Un jour de décalage suffit parfois à libérer un car moins cher.</p>

        <fieldset className="ac-detail" style={{ gap: 8 }}>
          <legend>Est-ce vous qui décidez&nbsp;?</legend>
          <div className="ac-ouinon">
            {[true, false].map(v => (
              <label key={String(v)} className="ac-coche">
                <input type="radio" name="decideur" checked={q.decideur === v} onChange={() => maj({ decideur: v })} />
                <span>{v ? 'Oui' : 'Non, il faut un accord'}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label>Vous décidez avant quelle date&nbsp;?
          <input type="date" min={demain} value={q.decision_avant ?? ''} onChange={e => maj({ decision_avant: e.target.value || null })} />
        </label>

        <label>Votre fonction
          <input type="text" maxLength={120} placeholder="Président, trésorier, responsable des achats…" value={q.fonction ?? ''} onChange={e => maj({ fonction: e.target.value })} />
        </label>

        <label>Comment préférez-vous qu’on vous joigne&nbsp;?
          <select value={q.canal ?? ''} onChange={e => maj({ canal: (e.target.value || null) as Canal | null })}>
            <option value="">Sans préférence</option>
            {CANAUX.map(c => <option key={c} value={c}>{LIBELLE_CANAL[c]}</option>)}
          </select>
        </label>

        {erreurs.length > 0 && <div className="ac-erreurs" role="alert"><ul style={{ margin: 0, paddingLeft: 18 }}>{erreurs.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="submit" className="ac-btn ac-btn-or" disabled={envoi}>{envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
          <button type="button" className="ac-btn ac-btn-ligne" onClick={() => setOuvert(false)}>Plus tard</button>
        </div>
      </form>
    </section>
  )
}
