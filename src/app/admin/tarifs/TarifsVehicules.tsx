'use client'

import { useState, useTransition } from 'react'
import { updateTarifVehicule } from './actions'
import { formaterMontant } from '@/lib/montant'

type Tarif = {
  id: string
  vehicule: string
  prise_en_charge: number
  prix_km: number
  /* Mise a disposition, en euros par heure entamee. `null` = sur devis :
     la page publique affiche alors « sur devis » au lieu d'un prix. */
  prix_heure: number | null
  /* Mise a disposition : le km AU-DELA du forfait (20 km par heure reservee).
     Separe de `prix_km`, et c'est voulu : `prix_km` est le tarif d'un
     transfert, celui-ci est une penalite de depassement. Le marche parisien
     les separe franchement — 1,25 EUR/km contre 2,00 EUR/km. */
  prix_km_sup: number | null
  /* Longue distance (2026-11-23) : le km AU-DELA du seuil regle dans les
     parametres (100 km). `null` = pas de regle pour ce vehicule. */
  prix_km_longue_distance: number | null
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t3)', fontWeight: 500 }}>
        {label}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input
          type="number"
          step="0.01"
          defaultValue={value}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          style={{
            flex: 1, background: 'var(--elevated)', border: '1px solid var(--gb)',
            borderRadius: 7, padding: '8px 10px', fontSize: 13,
            color: 'var(--t1)', fontFamily: 'var(--font-jetbrains), monospace',
            outline: 'none', width: '100%', boxSizing: 'border-box' as const,
          }}
        />
        <span style={{ fontSize: 11, color: 'var(--t3)', flexShrink: 0 }}>€</span>
      </div>
    </div>
  )
}

/**
 * Comme NumField, mais le vide est une valeur : il signifie « sur devis ».
 * Sans ce champ a part, saisir rien donnerait 0, et la page publique
 * afficherait « 0 EUR de l'heure » — un prix faux vaut moins que pas de prix.
 */
function NumFieldVide({ label, value, onChange, aide, unite = '€/h', vide = 'sur devis' }: {
  label: string; value: number | null; onChange: (v: number | null) => void; vide?: string
  aide?: string; unite?: string
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t3)', fontWeight: 500 }}>
        {label}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input
          type="number"
          step="0.05"
          min="0"
          placeholder={vide}
          defaultValue={value ?? ''}
          onChange={e => {
            const brut = e.target.value.trim()
            onChange(brut === '' ? null : (parseFloat(brut) || 0))
          }}
          style={{
            flex: 1, background: 'var(--elevated)', border: '1px solid var(--gb)',
            borderRadius: 7, padding: '8px 10px', fontSize: 13,
            color: 'var(--t1)', fontFamily: 'var(--font-jetbrains), monospace',
            outline: 'none', width: '100%', boxSizing: 'border-box' as const,
          }}
        />
        <span style={{ fontSize: 11, color: 'var(--t3)', flexShrink: 0 }}>{unite}</span>
      </div>
      {aide && <div style={{ fontSize: 10, color: 'var(--t3)' }}>{aide}</div>}
    </div>
  )
}

