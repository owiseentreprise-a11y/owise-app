'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { donnerAvisAction } from '../../actions'

/** Trois choix Oui / Non, accessibles au clavier. */
function OuiNon({ nom, legende, valeur, choisir }: { nom: string; legende: string; valeur: boolean | null; choisir: (v: boolean) => void }) {
  return (
    <fieldset className="ac-detail" style={{ gap: 8 }}>
      <legend>{legende}</legend>
      <div className="ac-ouinon">
        {[true, false].map(v => (
          <label key={String(v)} className="ac-coche"><input type="radio" name={nom} checked={valeur === v} onChange={() => choisir(v)} /><span>{v ? 'Oui' : 'Non'}</span></label>
        ))}
      </div>
    </fieldset>
  )
}

function Note({ nom, legende, valeur, choisir }: { nom: string; legende: string; valeur: number | null; choisir: (n: number) => void }) {
  return (
    <fieldset className="ac-detail" style={{ gap: 8 }}>
      <legend>{legende}</legend>
      <div className="ac-notes" role="radiogroup">
        {[1, 2, 3, 4, 5].map(n => (
          <label key={n}><input type="radio" name={nom} checked={valeur === n} onChange={() => choisir(n)} aria-label={`${n} sur 5`} /><span>{n}</span></label>
        ))}
      </div>
    </fieldset>
  )
}

/** Après le retour : le client dit ce qui s'est passé. Ses réponses deviennent les chiffres que les futurs clients verront. */
export default function AvisVoyage({ jeton, autocariste, dejaDonne }: { jeton: string; autocariste: string; dejaDonne: boolean }) {
  const router = useRouter()
  const [realise, setRealise] = useState<boolean | null>(null)
  const [car, setCar] = useState<boolean | null>(null)
  const [prix, setPrix] = useState<boolean | null>(null)
  const [note, setNote] = useState<number | null>(null)
  const [noteC, setNoteC] = useState<number | null>(null)
  const [texte, setTexte] = useState('')
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false)
  if (dejaDonne) return <div className="ac-ok" role="status" style={{ marginTop: 14 }}>Merci : votre avis sur ce voyage est enregistré. Il aide les prochains groupes à choisir.</div>
  return (
    <form className="ac-champs" style={{ marginTop: 16 }} onSubmit={async ev => {
      ev.preventDefault(); setEn(true); setE([])
      if (realise === null) { setEn(false); setE(['Dites d’abord si le voyage a eu lieu.']); return }
      const r = await donnerAvisAction(jeton, { realise, carConforme: car, prixConforme: prix, note, noteConducteur: noteC, texte })
      setEn(false); if (r.ok) router.refresh(); else setE(r.erreurs)
    }}>
      <h3 style={{ fontSize: 16 }}>Comment s’est passé votre voyage ?</h3>
      <p className="ac-petit" style={{ margin: 0 }}>Deux minutes. Vos réponses sont publiées sous forme de chiffres (note, « car conforme », « prix respecté ») à côté des offres de {autocariste}.</p>
      <OuiNon nom="realise" legende="Le voyage a-t-il eu lieu ?" valeur={realise} choisir={setRealise} />
      {realise === true && (<>
        <OuiNon nom="car" legende="Le car était-il celui promis (places, équipements) ?" valeur={car} choisir={setCar} />
        <OuiNon nom="prix" legende="Avez-vous payé le prix de l’offre, sans supplément imprévu ?" valeur={prix} choisir={setPrix} />
        <Note nom="note" legende={`Votre note pour ${autocariste}`} valeur={note} choisir={setNote} />
        <Note nom="noteC" legende="Votre note pour le conducteur (facultatif)" valeur={noteC} choisir={setNoteC} />
      </>)}
      {realise !== null && (
        <label>{realise ? 'Un mot (facultatif, non publié)' : 'Que s’est-il passé ? (non publié)'}
          <textarea value={texte} onChange={ev => setTexte(ev.target.value)} maxLength={1000} />
        </label>
      )}
      {e.length > 0 && <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div>}
      <div><button type="submit" className="ac-btn ac-btn-or" disabled={en || realise === null}>{en ? 'Envoi…' : 'Envoyer mon avis'}</button></div>
    </form>
  )
}