function VehiculeCard({ tarif }: { tarif: Tarif }) {
  const [data, setData] = useState({ ...tarif })
  const [pending, startTransition] = useTransition()
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ICONS: Record<string, string> = {
    'Berline': '🚘',
    'Berline Premium': '🚙',
    'Van 7 places': '🚐',
    'Grand Van 8 places': '🚌',
  }

  function save() {
    setSaved(false); setError(null)
    startTransition(async () => {
      const res = await updateTarifVehicule(tarif.id, {
        prise_en_charge: data.prise_en_charge,
        prix_km:         data.prix_km,
        prix_heure:      data.prix_heure,
        prix_km_sup:     data.prix_km_sup,
        prix_km_longue_distance: data.prix_km_longue_distance,
      })
      if (res.error) setError(res.error)
      else setSaved(true)
    })
  }

  return (
    <div style={{
      background: 'var(--elevated)', border: '1px solid var(--gb)',
      borderRadius: 12, padding: '20px',
      display: 'flex', flexDirection: 'column', gap: 14,
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
        <span style={{ fontSize: 22 }}>{ICONS[tarif.vehicule] ?? '🚗'}</span>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--t1)' }}>{tarif.vehicule}</div>
          <div style={{ fontSize: 10, color: 'var(--t3)' }}>Prix = prise en charge + distance × prix/km</div>
        </div>
      </div>

      {/* Champs */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <NumField label="Prise en charge (€)" value={data.prise_en_charge}
          onChange={v => setData(d => ({ ...d, prise_en_charge: v }))} />
        <NumField label="Prix / km (€)" value={data.prix_km}
          onChange={v => setData(d => ({ ...d, prix_km: v }))} />
      </div>

      {/* MISE A DISPOSITION — ajoutee le 2026-11-13.
          Separee des deux champs ci-dessus parce qu'elle ne sert pas au meme
          calcul : un transfert se paie a la distance, une mise a disposition
          a la duree. Les melanger dans la meme grille laisserait croire
          qu'elles s'additionnent. */}
      <div style={{ borderTop: '1px solid var(--gb)', paddingTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <NumFieldVide
          label="À disposition (€/h)"
          value={data.prix_heure}
          onChange={v => setData(d => ({ ...d, prix_heure: v }))}
          aide={data.prix_heure == null
            ? 'Vide : ce véhicule sera affiché \u00ab sur devis \u00bb.'
            : `4 h · ${data.prix_heure * 4} €    8 h · ${data.prix_heure * 8} €`}
        />
        <NumFieldVide
          label="Km au-delà (€)"
          value={data.prix_km_sup}
          unite="€/km"
          onChange={v => setData(d => ({ ...d, prix_km_sup: v }))}
          aide={data.prix_km_sup == null
            ? 'Vide : aucun dépassement facturé.'
            : '20 km/h compris    4 h · 80 km'}
        />
      </div>

      {/* LONGUE DISTANCE — ajoutee le 2026-11-23. Le seuil (100 km) est un
          reglage commun, dans « Parametres globaux » plus bas. */}
      <div style={{ borderTop: '1px solid var(--gb)', paddingTop: 12 }}>
        <NumFieldVide
          label="Km longue distance (€)"
          value={data.prix_km_longue_distance}
          unite="€/km"
          vide="aucun"
          onChange={v => setData(d => ({ ...d, prix_km_longue_distance: v }))}
          aide={data.prix_km_longue_distance == null
            ? 'Vide : le prix du km reste le même quelle que soit la distance.'
            : `Au-delà du seuil longue distance, chaque km coûte ${formaterMontant(data.prix_km_longue_distance)} (aller + retour à vide). Sauf aller-retour le même jour.`}
        />
        {/* Garde-fou (2026-11-29) : un km longue distance MOINS cher que le km normal
            ferait baisser le prix des longs trajets — l'inverse de la règle. Permis
            (c'est votre décision), mais jamais sans le voir. */}
        {data.prix_km_longue_distance != null && data.prix_km_longue_distance < data.prix_km && (
          <div role="alert" style={{ fontSize: 11, color: 'var(--red-txt)', marginTop: 6 }}>
            ⚠ Le km longue distance ({formaterMontant(data.prix_km_longue_distance)}) est moins cher que le km normal ({formaterMontant(data.prix_km)}) : les longs trajets coûteraient moins cher au km que les courts.
          </div>
        )}
      </div>

      {/* Simulation */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--gb)',
        borderRadius: 8, padding: '10px 14px', fontSize: 10, color: 'var(--t2)',
        fontFamily: 'var(--font-jetbrains), monospace', display: 'flex', gap: 16, flexWrap: 'wrap',
      }}>
        <span>CDG → Paris (~32km) : <strong style={{ color: 'var(--gold)' }}>{(data.prise_en_charge + 32 * data.prix_km).toFixed(0)} €</strong></span>
        <span>Orly → Paris (~22km) : <strong style={{ color: 'var(--gold)' }}>{(data.prise_en_charge + 22 * data.prix_km).toFixed(0)} €</strong></span>
        <span>Creil → CDG (~35km) : <strong style={{ color: 'var(--gold)' }}>{(data.prise_en_charge + 35 * data.prix_km).toFixed(0)} €</strong></span>
        <span>Compiègne → CDG (~80km) : <strong style={{ color: 'var(--gold)' }}>{(data.prise_en_charge + 80 * data.prix_km).toFixed(0)} €</strong></span>
      </div>

      {/* Feedback */}
      {error && <div style={{ fontSize: 11, color: 'var(--red-txt)' }}>Erreur : {error}</div>}
      {saved && <div style={{ fontSize: 11, color: 'var(--grn)' }}>✓ Enregistré</div>}

      {/* Save */}
      <button
        onClick={save}
        disabled={pending}
        style={{
          padding: '9px 18px', borderRadius: 8,
          background: pending ? 'var(--elevated)' : 'var(--gold)',
          color: pending ? 'var(--t2)' : 'var(--base)',
          fontSize: 12, fontWeight: 600, border: 'none',
          cursor: pending ? 'wait' : 'pointer',
          transition: 'background .15s', alignSelf: 'flex-end',
        }}
      >
        {pending ? 'Enregistrement…' : '✓ Enregistrer les modifications'}
      </button>
    </div>
  )
}

export default function TarifsVehicules({ tarifs }: { tarifs: Tarif[] }) {
  /* L'ordre de la gamme, du plus petit au plus grand. Le Grand Van 8 places
   a rejoint la liste le 2026-11-09 : il n'avait aucune carte, donc aucun
   reglage de prix possible. */
  const order = ['Berline', 'Berline Premium', 'Van 7 places', 'Grand Van 8 places']
  const sorted = [...tarifs].sort((a, b) => order.indexOf(a.vehicule) - order.indexOf(b.vehicule))

  /* Un véhicule plus grand ne doit jamais coûter moins cher que le précédent.
     Le défaut a déjà eu lieu : avant le 2026-11-03 le Grand Van revenait moins
     cher que le Van 7 places sur 101 liaisons sur 127, et rien ne le disait.
     Maintenant que les quatre prix se règlent à la main, l'écran le dit tout
     seul — il ne bloque pas la saisie, il la signale. */
  const incoherences: string[] = []
  for (let i = 1; i < sorted.length; i++) {
    const avant = sorted[i - 1], apres = sorted[i]
    if (Number(apres.prix_km) < Number(avant.prix_km)) {
      incoherences.push(`${apres.vehicule} coûte moins cher du kilomètre que ${avant.vehicule}`)
    }
    if (Number(apres.prise_en_charge) < Number(avant.prise_en_charge)) {
      incoherences.push(`${apres.vehicule} a une prise en charge inférieure à ${avant.vehicule}`)
    }
  }
  /* Le Grand Van sans ligne à lui : le prix se calcule encore depuis le Van. */
  const grandVanAbsent = !tarifs.some(t => t.vehicule === 'Grand Van 8 places')

  return (
    <>
      {grandVanAbsent && (
        <div style={{
          marginBottom: 14, padding: '10px 14px', borderRadius: 8, fontSize: 11.5,
          background: 'rgba(232,160,48,.08)', border: '1px solid rgba(232,160,48,.3)', color: 'var(--t1)',
        }}>
          <strong>Grand Van 8 places :</strong> pas encore de tarif à lui. Son prix est pour
          l’instant calculé depuis le Van 7 places (+ 0,10 € du kilomètre).
        </div>
      )}
      {incoherences.length > 0 && (
        <div style={{
          marginBottom: 14, padding: '10px 14px', borderRadius: 8, fontSize: 11.5,
          background: 'rgba(217,84,84,.08)', border: '1px solid rgba(217,84,84,.35)', color: 'var(--t1)',
        }}>
          <strong>À vérifier :</strong>{' '}
          {incoherences.join(' · ')}. Un véhicule plus grand devrait coûter plus cher.
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
        {sorted.map(t => <VehiculeCard key={t.id} tarif={t} />)}
      </div>
    </>
  )
}
