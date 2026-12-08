'use client'

import { ANNULATION_COURTE, ANNULATION_COURTE_EN } from '@/lib/conditions'

import { useState, useTransition, useMemo, useRef, useEffect, useCallback } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { createReservationCheckout } from './actions'
import { validerCodeParrainage } from '@/app/espace-client/actions-parrainage'
import { searchLieux, LIEUX_CONNUS } from '@/lib/lieux'
import { searchAddresses, fetchPlaceDetails, getSuggestionIcon, libelleChoisi, type AddressSuggestion } from '@/lib/addressSearch'
import { fbInitCheckout, fbLead, fbViewContent, COOKIE_KEY } from '@/lib/pixel'
import { logFunnel } from '@/lib/funnel'
import { codeErreur } from '@/lib/funnel-confidentialite'
import { lieuPourStatistique } from '@/lib/estimation-anonyme'
import { lireOrigine } from '@/lib/origine-visite'
import { memoriserEstimation } from '@/lib/contact-clic'
import ReservationSummary from './ReservationSummary'
import { verifierReservation, verifierTrajet } from '@/lib/validationReservation'
import { textes, messageDansLaLangue, JUMEAU_RESERVATION, type Langue } from '@/lib/langue'
import {
  calculerPrix,
  calculerPrixKm,
  allerRetourMemeJour,
  calculerPrixEtapes,
  detectZone,
  isForfaitZone,
  AIRPORT_COL,
  VEHICULE_NOM,
  type TarifCalc,
  type GrilleCalc,
  type ZoneCalc,
  type ParamsCalc,
} from '@/lib/calcPrix'

// ── Types ─────────────────────────────────────────────────────────────────────

type Zone         = { id: string; nom: string; code: string; type: string; prefixes_postaux: string[] }
type Grille       = { zone_depart_id: string; zone_arrivee_id: string; prix_berline: number }
type TarifVehicule = { vehicule: string; prise_en_charge: number; prix_km: number; cdg_fixe: number; orly_fixe: number; beauvais_fixe: number }
type AdresseVal   = { label: string; codePostal: string; lat?: number; lng?: number }

// ── Helpers ───────────────────────────────────────────────────────────────────
// detectZone / isForfaitZone / calculerPrix / calculerPrixKm vivent dans
// @/lib/calcPrix — source unique partagée avec actions.ts (serveur) et la
// vitrine, pour garantir que le prix affiché = le prix facturé.

/** Complète une adresse tapée sans choisir de suggestion avec ses coordonnées. */
async function resoudreAdresse(a: AdresseVal): Promise<AdresseVal> {
  if (a.lat && a.lng) return a
  if (a.label.trim().length < 3) return a
  try {
    const json = await (await fetch(`/api/geocode?q=${encodeURIComponent(a.label)}`)).json()
    if (json.lat && json.lng) {
      return { ...a, lat: json.lat, lng: json.lng, codePostal: a.codePostal || (json.codePostal ?? '') }
    }
  } catch {}
  return a
}

async function fetchDistanceKm(dep: AdresseVal, arr: AdresseVal): Promise<number | null> {
  if (!dep.lng || !dep.lat || !arr.lng || !arr.lat) return null
  try {
    const url = `/api/distance?olat=${dep.lat}&olng=${dep.lng}&dlat=${arr.lat}&dlng=${arr.lng}`
    const res  = await fetch(url)
    const json = await res.json()
    return json.km ?? null
  } catch {
    return null
  }
}

// ── AddressInput ──────────────────────────────────────────────────────────────

type Suggestion = AddressSuggestion & { postcode?: string; city?: string }

function AddressInput({
  value, placeholder, icon, onSelect,
}: {
  value: AdresseVal
  placeholder: string
  icon: React.ReactNode
  onSelect: (val: AdresseVal) => void
}) {
  const [query, setQuery]             = useState(value.label)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [open, setOpen]               = useState(false)
  const [focused, setFocused]         = useState(-1)
  const [loading, setLoading]         = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wrapRef  = useRef<HTMLDivElement>(null)

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setQuery(value.label) }, [value.label])

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const search = useCallback(async (q: string) => {
    if (q.length < 2) { setSuggestions([]); setOpen(false); return }
    setLoading(true)
    try {
      const all = await searchAddresses(q)
      setSuggestions(all)
      setOpen(all.length > 0)
    } finally {
      setLoading(false)
    }
  }, [])

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const q = e.target.value
    setQuery(q)
    setFocused(-1)
    /* LA FRAPPE REMONTE TOUJOURS AU FORMULAIRE.
       Cette ligne portait `if (value.label && q !== value.label)`. Tant que
       le parent était vide — c'est-à-dire tant que le visiteur n'avait rien
       choisi dans la liste — `value.label` valait `''`, la condition était
       FAUSSE, et rien de ce qu'il tapait ne remontait. Le champ affichait
       son adresse, le formulaire ne l'avait jamais reçue : aucun prix, et
       au clic « Adresse de départ requise » sous un champ visiblement
       rempli. Mesuré en production le 2026-11-15.
       Les deux autres champs d'adresse du site (`AddressInput.tsx`,
       `VitrineBody.tsx`) transmettent sans condition depuis toujours : seul
       le tunnel qui encaisse perdait la saisie.
       Le code postal est bien remis à vide : une adresse retouchée n'est
       plus celle qu'on avait résolue, et garder son code postal ferait
       chiffrer un trajet avec les coordonnées d'un autre. C'est l'effet de
       re-résolution, plus bas, qui va la résoudre de nouveau. */
    if (q !== value.label) onSelect({ label: q, codePostal: '' })
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => search(q), 280)
  }

  async function pick(s: Suggestion) {
    setQuery(s.label)
    setSuggestions([])
    setOpen(false)
    setFocused(-1)
    // Adresse sélectionnée — récupérer lat/lng si c'est un lieu Google
    if (s.isGoogle && s.placeId) {
      onSelect({ label: s.label, codePostal: '' })
      const details = await fetchPlaceDetails(s.placeId)
      if (details) onSelect({ label: libelleChoisi(s.label, details.label), codePostal: details.codePostal, lat: details.lat, lng: details.lng })
    } else {
      onSelect({ label: s.label, codePostal: s.codePostal ?? s.postcode ?? '', lat: s.lat, lng: s.lng })
    }
  }

  function handleKey(e: React.KeyboardEvent) {
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocused(f => Math.min(f + 1, suggestions.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setFocused(f => Math.max(f - 1, 0)) }
    if (e.key === 'Enter' && focused >= 0) { e.preventDefault(); pick(suggestions[focused]) }
    if (e.key === 'Escape') { setOpen(false); setFocused(-1) }
  }

  const hasSelection = !!value.codePostal

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', zIndex: 1, display: 'flex', alignItems: 'center' }}>
          {icon}
        </span>
        {loading && (
          <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--t2)" strokeWidth={2} style={{ animation: 'spin 1s linear infinite' }}>
              <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
            </svg>
          </span>
        )}
        {hasSelection && !loading && (
          <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--green)', fontSize: 14, pointerEvents: 'none' }}>✓</span>
        )}
        <input
          className="res-input"
          style={{
            width: '100%', boxSizing: 'border-box',
            background: 'rgba(var(--papier-rvb),.95)',
            border: `1px solid ${hasSelection ? 'rgba(var(--vert-rvb),.35)' : open ? 'rgba(var(--or-rvb),.5)' : 'rgba(var(--contraste-rvb),.12)'}`,
            borderRadius: open && suggestions.length > 0 ? '10px 10px 0 0' : 10,
            padding: '13px 40px 13px 40px',
            fontSize: 14, color: 'var(--t1)', outline: 'none',
            fontFamily: 'inherit', transition: 'border-color .15s',
          }}
          placeholder={placeholder}
          value={query}
          onChange={handleChange}
          onKeyDown={handleKey}
          onFocus={() => { if (suggestions.length > 0) setOpen(true) }}
          autoComplete="off"
        />
      </div>

      {open && suggestions.length > 0 && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 200,
          background: 'var(--papier)', border: '1px solid rgba(var(--or-rvb),.25)',
          borderTop: 'none', borderRadius: '0 0 10px 10px',
          overflow: 'hidden', boxShadow: '0 4px 16px rgba(var(--ombre-rvb),.08)',
        }}>
          {suggestions.map((s, i) => (
            <button
              key={i}
              type="button"
              onMouseDown={() => pick(s)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                width: '100%', padding: '11px 16px',
                background: i === focused ? 'rgba(var(--or-rvb),.1)' : 'transparent',
                border: 'none', cursor: 'pointer', textAlign: 'left',
                borderBottom: i < suggestions.length - 1 ? '1px solid rgba(var(--contraste-rvb),.05)' : 'none',
                transition: 'background .1s',
              }}
              onMouseEnter={() => setFocused(i)}
              onMouseLeave={() => setFocused(-1)}
            >
              <span style={{ fontSize: 14, flexShrink: 0 }}>{getSuggestionIcon(s)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: 'var(--t1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.label}</div>
                {(s.sublabel || s.postcode) && (
                  <div style={{ fontSize: 12, color: 'var(--t2)', marginTop: 1 }}>
                    {s.sublabel ?? `${s.postcode} ${s.city}`}
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Constants ─────────────────────────────────────────────────────────────────

const VEHICULES = [
  {
    value: 'berline',
    label: 'Berline',
    places: '1–3',
    descCle: 'veh_berline_desc' as const,
    image: '/brand_assets/vehicle-berline.png',
    badge: null,
  },
  {
    value: 'berline_premium',
    label: 'Berline Premium',
    places: '1–4',
    descCle: 'veh_premium_desc' as const,
    image: '/brand_assets/vehicle-berline-premium.png',
    badgeCle: 'populaire' as const,
  },
  {
    value: 'van',
    label: 'Van 7 places',
    places: '1–7',
    descCle: 'veh_van_desc' as const,
    image: '/brand_assets/vehicle-van7.png',
    badge: null,
  },
  /* Le Grand Van 8 places, ouvert a la reservation le 2026-11-07.
   *
   * Il est le SEUL vehicule dont la carte est retenue sans etre debitee :
   * sa disponibilite depend d'un partenaire, et rien ne sait la verifier
   * automatiquement — elle depend des enchainements de la journee. Le client
   * reserve, l'exploitant valide sous 24 a 48 h, et c'est alors seulement que
   * la somme est encaissee. S'il ne peut pas assurer, il libere : le client
   * n'est jamais debite.
   *
   * `reserver/actions.ts` reconnait ce vehicule par sa cle `grand_van` et
   * cree un blocage au lieu d'un paiement. Changer cette valeur ici sans la
   * changer la-bas ferait encaisser immediatement une course que personne
   * n'a validee. */
  {
    value: 'grand_van',
    label: 'Grand Van 8 places',
    places: '8',
    descCle: 'veh_grand_van_desc' as const,
    /* `vehicle-grand-van.png` et non `-real.webp`.
       Les trois autres cartes de ce tunnel sont des illustrations 3D sur
       fond uni (bleu clair, bleu nuit, crème). `-real.webp` est une vraie
       photographie d'un van noir dans une rue : juste, mais visuellement
       étrangère aux trois autres. C'est la version illustrée qu'emploie
       déjà la vitrine pour ce même véhicule. */
    image: '/brand_assets/vehicle-grand-van.png',
    badgeCle: 'a_valider' as const,
  },
]

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 12, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 7, fontWeight: 500 }}>
      {children}
    </div>
  )
}

const baseInput: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  background: 'rgba(var(--papier-rvb),.95)',
  border: '1px solid rgba(var(--contraste-rvb),.12)',
  borderRadius: 10, padding: '13px 16px',
  fontSize: 14, color: 'var(--t1)', outline: 'none', fontFamily: 'inherit',
}

// Bornes du sélecteur de date — calculées une fois au chargement du module,
// pas à chaque rendu (Date.now() pendant le rendu est une fonction impure).
const DATE_MIN = new Date().toISOString().slice(0, 10)
const DATE_MAX = new Date(Date.now() + 730 * 86400000).toISOString().slice(0, 10)

// ── Main Component ────────────────────────────────────────────────────────────

type Profil = { prenom: string; nom: string; email: string; telephone: string }

export default function ReserverClient({ avis, zones, grille, tarifs, params, profil, langue = 'fr' }: {
  /** Note et nombre d'avis, lus en base par la page serveur — jamais écrits ici. */
  avis: { nombre: number; note: number }
  zones: Zone[]
  grille: Grille[]
  tarifs: TarifVehicule[]
  params?: ParamsCalc | null
  profil?: Profil | null
  /**
   * La langue d'affichage. `fr` par défaut : /reserver ne passe rien et se
   * comporte exactement comme avant. /en/book monte le MÊME composant avec
   * `en` — le calcul de prix, la validation et le paiement sont partagés, et
   * c'est tout l'intérêt. Voir l'en-tête de `src/lib/langue.ts`.
   */
  langue?: Langue
}) {
  /* `L.cle` est typé : une clé mal orthographiée est refusée par `tsc`, pas
     découverte par un visiteur devant un libellé vide. */
  const L = textes(langue)
  /* `FR` sert aux messages d'erreur AVANT journalisation — voir le
     commentaire de `fail`. Ce n'est pas un doublon de `L` : `L` est ce que
     le visiteur lit, `FR` est ce que le journal enregistre. */
  const FR = textes('fr')
  const searchParams = useSearchParams()
  const [step, setStep] = useState<1 | 2>(1)
  const [pending, startTransition] = useTransition()

  const [depart,    setDepart]   = useState<AdresseVal>({ label: searchParams.get('depart') || '', codePostal: '' })
  const [arrivee,   setArrivee]  = useState<AdresseVal>({ label: searchParams.get('arrivee') || '', codePostal: '' })
  // Capturé une seule fois au montage : identifiant de clic Google Ads, transmis
  // au paiement pour permettre la remontée serveur de la conversion (voir actions.ts).
  const [gclid] = useState(() => searchParams.get('gclid') || '')

  /* `resolve` vit désormais au niveau du composant, et non plus enfermée
     dans l'effet de pré-remplissage. Deux appelants en ont besoin : les
     adresses venues de l'URL (ci-dessous) et les adresses TAPÉES À LA MAIN
     (l'effet suivant). Une seule écriture de la règle de géocodage. */
  const resolve = useCallback(async (label: string, setter: (v: AdresseVal) => void) => {
      if (label.length < 3) return
      // Géocodage Google en premier, liste locale seulement en secours.
      //
      // L'ordre inverse (liste locale prioritaire) faisait réserver au mauvais
      // endroit : les mots-clés de LIEUX_CONNUS contiennent des noms de communes
      // — « beauvais » désigne l'aéroport de Beauvais-Tillé, « lyon » la gare de
      // Lyon à Paris. Une adresse pré-remplie « Beauvais » était donc résolue en
      // aéroport sans que le client l'ait choisi, et un Beauvais → Bruxelles
      // s'affichait à 355 € au lieu des 620 € de la grille.
      // Vérifié le 2026-09-19 : Google résout correctement chacun de ces lieux
      // (CDG, Gare du Nord, Gare de Lyon, Orly, Disneyland, La Défense), et rend
      // bien la ville pour « Beauvais » (60000) et « Lyon » (69002).
      try {
        const res  = await fetch(`/api/geocode?q=${encodeURIComponent(label)}`)
        const json = await res.json()
        if (json.lat && json.lng) {
          setter({ label: json.label || label, codePostal: json.codePostal ?? '', lat: json.lat, lng: json.lng })
          return
        }
      } catch {}
      // Géocodage indisponible (clé absente, quota, réseau) : la liste locale
      // reste préférable à un champ laissé sans coordonnées.
      const lower = label.toLowerCase()
      const lieu  = LIEUX_CONNUS.find(l => l.keywords.some(k => k === lower) || l.label.toLowerCase() === lower)
      if (lieu) {
        /* `lieu.codePostal`, pas une relecture de `sublabel` : celui-ci est un
           texte d'interface, et le relire à l'expression régulière faisait une
           deuxième écriture d'une donnée qui existe déjà. */
        setter({ label: lieu.label, codePostal: lieu.codePostal, lat: lieu.lat, lng: lieu.lng })
      }
  }, [])

  // Auto-résolution des adresses pré-remplies depuis l'URL
  useEffect(() => {
    const dep = searchParams.get('depart')
    const arr = searchParams.get('arrivee')
    const eta = searchParams.get('etape')
    if (dep) resolve(dep, setDepart)
    if (arr) resolve(arr, setArrivee)
    if (eta) resolve(eta, v => setEtapes([v]))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /* ── UNE ADRESSE NON RÉSOLUE EST RÉSOLUE, PAS DEVINÉE ──────────────────
     LE DÉFAUT, mesuré en production le 2026-11-15. Le visiteur choisit
     « 12 Rue de Paris, 60500 Chantilly » : code postal 60500, zone CHA,
     forfait 59 €. Il ajoute « bis ». Le code postal est remis à vide — à
     juste titre, l'adresse a changé — et `detectZone` n'a alors plus que
     le libellé à lire. Il y voit le mot « Paris », conclut Paris
     intra-muros, et le prix passe à 69 €. Le badge forfait disparaît, et
     c'est ce prix-là qui part à l'étape suivante. +17 %, en silence, au
     détriment du client.

     POURQUOI ICI ET PAS AILLEURS. Le widget de l'accueil ne connaît pas ce
     défaut, et le commentaire de l'estimation statistique plus bas dit
     pourquoi : lui RÉSOUT l'adresse (`resoudreAdresse`) avant d'appeler
     `detectZone`. Cette page-ci calculait la zone sur ce qu'elle avait en
     mémoire, résolu ou non. On applique donc la règle qui existe déjà au
     lieu d'en écrire une troisième.

     Le même effet répare aussi la saisie libre : taper une adresse sans
     la choisir dans la liste donne maintenant un vrai prix, puisque
     l'adresse finit par être géocodée.

     900 ms de calme avant d'appeler, et jamais deux fois le même libellé :
     le géocodage est payant, et une frappe ne doit pas le déclencher à
     chaque lettre. */
  const dejaResolus = useRef<Set<string>>(new Set())
  useEffect(() => {
    const aResoudre = ([
      [depart,  setDepart],
      [arrivee, setArrivee],
    ] as const).filter(([v]) =>
      v.label.trim().length >= 3 && !v.codePostal && v.lat == null
      && !dejaResolus.current.has(v.label.trim()))
    if (aResoudre.length === 0) return
    const minuteur = setTimeout(() => {
      for (const [v, set] of aResoudre) {
        dejaResolus.current.add(v.label.trim())
        resolve(v.label, set)
      }
    }, 900)
    return () => clearTimeout(minuteur)
  }, [depart.label, depart.codePostal, depart.lat, arrivee.label, arrivee.codePostal, arrivee.lat, resolve]) // eslint-disable-line react-hooks/exhaustive-deps


  // Diagnostic tunnel : arrivée sur /reserver, avec ou sans trajet pré-rempli
  // depuis le widget devis (voir funnel_events — audit 2026-09-12).
  useEffect(() => {
    logFunnel('reserver_page_view', { prefilled: Boolean(searchParams.get('depart') || searchParams.get('arrivee')) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [dateOnly, setDateOnly] = useState(() => searchParams.get('date') || '')
  const [timeOnly, setTimeOnly] = useState(() => searchParams.get('time') || '09:00')
  const date = dateOnly ? `${dateOnly}T${timeOnly}` : ''
  /* Le vehicule choisi sur l'accueil arrive par l'URL. Sans cela, un client
     qui selectionnait une Premium sur le simulateur la retrouvait en Berline
     ici, avec un prix plus bas et sans rien comprendre. */
  const [vehicule,  setVehicule] = useState(() => {
    const demande = searchParams.get('veh') || ''
    return VEHICULES.some(v => v.value === demande) ? demande : 'berline'
  })
  const [passagers, setPassagers] = useState(() => parseInt(searchParams.get('pax') || '1') || 1)

  const [nom,       setNom]       = useState(profil?.nom       ?? searchParams.get('nom')   ?? '')
  const [prenom,    setPrenom]    = useState(profil?.prenom    ?? searchParams.get('prenom') ?? '')
  const [email,     setEmail]     = useState(profil?.email     ?? searchParams.get('email')  ?? '')
  const [telephone, setTelephone] = useState(profil?.telephone ?? searchParams.get('tel')    ?? '')
  const [allerRetour,     setAllerRetour]     = useState(false)
  // Retour vers une adresse différente de celle du départ. Vide = adresses inversées.
  const [retourAutreAdresse, setRetourAutreAdresse] = useState(false)
  const [arriveeRetour, setArriveeRetour] = useState<AdresseVal>({ label: '', codePostal: '' })
  const [dateRetourOnly,  setDateRetourOnly]  = useState('')
  const [timeRetourOnly,  setTimeRetourOnly]  = useState('10:00')
  const dateRetour = dateRetourOnly ? `${dateRetourOnly}T${timeRetourOnly}` : ''
  const [numVolTrain,  setNumVolTrain]  = useState('')
  const [terminal,     setTerminal]     = useState('')
  const [heureArrivee, setHeureArrivee] = useState('')

  const [step1Error, setStep1Error] = useState<string | null>(null)
  const [step2Error, setStep2Error] = useState<string | null>(null)
  const [isInAppBrowser, setIsInAppBrowser] = useState(false)

  useEffect(() => {
    const ua = navigator.userAgent
    setIsInAppBrowser(/FBAN|FBAV|Instagram|Line\/|MicroMessenger/i.test(ua))
  }, [])

  // Code parrainage
  /* « Comment nous avez-vous connus ? » — facultatif, jamais bloquant.
   * Ajoute le 2026-10-16 : quatre reservations etrangeres en dix jours que
   * PostHog classait toutes en « direct », sans referent. Aucun outil ne sait
   * dire si un client vient d'un hotel, d'un ami ou d'un assistant ; lui, si. */
  const [origine,      setOrigine]      = useState('')
  const [codeParrain,  setCodeParrain]  = useState('')
  const [codeValide,   setCodeValide]   = useState(false)
  const [codeLoading,  setCodeLoading]  = useState(false)
  const [codeMsg,      setCodeMsg]      = useState('')
  const datePast = !!date && new Date(date) < new Date()

  // Distance OSRM (pour mode km)
  const [distanceKm,   setDistanceKm]   = useState<number | null>(null)
  const [loadingRoute, setLoadingRoute] = useState(false)

  // Arrêts en chemin — l'adresse arrive de l'estimation faite sur la page
  // d'accueil, et reste modifiable ici.
  const [etapes, setEtapes] = useState<AdresseVal[]>(() => {
    const e = searchParams.get('etape')
    return e ? [{ label: e, codePostal: '' }] : []
  })

  const activeZones = zones.filter(z => z.code !== 'HORS')
  const zoneDepart  = useMemo(() => detectZone(depart.codePostal,  activeZones, depart.label),  [depart.codePostal,  depart.label])
  const zoneArrivee = useMemo(() => detectZone(arrivee.codePostal, activeZones, arrivee.label), [arrivee.codePostal, arrivee.label])

  // Forfait uniquement si les DEUX zones sont connues et au moins une est forfait
  const mightBeForfait = useMemo(() =>
    !!(zoneDepart && zoneArrivee && (isForfaitZone(zoneDepart) || isForfaitZone(zoneArrivee))),
    [zoneDepart, zoneArrivee]
  )

  // Prix forfait — null si montant = 0 (non configuré) ou zones inconnues
  const forfaitPrix = useMemo(() => {
    if (!mightBeForfait) return null
    return calculerPrix(zoneDepart?.id ?? '', zoneArrivee?.id ?? '', vehicule, date, grille, tarifs, activeZones, params)
  }, [mightBeForfait, zoneDepart, zoneArrivee, vehicule, date, grille, tarifs, activeZones, params])

  // Forfait actif uniquement si le montant est configuré (> 0) — sinon fallback km
  const useForfait = forfaitPrix !== null

  // Charger la distance OSRM uniquement si pas de forfait disponible
  useEffect(() => {
    if (useForfait || !depart.lat || !arrivee.lat) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDistanceKm(null)
      return
    }
    setLoadingRoute(true)
    fetchDistanceKm(depart, arrivee).then(d => {
      setDistanceKm(d)
      setLoadingRoute(false)
    })
  }, [useForfait, depart.lat, depart.lng, arrivee.lat, arrivee.lng])

  const prix = useMemo(() => {
    if (useForfait) return forfaitPrix
    if (distanceKm === null) return null
    return calculerPrixKm(distanceKm, vehicule, date, tarifs, params)
  }, [useForfait, forfaitPrix, distanceKm, vehicule, date, tarifs, params])

  // Fire ViewContent la première fois qu'un prix est calculé (signal d'intention forte)
  const prixCalculéRef = useRef(false)
  useEffect(() => {
    if (prix !== null && !prixCalculéRef.current) {
      prixCalculéRef.current = true
      fbViewContent({ value: prix, currency: 'EUR', content_name: `${depart.label} → ${arrivee.label}`, content_category: 'VTC' })
      /* L'enregistrement statistique vivait ici jusqu'à l'étape 93. Il est
         descendu plus bas : il partait au PREMIER prix non nul, avant que
         le géocodage ait rendu le code postal, donc sur une zone
         provisoire. Voir « estimation statistique » après prixTotal. */
    }
    if (prix === null) prixCalculéRef.current = false
  }, [prix, depart.label, arrivee.label, vehicule])

  /**
   * Ce que coûtent les arrêts : les kilomètres que le détour ajoute vraiment,
   * plus les frais par étape. On mesure ici les distances, calcPrix.ts les
   * tarife — la même règle que sur la page d'accueil et côté admin. Un prix
   * direct de 0 fait ressortir le seul surcoût. Le serveur refait ce calcul
   * avant le paiement : l'affichage n'est jamais ce qui fait foi.
   */
  const [surcoutEtapes, setSurcoutEtapes] = useState(0)
  useEffect(() => {
    const saisies = etapes.filter(e => e.label.trim().length >= 3)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saisies.length === 0 || !depart.label.trim() || !arrivee.label.trim()) { setSurcoutEtapes(0); return }
    let vivant = true
    ;(async () => {
      const chaine = await Promise.all([depart, ...saisies, arrivee].map(resoudreAdresse))
      if (!vivant) return
      const [troncons, directe] = await Promise.all([
        Promise.all(chaine.slice(0, -1).map((p, i) => fetchDistanceKm(p, chaine[i + 1]))),
        fetchDistanceKm(chaine[0], chaine[chaine.length - 1]),
      ])
      if (!vivant) return
      const mesurees = directe !== null && troncons.every(d => d !== null)
      setSurcoutEtapes(calculerPrixEtapes(
        0,
        mesurees ? directe : 0,
        mesurees ? troncons as number[] : chaine.slice(0, -1).map(() => 0),
        vehicule, date, tarifs, params,
      ))
    })()
    return () => { vivant = false }
  }, [etapes, depart, arrivee, vehicule, date, tarifs, params])

  /* Aller-retour LE MÊME JOUR au kilomètre : le chauffeur ne rentre pas à
     vide, chaque trajet est au prix normal, sans la règle longue distance
     (calcPrix.ts, décision du 2026-11-23). Les forfaits ne sont pas concernés.
     Même règle côté serveur dans actions.ts — les deux doivent rester d'accord. */
  const prixTrajetAllerRetour = useMemo(() => {
    if (prix === null) return null
    if (useForfait || distanceKm === null || !allerRetourMemeJour(date, dateRetour)) return prix
    return calculerPrixKm(distanceKm, vehicule, date, tarifs, params, { sansRetourAVide: true }) ?? prix
  }, [prix, useForfait, distanceKm, date, dateRetour, vehicule, tarifs, params])

  // Prix total : aller × 2 si aller-retour activé, puis les arrêts une seule fois
  const prixTotal = useMemo(() => {
    if (prix === null) return null
    const base = allerRetour && prixTrajetAllerRetour !== null ? Math.round(prixTrajetAllerRetour * 2 * 100) / 100 : prix
    return Math.round((base + surcoutEtapes) * 100) / 100
  }, [prix, prixTrajetAllerRetour, allerRetour, surcoutEtapes])

  // Prix avec réduction parrainage -10%
  const prixFinal = useMemo(() => prixTotal === null ? null : codeValide ? Math.round(prixTotal * 0.9) : prixTotal, [prixTotal, codeValide])

  /* ── UNE BARRE D'ACTION SOUS LE POUCE, SUR TÉLÉPHONE ───────────────────
     Mesuré le 2026-11-15 : le bouton « Continuer » est à 1 475 px sous la
     ligne de flottaison à 390 px — 1 423 px même en arrivant avec un
     trajet pré-rempli. Le visiteur remplit, voit son prix remonter en
     tête (ça, c'est bien fait), puis doit faire défiler deux écrans pour
     trouver le bouton qui le fait avancer.

     La barre n'apparaît QUE si le vrai bouton n'est pas déjà visible :
     deux boutons identiques à l'écran seraient une hésitation de plus,
     pas un service. D'où l'observateur ci-dessous.

     Par défaut la barre est MONTRÉE (`false`), et c'est voulu : si
     l'observateur ne se déclenchait jamais — navigateur ancien, bouton
     non rendu — mieux vaut une barre en trop qu'une action introuvable.
     Un repli doit dégrader, jamais supprimer. */
  const boutonEtape1Ref = useRef<HTMLButtonElement>(null)
  const [actionDejaVisible, setActionDejaVisible] = useState(false)
  useEffect(() => {
    const cible = boutonEtape1Ref.current
    if (!cible || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      ([e]) => setActionDejaVisible(e.isIntersecting),
      /* Une marge négative en bas : le bouton ne compte comme « vu » que
         s'il est franchement dans l'écran, pas s'il affleure derrière la
         barre elle-même. */
      { rootMargin: '0px 0px -90px 0px', threshold: 0.6 },
    )
    obs.observe(cible)
    return () => obs.disconnect()
  }, [step])

  /* ── L'ERREUR S'EFFACE QUAND ON CORRIGE ────────────────────────────────
     `setStep1Error(null)` n'existait qu'à l'intérieur du clic qui réussit
     (`:673` était sa seule remise à zéro). Mesuré en production le
     2026-11-15 : après avoir corrigé, « PRIX ESTIMÉ · Chantilly → CDG ·
     59 € », « Adresse de départ requise » et « Continuer — 59 € »
     cohabitaient sur le même écran, le message 141 px au-dessus du bouton.
     Un message d'erreur qui survit à sa cause apprend au visiteur à ne
     plus lire les messages.
     Placé ici, et pas plus haut : il surveille des variables d'état qui
     sont déclarées plus bas dans le composant. */
  useEffect(() => {
    setStep1Error(null) // eslint-disable-line react-hooks/set-state-in-effect
  }, [depart.label, arrivee.label, dateOnly, timeOnly, vehicule])

  /* ── Estimation statistique ───────────────────────────────────────────
     Mesuré à l'étape 93, sur le code publié : un lien pré-rempli vers
     `/reserver?depart=12 rue de Paris, 60500 Chantilly&arrivee=CDG`
     affichait **59 €** au client et enregistrait **69 €**, avec la zone
     « Z1 » accolée à la commune « 60500 Chantilly » — deux informations qui
     se contredisent dans la même ligne.

     Pourquoi : le pré-remplissage pose d'abord `{ label, codePostal: '' }`.
     `detectZone` voit alors le mot « Paris » de « rue de Paris » et, le code
     postal étant encore vide, rend Z1 (Paris intra-muros) — le garde-fou
     `!codePostal || /^75/` de calcPrix.ts. Z1 → CDG vaut 69 €. L'ancien
     effet partait sur ce premier prix et se verrouillait. Le géocodage
     rendait ensuite « 60500 », la zone devenait CHA et le prix 59 €, mais
     l'estimation n'était jamais corrigée.

     Trois règles, reprises du widget de la page d'accueil — qui, lui, est
     correct, ce que la mesure a confirmé. Une seule écriture de la règle
     valait mieux que deux comportements divergents :

       1. On n'enregistre que si les DEUX adresses sont résolues : un code
          postal ou des coordonnées. Tant qu'il manque l'un des deux, la
          zone n'est pas fiable.
       2. On attend 1,2 s de calme. Le géocodage se termine en plusieurs
          temps ; sans cette attente, chaque étape produirait une ligne.
       3. On n'écrit pas deux fois la même chose : la clé retient les lieux
          généralisés, le véhicule et le montant. Un vrai changement de
          trajet produit une nouvelle ligne, une résolution par paliers non.

     Le montant enregistré est `prixTotal`, c'est-à-dire **le gros montant
     que le client voit**, aller-retour et étapes compris. L'ancien code
     enregistrait `prix`, le trajet simple de base : sur un aller-retour,
     la statistique valait la moitié de ce qui était affiché.

     Rien ici ne touche le calcul : ni le moteur, ni les forfaits, ni le
     prix affiché, ni le montant envoyé au paiement (`prixFinal`), ni le
     parcours de réservation. On ne change que ce qu'on écrit, et quand. */
  const derniereEstimRef = useRef<string>('')
  useEffect(() => {
    if (prixTotal === null || prixTotal <= 0) return
    const depResolu = depart.lat  != null || !!depart.codePostal
    const arrResolu = arrivee.lat != null || !!arrivee.codePostal
    if (!depResolu || !arrResolu) return

    const minuteur = setTimeout(() => {
      const lieuDep = lieuPourStatistique(depart.label,  depart.codePostal,  zoneDepart?.code)
      const lieuArr = lieuPourStatistique(arrivee.label, arrivee.codePostal, zoneArrivee?.code)
      const montant = Math.round(prixTotal)
      const cle = `${lieuDep}|${lieuArr}|${vehicule}|${montant}`
      if (cle === derniereEstimRef.current) return
      derniereEstimRef.current = cle
      /* Statistique, pas réservation : seulement la zone tarifaire reconnue
         et la commune. Les adresses complètes dont la course a réellement
         besoin partent au moment de la réservation, par un autre chemin. */
      const org = lireOrigine()
      /* Le dernier prix vu, joint au clic « Appeler » / WhatsApp s'il suit (contact-clic.ts). */
      memoriserEstimation({ depart: lieuDep, arrivee: lieuArr, vehicule, prix: montant })
      fetch('/api/estimations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adresse_depart:  lieuDep,
          adresse_arrivee: lieuArr,
          vehicule,
          prix:            montant,
          source:          'reservation',
          /* Le détail demandé par l'exploitant le 2026-11-09, dans des champs
             distincts : les deux lignes ci-dessus restent généralisées. */
          adresse_depart_saisie:  depart.label.trim(),
          adresse_arrivee_saisie: arrivee.label.trim(),
          page:         typeof window !== 'undefined' ? window.location.pathname : null,
          referent:     org.referent,
          utm_source:   org.utm_source,
          utm_campaign: org.utm_campaign,
          gclid:        org.gclid,
        }),
      }).catch(() => {})
    }, 1200)
    return () => clearTimeout(minuteur)
  }, [prixTotal, depart.label, depart.codePostal, depart.lat, arrivee.label, arrivee.codePostal, arrivee.lat, vehicule, zoneDepart, zoneArrivee])

  function handleDateChange(d: string)        { setDateOnly(d) }
  function handleTimeChange(t: string)        { setTimeOnly(t || '09:00') }
  function handleDateRetourChange(d: string)  { setDateRetourOnly(d) }
  function handleTimeRetourChange(t: string)  { setTimeRetourOnly(t || '10:00') }

  async function checkCodeParrain(code: string) {
    const c = code.toUpperCase().trim()
    if (c.length < 6) { setCodeValide(false); setCodeMsg(''); return }
    setCodeLoading(true)
    const { valid } = await validerCodeParrainage(c)
    setCodeValide(valid)
    setCodeMsg(valid ? L.code_valide : L.code_invalide)
    setCodeLoading(false)
  }

  function handleStep1() {
    /* Étape 97 : la statistique reçoit un CODE, pas le message. Les
       libellés de validation sont aujourd'hui des chaînes fixes, donc sans
       danger — mais rien n'empêcherait d'y glisser demain une valeur saisie
       par le client. Le code est un contrat ; le message reste affiché au
       visiteur, inchangé. */
    /* `fail` reçoit TOUJOURS le message français, et c'est volontaire :
       `codeErreur` reconnaît des motifs français (« adresse de départ
       requise », « trop lointaine »…). Lui donner un message anglais ne
       ferait correspondre aucune règle, et /admin/funnel compterait des
       erreurs « autre » sans savoir lesquelles. On journalise donc la
       version canonique, et on ne traduit qu'à l'affichage. */
    const fail = (msgFr: string) => {
      logFunnel('reserver_step1_error', { code: codeErreur(msgFr) })
      setStep1Error(messageDansLaLangue(msgFr, langue))
    }
    if (!depart.label.trim())  return fail(FR.err_depart_requis)
    if (!arrivee.label.trim()) return fail(FR.err_arrivee_requise)
    if (!date)                                                                     return fail(FR.err_date_requise)
    if (isNaN(new Date(date).getTime()))                                           return fail(FR.err_date_courte)
    if (new Date(date) < new Date())                                               return fail(FR.err_date_futur)
    if (new Date(date) > new Date(Date.now() + 730 * 86400000))                   return fail(FR.err_date_lointaine)
    // Accepter si le lieu est reconnu par zone (landmark) même sans code postal
    if (!depart.codePostal && !zoneDepart && !depart.lat)    return fail(FR.err_depart_liste)
    if (!arrivee.codePostal && !zoneArrivee && !arrivee.lat)  return fail(FR.err_arrivee_liste)
    if (prix === null && !loadingRoute) return fail(FR.err_prix)

    /* Le vol se verifie ICI, pas au paiement : son champ est sur cet ecran.
     * Le 2026-10-08, la regle s'exprimait a l'etape suivante et le client
     * lisait « indiquez votre numero de vol » sans aucun champ ou le saisir. */
    const trajet = verifierTrajet({
      adresse_depart: depart.label,
      adresse_arrivee: arrivee.label,
      date_prevue: date,
      type_zone_depart: zoneDepart?.type ?? null,
      num_vol_train: numVolTrain,
      heure_arrivee_vol: heureArrivee,
    })
    if (!trajet.ok) return fail(trajet.erreur)
    setStep1Error(null)
    logFunnel('reserver_step2_view', { prix: prixTotal })
    fbInitCheckout({ value: prixTotal ?? undefined, currency: 'EUR', content_category: 'VTC', num_items: 1 })
    setStep(2)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handlePayer() {
    logFunnel('reserver_payer_click', { prix: prixFinal })
    const fail = (msgFr: string) => {
      logFunnel('reserver_step2_error', { code: codeErreur(msgFr) })
      setStep2Error(messageDansLaLangue(msgFr, langue))
    }
    /* La meme verification que le serveur, pour prevenir ici plutot qu'au
     * moment de payer. Le serveur reste la vraie barriere. */
    const verdict = verifierReservation({
      nom, prenom, email, telephone,
      date_prevue: date,
      adresse_depart: depart.label,
      adresse_arrivee: arrivee.label,
      type_zone_depart: zoneDepart?.type ?? null,
      num_vol_train: numVolTrain,
      heure_arrivee_vol: heureArrivee,
    })
    if (!verdict.ok) return fail(verdict.erreur)
    if (prixFinal === null) return fail(FR.err_tarification)
    setStep2Error(null)
    fbLead({ value: prixFinal, currency: 'EUR', content_name: `${depart.label} → ${arrivee.label}`, content_category: 'VTC' })
    let adsConsent: 'accepted' | 'refused' | 'unknown' = 'unknown'
    try {
      const v = localStorage.getItem(COOKIE_KEY)
      if (v === 'accepted' || v === 'refused') adsConsent = v
    } catch {}
    startTransition(async () => {
      const result = await createReservationCheckout({
        langue,
        adresse_depart:  depart.label,
        adresse_arrivee: arrivee.label,
        date_prevue:     date,
        type_vehicule:   vehicule,
        nb_passagers:    passagers,
        prix:            Math.round(prixFinal!),
        nom, prenom, email, telephone,
        zone_depart_id:  zoneDepart?.id ?? '',
        zone_arrivee_id: zoneArrivee?.id ?? '',
        distance_km:     distanceKm ?? undefined,
        depart_lat:      depart.lat, depart_lng: depart.lng,
        arrivee_lat:     arrivee.lat, arrivee_lng: arrivee.lng,
        etapes:          etapes.map(e => e.label.trim()).filter(Boolean),
        aller_retour:    allerRetour,
        date_retour:     allerRetour ? dateRetour : '',
        adresse_arrivee_retour: allerRetour && arriveeRetour.label ? arriveeRetour.label : undefined,
        num_vol_train:   numVolTrain || undefined,
        origine:         origine || undefined,
        terminal:        terminal || undefined,
        heure_arrivee_vol: heureArrivee || undefined,
        code_parrainage: codeValide ? codeParrain.toUpperCase().trim() : undefined,
        gclid:           gclid || undefined,
        ads_consent:     adsConsent,
      })
      if (result?.error) {
        /* `result.error` peut venir de Stripe ou d'une exception réseau :
           « HTTP 402 … », « Connexion: … ». Un tel message n'est pas
           maîtrisé et peut citer une valeur soumise. On n'enregistre que la
           catégorie ; le message complet reste affiché au visiteur. */
        logFunnel('reserver_checkout_error', { code: codeErreur(result.error) })
        setStep2Error(`${L.err_paiement} : ${result.error}`)
      } else if (result?.checkoutUrl) {
        logFunnel('reserver_checkout_created', { prix: prixFinal })
        window.location.href = result.checkoutUrl
      }
    })
  }

  const fmtDateShort = (iso: string) => iso ? new Date(iso + (iso.length === 16 ? '' : 'T00:00')).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''

  const fmtDate = (iso: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
      + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  }

  const labelVehicule = VEHICULES.find(v => v.value === vehicule)?.label ?? vehicule

  // Détection aéroport / gare (zones + fallback labels)
  const reAero = /aéroport|aeroport|cdg|orly|roissy|beauvais|le bourget/i
  const reGare = /\bgare\b/i
  const isAeroDepart  = zoneDepart?.type  === 'aeroport' || reAero.test(depart.label)
  const isAeroArrivee = zoneArrivee?.type === 'aeroport' || reAero.test(arrivee.label)
  const isGareDepart  = zoneDepart?.type  === 'gare'     || reGare.test(depart.label)
  const isGareArrivee = zoneArrivee?.type === 'gare'     || reGare.test(arrivee.label)
  const showVolInfo   = isAeroDepart || isAeroArrivee || isGareDepart || isGareArrivee
  const isAero        = isAeroDepart || isAeroArrivee

  // Badge de tarification
  const pricingBadge = useForfait
    ? { label: L.forfait_zone, color: 'var(--blue)' }
    : { label: L.tarif_au_km, color: 'var(--gold)' }

  return (
    <div style={{ minHeight: '100vh', fontFamily: 'var(--font-dm-sans), DM Sans, sans-serif', color: 'var(--t1)' }}>
      <style>{`
        .res-input { background: var(--papier) !important; border: 1px solid rgba(var(--contraste-rvb),.14) !important; color: var(--t1) !important; }
        .res-input:focus { border-color: rgba(var(--or-rvb),.6) !important; background: var(--papier) !important; outline: none !important; box-shadow: 0 0 0 3px rgba(var(--or-rvb),.1) !important; }
        .res-input::placeholder { color: rgba(var(--sur-fonce-rvb),.42) !important; }
        /* Sous 360 px, la date et l'heure ne tiennent plus côte à côte sans
           que l'un des deux devienne illisible : mesuré, il leur faudrait
           260 px à elles deux quand la carte n'en offre que 228. On les
           empile. Au-delà de 360 px, la ligne reste telle qu'elle est
           aujourd'hui — rendu identique au pixel à 360, 390, 430, 1024,
           1280 et 1440 px. */
        @media (max-width: 359px) { .res-dt { grid-template-columns: 1fr !important; } }
        .veh-card { cursor: pointer; transition: border-color .15s, background .15s; }
        .veh-card:hover { background: rgba(var(--or-rvb),.05) !important; border-color: rgba(var(--or-rvb),.4) !important; }
        .veh-card.active { border-color: var(--gold) !important; background: rgba(var(--or-rvb),.08) !important; }
        .pas-btn:hover { background: rgba(var(--contraste-rvb),.06) !important; }
        .pay-btn:hover:not(:disabled) { background: var(--encre-douce) !important; transform: translateY(-1px); box-shadow: 0 6px 24px rgba(var(--ombre-rvb),.15) !important; }
        .confirm-seal { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 18px; background: var(--nuit); opacity: 0; animation: seal-in .5s ease forwards; }
        .confirm-seal-ring { width: 64px; height: 64px; border-radius: 50%; border: 1.5px solid rgba(var(--or-rvb),.25); position: relative; display: flex; align-items: center; justify-content: center; }
        .confirm-seal-ring::before { content: ''; position: absolute; inset: -1.5px; border-radius: 50%; border: 1.5px solid transparent; border-top-color: var(--gold); animation: seal-spin 1.1s linear infinite; }
        .confirm-seal-label { font-family: var(--font-cormorant, Georgia), serif; font-style: italic; font-size: 15px; color: rgba(var(--sur-fonce-rvb),.75); letter-spacing: .02em; }
        @keyframes seal-in { to { opacity: 1; } }
        @keyframes seal-spin { to { transform: rotate(360deg); } }
        .back-btn:hover { color: var(--t1) !important; }
        .res-time { color: var(--gold) !important; }
        .res-time::-webkit-datetime-edit { color: var(--gold) !important; }
        .res-time::-webkit-datetime-edit-hour-field,
        .res-time::-webkit-datetime-edit-minute-field { color: var(--gold) !important; background: transparent; }
        .res-time:focus { border-color: rgba(var(--or-rvb),.6) !important; box-shadow: 0 0 0 3px rgba(var(--or-rvb),.12) !important; }
        @keyframes spin { from{transform:rotate(0deg)}to{transform:rotate(360deg)} }
        @media (max-width: 1024px) {
          /* Tant qu'aucun prix n'est calculé, le récapitulatif reste après le
             formulaire (rien d'utile à montrer en premier sur mobile) — il
             ne remonte en tête de page qu'une fois un prix disponible. */
          .reservation-summary-col.has-prix { order: -1; }
          .reservation-summary-col { width: 100%; max-width: none !important; }
          .reservation-summary-panel { position: static !important; margin-bottom: 24px; }
          .reservation-summary-detail { display: none !important; }
        }
      `}</style>

      {pending && (
        <div className="confirm-seal" role="status" aria-live="polite">
          <div className="confirm-seal-ring">
            <img src="/brand_assets/icon.svg" alt="" style={{ height: 26 }} />
          </div>
          <div className="confirm-seal-label">{L.sceau}</div>
        </div>
      )}

      {/* Header */}
      <div className="rv-entete" style={{
        borderBottom: '1px solid rgba(var(--contraste-rvb),.08)',
        padding: '16px 28px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: 'var(--papier)',
        boxShadow: '0 1px 8px rgba(var(--ombre-rvb),.04)',
      }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none', flexShrink: 0 }}>
          <img src="/brand_assets/icon.svg" alt="Owise" style={{ height: 28 }} onError={e => { (e.target as HTMLImageElement).style.display='none' }} />
          <div>
            <div style={{ fontFamily: 'var(--font-cormorant, Georgia), serif', fontSize: 20, fontWeight: 600, letterSpacing: '.12em', color: 'var(--t1)', lineHeight: 1 }}>OWISE</div>
            <div className="rv-sous-titre" style={{ fontSize: 12, letterSpacing: '.22em', textTransform: 'uppercase', color: 'var(--t2)', fontWeight: 400 }}>{L.marque_sous_titre}</div>
          </div>
        </Link>
        {/* Étapes */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Le passage à l'autre langue. Sans ce lien, un anglophone qui
              atterrit sur /reserver n'a aucun moyen de savoir que /en/book
              existe — et c'est précisément le visiteur que la page anglaise
              existe pour retenir. `prefetch={false}` : la page est en
              `force-dynamic`, la précharger coûterait une requête de base
              de données à chaque affichage pour un lien rarement cliqué. */}
          <Link
            href={JUMEAU_RESERVATION[langue === 'fr' ? 'en' : 'fr']}
            prefetch={false}
            hrefLang={langue === 'fr' ? 'en' : 'fr'}
            style={{
              fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase',
              color: 'var(--t2)', textDecoration: 'none', fontWeight: 500,
              border: '1px solid rgba(var(--contraste-rvb),.14)',
              borderRadius: 20, padding: '4px 10px', marginRight: 6,
              whiteSpace: 'nowrap',
            }}
          >
            {L.autre_langue}
          </Link>
          {[1, 2].map(s => (
            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{
                width: 22, height: 22, borderRadius: '50%',
                background: s <= step ? 'var(--encre)' : 'rgba(var(--contraste-rvb),.08)',
                border: `1px solid ${s <= step ? 'var(--t1)' : 'rgba(var(--contraste-rvb),.12)'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 700,
                /* L'ÉTAPE PAS ENCORE ATTEINTE SE LIT AUSSI.
                   Mesuré en production le 2026-11-14 : le « 2 » en `--t2`
                   (#AFA496) sur sa pastille — un voile clair à 8 % qui la
                   remonte à #493F37 — donnait 4,18 pour 4,5 exigés. Le
                   chiffre fait 9 px en gras : c'est du texte normal au
                   sens de la règle, pas du grand texte.
                   `--sur-fonce` à 72 % le porte à 6,3 sans éclaircir la
                   pastille, donc sans effacer la différence entre une
                   étape franchie et une étape à venir — c'est le FOND qui
                   porte cette distinction, pas la pâleur du chiffre. */
                color: s <= step ? 'var(--sur-encre)' : 'rgba(var(--sur-fonce-rvb),.72)',
                transition: 'background-color.3s, border-color.3s, color.3s',
              }}>
                {s < step ? '✓' : s}
              </div>
              <span style={{ fontSize: 12, color: s <= step ? 'var(--t1)' : 'var(--t2)', display: s === 2 ? 'none' : undefined }}>
                {s === 1 ? L.etape_trajet : ''}
              </span>
              {s === 1 && <div style={{ width: 20, height: 1, background: 'rgba(var(--contraste-rvb),.1)' }} />}
            </div>
          ))}
          <div style={{ fontSize: 12, color: step === 2 ? 'var(--t1)' : 'var(--t2)', marginLeft: 2 }}>{L.etape_paiement}</div>
        </div>
      </div>

      {isInAppBrowser && (
        <div style={{ background: 'rgba(var(--ambre-vif-rvb),.12)', borderBottom: '1px solid var(--amber)', padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--t2)' }}>
          <span style={{ fontSize: 18 }}>⚠️</span>
          <span>
            <strong>{L.navigateur_titre}</strong> {L.navigateur_texte}{' '}
            <a href={typeof window !== 'undefined' ? window.location.href : ''} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold)', fontWeight: 600, textDecoration: 'underline' }}>
              {L.navigateur_lien}
            </a>
          </span>
        </div>
      )}

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '40px 20px 100px', display: 'flex', gap: 32, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 480px', minWidth: 0 }}>

        {/* ── STEP 1 ── */}
        {step === 1 && (
          <div>
            {/* Titre */}
            <div style={{ marginBottom: 32, textAlign: 'center' }}>
              <div style={{ fontSize: 12, letterSpacing: '.22em', textTransform: 'uppercase', color: 'var(--gold)', fontWeight: 500, marginBottom: 10 }}>
                {L.surtitre}
              </div>
              <h1 style={{ fontFamily: 'var(--font-cormorant, Georgia), serif', fontSize: 38, fontWeight: 500, color: 'var(--t1)', margin: '0 0 8px', lineHeight: 1.15 }}>
                {L.titre}
              </h1>
              <p style={{ fontSize: 13, color: 'var(--t2)', margin: 0 }}>{L.sous_titre}</p>
              <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <span style={{ fontSize: 13, color: 'var(--gold)', letterSpacing: 1 }}>★★★★★</span>
                <span style={{ fontSize: 12, color: 'var(--t2)' }}>
                  <span style={{ color: 'var(--t1)', fontWeight: 600 }}>{avis.note} / 5</span>
                  {` · ${avis.nombre} ${L.avis_suffixe}`}
                </span>
              </div>
            </div>

            {/* ── Carte Trajet ── */}
            <div style={{
              background: 'var(--papier)', borderRadius: 14,
              border: '1px solid rgba(var(--contraste-rvb),.08)',
              boxShadow: '0 2px 16px rgba(var(--ombre-rvb),.06)',
              padding: '20px', marginBottom: 16,
            }}>
              <div style={{ fontSize: 12, letterSpacing: '.18em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 16, fontWeight: 500 }}>
                {L.itineraire}
              </div>
              {/* Adresses */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 16 }}>
              {/* Départ */}
              <div>
                <FieldLabel>{L.adresse_depart}</FieldLabel>
                <AddressInput value={depart} placeholder={L.adresse_depart_exemple} icon={
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <circle cx="8" cy="8" r="7" stroke="var(--green)" strokeWidth="1.5" fill="rgba(var(--vert-rvb),.12)"/>
                    <circle cx="8" cy="8" r="3.5" fill="var(--green)"/>
                  </svg>
                } onSelect={setDepart} />
                {depart.label && (
                  <div style={{ marginTop: 6, fontSize: 12 }}>
                    {zoneDepart
                      ? <span style={{ color: 'var(--green)' }}>✓ Zone : {zoneDepart.nom}</span>
                      : (depart.codePostal || depart.lat)
                        ? <span style={{ color: 'var(--t2)' }}>{L.tarif_calcule_km}</span>
                        : <span style={{ color: 'var(--t2)' }}>{L.selectionnez_liste}</span>
                    }
                  </div>
                )}
              </div>

              {/* Étapes en chemin — reprises de l'estimation faite sur l'accueil */}
              {etapes.map((etape, i) => (
                <div key={i}>
                  <FieldLabel>Étape {etapes.length > 1 ? i + 1 : ''} — arrêt en chemin</FieldLabel>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <AddressInput value={etape} placeholder={L.adresse_arret_exemple} icon={
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                          <circle cx="8" cy="8" r="7" stroke="var(--amber)" strokeWidth="1.5" fill="rgba(var(--ambre-vif-rvb),.12)"/>
                          <circle cx="8" cy="8" r="3" fill="var(--amber)"/>
                        </svg>
                      } onSelect={v => setEtapes(prev => prev.map((old, j) => j === i ? v : old))} />
                    </div>
                    <button type="button" aria-label={L.retirer_arret}
                      onClick={() => setEtapes(prev => prev.filter((_, j) => j !== i))}
                      style={{
                        width: 38, height: 38, flexShrink: 0, borderRadius: 8, cursor: 'pointer',
                        background: 'rgba(var(--rouge-rvb),.08)', border: '1px solid rgba(var(--rouge-rvb),.2)',
                        color: 'var(--red)', fontSize: 17, lineHeight: 1,
                      }}>×</button>
                  </div>
                </div>
              ))}

              {etapes.length < 2 && (
                <button type="button" onClick={() => setEtapes(prev => [...prev, { label: '', codePostal: '' }])}
                  style={{
                    alignSelf: 'flex-start', padding: '6px 13px', borderRadius: 8, cursor: 'pointer',
                    background: 'transparent', border: '1px dashed rgba(var(--or-rvb),.35)',
                    color: 'var(--gold)', fontSize: 12, fontWeight: 500, fontFamily: 'inherit',
                  }}>
                  {L.ajouter_arret}
                </button>
              )}

              {/* Arrivée */}
              <div>
                <FieldLabel>{L.adresse_arrivee}</FieldLabel>
                <AddressInput value={arrivee} placeholder={L.adresse_arrivee_exemple} icon={
                  <svg width="16" height="18" viewBox="0 0 16 18" fill="none">
                    <path d="M8 0C4.686 0 2 2.686 2 6c0 4.418 6 12 6 12s6-7.582 6-12c0-3.314-2.686-6-6-6z" fill="var(--gold)"/>
                    <circle cx="8" cy="6" r="2.2" fill="var(--papier)"/>
                  </svg>
                } onSelect={setArrivee} />
                {arrivee.label && (
                  <div style={{ marginTop: 6, fontSize: 12 }}>
                    {zoneArrivee
                      ? <span style={{ color: 'var(--green)' }}>✓ Zone : {zoneArrivee.nom}</span>
                      : (arrivee.codePostal || arrivee.lat)
                        ? <span style={{ color: 'var(--t2)' }}>{L.tarif_calcule_km}</span>
                        : <span style={{ color: 'var(--t2)' }}>{L.selectionnez_liste}</span>
                    }
                  </div>
                )}
              </div>

              {/* Badge mode de tarification */}
              {depart.codePostal && arrivee.codePostal && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4 }}>
                  <span style={{
                    fontSize: 12, padding: '3px 10px', borderRadius: 10, fontWeight: 500,
                    color: pricingBadge.color,
                    background: `${pricingBadge.color}14`,
                    border: `1px solid ${pricingBadge.color}28`,
                    letterSpacing: '.08em', textTransform: 'uppercase',
                  }}>
                    {pricingBadge.label}
                  </span>
                  {!useForfait && distanceKm !== null && (
                    <span style={{ fontSize: 12, color: 'var(--t2)' }}>{distanceKm} km</span>
                  )}
                  {!useForfait && loadingRoute && (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--t2)" strokeWidth={2} style={{ animation: 'spin 1s linear infinite' }}>
                      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                    </svg>
                  )}
                </div>
              )}
              </div>{/* fin .gap-14 adresses */}

              {/* Date + Heure */}
              <div style={{ borderTop: '1px solid rgba(var(--or-rvb),.08)', paddingTop: 16, marginTop: 4 }}>
                {/* `res-dt` : la ligne passe sur une seule colonne sous
                    360 px (règle plus bas dans la feuille de ce composant).
                    Une piste `fr` vaut `minmax(auto, 3fr)` et ne descend
                    jamais sous le contenu minimum de sa colonne : à 320 px la
                    ligne refusait de rétrécir, sortait de la carte, et la page
                    défilait réellement de 28 px — ni `html` ni `body` ne
                    portent `overflow-x: hidden` ici, contrairement à la
                    vitrine. 28 px du champ Heure étaient hors de l'écran.
                    `minmax(0, …)` a d'abord été essayé : il supprime bien le
                    débordement, mais rétrécit la colonne à 91 px et Chrome
                    cesse alors d'afficher les chiffres du champ `type="time"`
                    — « 09:00 » disparaissait à 320 px, et devenait « 09:1 » à
                    390 px. Le navigateur ne signale aucun débordement dans ce
                    cas : seule la capture d'écran le montre. Empiler rend les
                    deux champs pleine largeur et parfaitement lisibles. */}
                <div className="res-dt" style={{ display: 'grid', gridTemplateColumns: '3fr 2fr', gap: 10 }}>
                  {/* Date */}
                  <div>
                    <FieldLabel>{L.date_prise_en_charge}</FieldLabel>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--t2)' }}>
                        <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                          <rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                        </svg>
                      </span>
                      <input className="res-input" type="date"
                        style={{ ...baseInput, paddingLeft: 34,
                          border: `1px solid ${datePast ? 'var(--red)' : 'rgba(var(--contraste-rvb),.12)'}`,
                          boxShadow: datePast ? '0 0 0 3px rgba(var(--rouge-rvb),.1)' : 'none',
                        }}
                        value={dateOnly}
                        min={DATE_MIN}
                        max={DATE_MAX}
                        onChange={e => handleDateChange(e.target.value)} />
                    </div>
                  </div>
                  {/* Heure */}
                  <div>
                    <FieldLabel>{L.heure}</FieldLabel>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
                        <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="var(--gold)" strokeWidth={2}>
                          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                        </svg>
                      </span>
                      <input className="res-input res-time" type="time"
                        style={{ ...baseInput, paddingLeft: 32,
                          fontFamily: 'var(--font-jetbrains, monospace)',
                          fontSize: 17, fontWeight: 700, textAlign: 'center',
                          border: `1px solid ${datePast ? 'var(--red)' : 'rgba(var(--or-rvb),.35)'}`,
                        }}
                        value={timeOnly}
                        onChange={e => handleTimeChange(e.target.value)} />
                    </div>
                  </div>
                </div>
                {datePast && (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                    </svg>
                    Cette date est déjà passée — choisissez une date future.
                  </div>
                )}
              </div>

              {/* Aller-Retour */}
              <div style={{ marginTop: 16 }}>
                <button type="button"
                  onClick={() => { setAllerRetour(a => !a); if (allerRetour) { setDateRetourOnly(''); setTimeRetourOnly('10:00') } }}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    width: '100%', padding: '14px 16px', borderRadius: 12, cursor: 'pointer',
                    fontFamily: 'inherit',
                    border: `1.5px solid ${allerRetour ? 'var(--gold)' : 'rgba(var(--or-rvb),.25)'}`,
                    background: allerRetour ? 'rgba(var(--or-rvb),.08)' : 'rgba(var(--or-rvb),.03)',
                    transition: 'background-color.15s, border-color.15s, box-shadow.15s, transform.15s',
                    boxShadow: allerRetour ? '0 0 0 3px rgba(var(--or-rvb),.1)' : 'none',
                  }}>
                  {/* Gauche */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                      width: 34, height: 34, borderRadius: 8, flexShrink: 0,
                      background: allerRetour ? 'rgba(var(--or-rvb),.15)' : 'rgba(var(--contraste-rvb),.05)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      transition: 'background .15s',
                    }}>
                      <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke={allerRetour ? 'var(--gold)' : 'var(--t2)'} strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/>
                      </svg>
                    </div>
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: allerRetour ? 'var(--gold)' : 'var(--t1)' }}>
                        {L.ajouter_retour}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--t2)', marginTop: 1 }}>
                        {allerRetour ? L.aller_retour_detail : L.aller_retour_titre}
                      </div>
                    </div>
                  </div>
                  {/* Toggle switch */}
                  <div style={{
                    width: 44, height: 24, borderRadius: 12, flexShrink: 0,
                    background: allerRetour ? 'var(--gold)' : 'rgba(var(--contraste-rvb),.12)',
                    position: 'relative', transition: 'background .2s',
                  }}>
                    <div style={{
                      position: 'absolute', top: 3, borderRadius: '50%',
                      width: 18, height: 18, background: 'var(--encre)',
                      left: allerRetour ? 23 : 3,
                      transition: 'left .2s',
                      boxShadow: '0 1px 4px rgba(var(--ombre-rvb),.2)',
                    }}/>
                  </div>
                </button>

                {allerRetour && (
                  <div style={{ marginTop: 10, padding: '12px 14px', borderRadius: 10, background: 'rgba(var(--or-rvb),.06)', border: '1px solid rgba(var(--or-rvb),.2)' }}>
                    {/* Même ligne, même règle : le bloc du retour vit dans un
                        conteneur encore plus étroit (14 px de remplissage de
                        chaque côté), il déborderait donc avant la ligne
                        principale. */}
                    <div className="res-dt" style={{ display: 'grid', gridTemplateColumns: '3fr 2fr', gap: 10, marginBottom: 10 }}>
                      <div>
                        <FieldLabel>{L.date_retour}</FieldLabel>
                        <input className="res-input" type="date"
                          style={{ ...baseInput, background: 'var(--papier)', border: '1px solid rgba(var(--contraste-rvb),.12)', color: 'var(--t1)' }}
                          value={dateRetourOnly}
                          min={dateOnly || new Date().toISOString().slice(0, 10)}
                          onChange={e => handleDateRetourChange(e.target.value)} />
                      </div>
                      <div>
                        <FieldLabel>{L.heure}</FieldLabel>
                        <input className="res-input res-time" type="time"
                          style={{ ...baseInput, background: 'var(--papier)', fontFamily: 'var(--font-jetbrains, monospace)', fontSize: 17, fontWeight: 700, border: '1px solid rgba(var(--or-rvb),.35)' }}
                          value={timeRetourOnly}
                          onChange={e => handleTimeRetourChange(e.target.value)} />
                      </div>
                    </div>
                    {/* On ne rentre pas toujours là d'où on est parti : hôtel,
                        famille, autre ville. Masqué par défaut pour ne pas
                        alourdir le cas courant. */}
                    <div style={{ marginBottom: 10 }}>
                      {!retourAutreAdresse ? (
                        <button type="button" onClick={() => setRetourAutreAdresse(true)}
                          style={{
                            background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                            fontSize: 12, color: 'var(--gold)', fontWeight: 500, textDecoration: 'underline',
                            fontFamily: 'inherit',
                          }}>
                          Le retour se fait à une autre adresse
                        </button>
                      ) : (
                        <div>
                          <FieldLabel>{L.adresse_retour}</FieldLabel>
                          <AddressInput value={arriveeRetour} placeholder={depart.label || L.adresse_retour_exemple} icon={
                            <svg width="16" height="18" viewBox="0 0 16 18" fill="none">
                              <path d="M8 0C4.686 0 2 2.686 2 6c0 4.418 6 12 6 12s6-7.582 6-12c0-3.314-2.686-6-6-6z" fill="var(--green)"/>
                              <circle cx="8" cy="6" r="2.2" fill="var(--papier)"/>
                            </svg>
                          } onSelect={setArriveeRetour} />
                          <button type="button"
                            onClick={() => { setRetourAutreAdresse(false); setArriveeRetour({ label: '', codePostal: '' }) }}
                            style={{
                              marginTop: 6, background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                              fontSize: 12, color: 'var(--t2)', textDecoration: 'underline', fontFamily: 'inherit',
                            }}>
                            Revenir à l&apos;adresse de départ
                          </button>
                        </div>
                      )}
                    </div>
                    {(depart.label || arrivee.label) && (
                      <div style={{ fontSize: 12, color: 'var(--t2)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ color: 'var(--red)', fontSize: 12 }}>●</span>
                        <span>{arrivee.label || '…'}</span>
                        <span>→</span>
                        <span style={{ color: 'var(--green)', fontSize: 12 }}>●</span>
                        <span style={{ color: arriveeRetour.label ? 'var(--gold)' : undefined, fontWeight: arriveeRetour.label ? 600 : 400 }}>
                          {arriveeRetour.label || depart.label || '…'}
                        </span>
                        <span style={{ fontSize: 12, opacity: .6 }}>
                          {arriveeRetour.label ? L.adresse_retour_autre : L.adresses_inversees}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>{/* fin aller-retour wrapper */}
            </div>{/* fin carte trajet */}

            {/* ── Carte Vol / Train — apparaît si aéroport ou gare détecté ── */}
            {showVolInfo && (
              <div style={{
                background: 'var(--papier)', borderRadius: 14,
                border: `1px solid ${isAero ? 'rgba(var(--bleu-info-rvb),.25)' : 'rgba(var(--vert-rvb),.25)'}`,
                boxShadow: `0 2px 12px rgba(var(--ombre-rvb),.06)`,
                padding: '20px', marginBottom: 16,
              }}>
                <div style={{ fontSize: 12, letterSpacing: '.18em', textTransform: 'uppercase', fontWeight: 600, marginBottom: 16, color: isAero ? 'var(--blue)' : 'var(--green)' }}>
                  {isAero ? L.infos_vol : L.infos_train}
                  {(isAeroDepart || isGareDepart) && <span style={{ color: 'var(--red)', marginLeft: 6 }}>— requis</span>}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div>
                    <FieldLabel>{isAero ? L.numero_vol : L.numero_train}{(isAeroDepart || isGareDepart) ? ` ${L.ou_provenance}` : ''}</FieldLabel>
                    <input className="res-input" value={numVolTrain}
                      placeholder={isAero ? L.vol_exemple : L.train_exemple}
                      onChange={e => setNumVolTrain(e.target.value)}
                      style={{ ...baseInput, background: 'var(--papier)', border: `1px solid ${isAero ? 'rgba(var(--bleu-info-rvb),.3)' : 'rgba(var(--vert-rvb),.3)'}`, color: 'var(--t1)', fontFamily: 'var(--font-jetbrains, monospace)', letterSpacing: '.08em' }} />
                  </div>
                  <div>
                    <FieldLabel>{isAero ? L.terminal : L.voie_quai}</FieldLabel>
                    <input className="res-input" value={terminal}
                      placeholder={isAero ? L.terminal_exemple : L.voie_exemple}
                      onChange={e => setTerminal(e.target.value)}
                      style={{ ...baseInput, background: 'var(--papier)', border: `1px solid ${isAero ? 'rgba(var(--bleu-info-rvb),.3)' : 'rgba(var(--vert-rvb),.3)'}`, color: 'var(--t1)' }} />
                  </div>
                </div>
                <div>
                  <FieldLabel>{(isAeroDepart || isGareDepart)
                    ? (isAero ? L.heure_arrivee_vol : L.heure_arrivee_train)
                    : (isAero ? L.heure_depart_vol : L.heure_depart_train)}</FieldLabel>
                  <input className="res-input" type="time" value={heureArrivee}
                    onChange={e => setHeureArrivee(e.target.value)}
                    style={{ ...baseInput, background: 'var(--papier)', border: `1px solid ${isAero ? 'rgba(var(--bleu-info-rvb),.3)' : 'rgba(var(--vert-rvb),.3)'}`, color: 'var(--t1)', width: '50%' }} />
                </div>
              </div>
            )}

            {/* ── Carte Véhicule + Passagers ── */}
            <div style={{
              background: 'var(--papier)', borderRadius: 14,
              border: '1px solid rgba(var(--contraste-rvb),.08)',
              boxShadow: '0 2px 12px rgba(var(--ombre-rvb),.06)',
              padding: '20px', marginBottom: 16,
            }}>
              <div style={{ fontSize: 12, letterSpacing: '.18em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 16, fontWeight: 500 }}>{L.vehicule_passagers}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
                {VEHICULES.map(v => {
                  const active = vehicule === v.value
                  return (
                    <div key={v.value} className={`veh-card${active ? ' active' : ''}`}
                      onClick={() => setVehicule(v.value)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 0,
                        borderRadius: 12,
                        border: `1.5px solid ${active ? 'var(--gold)' : 'rgba(var(--contraste-rvb),.09)'}`,
                        background: active ? 'rgba(var(--or-rvb),.06)' : 'var(--surface)',
                        cursor: 'pointer', overflow: 'hidden',
                        boxShadow: active ? '0 0 0 3px rgba(var(--or-rvb),.12)' : 'none',
                        transition: 'border-color .15s, box-shadow .15s, background .15s',
                      }}>
                      {/* Image véhicule */}
                      <div style={{
                        width: 150, minWidth: 150, height: 96,
                        background: 'linear-gradient(135deg, var(--elevated) 0%, var(--encre-sourde) 100%)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        overflow: 'hidden', flexShrink: 0,
                      }}>
                        {/* Ces vignettes s'affichent en 150×96 px, mais les
                            fichiers source pèsent 1,2 à 1,4 Mo chacun : la page
                            téléchargeait 4 Mo d'images pour trois miniatures.
                            next/image les redimensionne et les convertit en
                            WebP à la volée — mêmes visuels, poids divisé. */}
                        <Image
                          src={v.image} alt={v.label}
                          width={300} height={192}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
                        />
                      </div>
                      {/* Infos */}
                      {/* `minWidth: 0` : un élément flex a `min-width: auto`
                          par défaut et ne descend pas sous son contenu. Avec
                          une image voisine figée à 150 px, ce bloc réclamait
                          plus de place qu'il n'en restait à 320 px et sortait
                          de la carte, que `overflow: hidden` rogne net.
                          Mesuré sur la carte « Berline Premium » : trois
                          textes tranchés à 56 px, dont « Berline haut de
                          gamme, finitions cuir » (libellé de l'époque,
                          le cuir n'étant confirmé par aucune source)
                          coupé en plein milieu.
                          Avec `minWidth: 0`, le texte passe à la ligne au
                          lieu d'être coupé ; la carte gagne en hauteur sur
                          téléphone et ne bouge pas sur ordinateur. */}
                      <div style={{ flex: 1, minWidth: 0, padding: '10px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 2 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--t1)' }}>{v.label}</div>
                          {'badgeCle' in v && v.badgeCle && (
                            <span style={{
                              fontSize: 12, fontWeight: 600, letterSpacing: '.08em',
                              textTransform: 'uppercase', padding: '2px 7px', borderRadius: 20,
                              background: 'var(--gold)', color: 'var(--sur-or)',
                            }}>{L[v.badgeCle]}</span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--t2)', marginBottom: 2 }}>{L[v.descCle]}</div>
                        {/* « 1–3 » vient de la liste, « passagers » du dictionnaire : le
                            nombre de places est une donnée, pas une traduction. */}
                        <div style={{ fontSize: 12, color: 'var(--sur-voile-or)', fontWeight: 500 }}>{v.places} {L.passagers_suffixe}</div>
                      </div>
                      {/* Check */}
                      <div style={{ paddingRight: 14 }}>
                        <div style={{
                          width: 22, height: 22, borderRadius: '50%',
                          background: active ? 'var(--gold)' : 'rgba(var(--contraste-rvb),.08)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, color: active ? 'var(--sur-or)' : 'transparent',
                          fontWeight: 700, transition: 'background .15s',
                        }}>✓</div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* L'avertissement du Grand Van, AVANT la carte bancaire.
                  Le client doit savoir qu'il ne paie pas tout de suite et
                  qu'une disponibilite reste a confirmer. Le lui apprendre
                  apres le paiement serait un marche de dupes : il croirait
                  sa course reservee et cesserait de chercher ailleurs. */}
              {vehicule === 'grand_van' && (
                <div style={{
                  marginTop: 10, padding: '12px 14px', borderRadius: 10,
                  background: 'rgba(232,160,48,.09)',
                  border: '1px solid rgba(232,160,48,.4)',
                  fontSize: 12, lineHeight: 1.65, color: 'var(--t1)',
                }}>
                  {L.veh_grand_van_note}
                </div>
              )}

              {/* Au-dela de 7 passagers, cette page n'offrait RIEN : les trois
                  cartes s'arretent au van, et le client repartait sans rien
                  demander. Ce lien ne promet aucun vehicule — il mene a la
                  demande de devis de la vitrine, le canal que l'equipe
                  surveille deja (vitrine/actions.ts -> envoyerNouveauDevis). */}
              <Link
                href="/#devis"
                style={{
                  display: 'block', marginTop: 10, padding: '11px 14px',
                  border: '1px dashed rgba(var(--contraste-rvb),.18)', borderRadius: 10,
                  fontSize: 12, color: 'var(--t2)', textAlign: 'center',
                  textDecoration: 'none', background: 'rgba(var(--contraste-rvb),.015)',
                }}
              >
                {L.plus_de_7_avant}{' '}
                {/* `--gold-bright` et non `--gold`. Mesuré en production le
                    2026-11-14 : le terracotta #E8713C sur cette carte
                    (#352C24 une fois le grain composé) donne 4,46 pour 4,5
                    exigés — un texte de 12 px en gras, donc jugé comme du
                    texte normal. La variante claire #F08A5C monte à 5,53.
                    Rien n'est perdu au survol : ce lien n'en changeait pas
                    de couleur. On ne touche PAS `--gold` lui-même, qui est
                    la couleur de la marque sur tout le site. */}
                <strong style={{ color: 'var(--gold-bright)' }}>{L.demandez_devis}</strong>
                {' '}{L.plus_de_7_apres}
              </Link>

              <div style={{ borderTop: '1px solid rgba(var(--or-rvb),.08)', paddingTop: 16 }}>
                <FieldLabel>{L.nombre_passagers}</FieldLabel>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <button className="pas-btn" type="button" onClick={() => setPassagers(p => Math.max(1, p - 1))}
                    style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(var(--or-rvb),.1)', border: '1px solid rgba(var(--or-rvb),.25)', color: 'var(--sur-voile-or)', fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>−</button>
                  <span style={{ fontFamily: 'var(--font-jetbrains, monospace)', fontSize: 22, fontWeight: 700, color: 'var(--t1)', minWidth: 24, textAlign: 'center' }}>{passagers}</span>
                  <button className="pas-btn" type="button" onClick={() => setPassagers(p => Math.min(vehicule === 'grand_van' ? 8 : vehicule === 'van' ? 7 : 4, p + 1))}
                    style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(var(--or-rvb),.1)', border: '1px solid rgba(var(--or-rvb),.25)', color: 'var(--sur-voile-or)', fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>+</button>
                </div>
              </div>
            </div>

            {/* Prix estimé */}
            {(prix !== null || loadingRoute) && (depart.codePostal || zoneDepart || depart.lat) && (arrivee.codePostal || zoneArrivee || arrivee.lat) && (
              <div style={{
                background: 'linear-gradient(135deg,rgba(var(--or-rvb),.1),rgba(var(--or-rvb),.05))',
                border: '1px solid rgba(var(--or-rvb),.25)',
                borderRadius: 12, padding: '16px 20px',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                marginBottom: 20,
              }}>
                <div>
                  <div style={{ fontSize: 12, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t2)' }}>
                    {allerRetour ? L.prix_aller_retour : L.prix_estime}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--t2)', marginTop: 3 }}>
                    {useForfait && zoneDepart && zoneArrivee
                      ? `${zoneDepart.nom} → ${zoneArrivee.nom} · ${labelVehicule}${allerRetour ? ' · ×2' : ''}`
                      : distanceKm !== null
                        ? `${distanceKm} km · ${labelVehicule}${allerRetour ? ' · ×2' : ''}`
                        : L.calcul_itineraire
                    }
                  </div>
                </div>
                {prixTotal !== null ? (
                  <div style={{ textAlign: 'right' }}>
                    {allerRetour && prix !== null && (
                      <div style={{ fontSize: 12, color: 'var(--t2)', marginBottom: 2 }}>{Math.round(prix)} € × 2</div>
                    )}
                    <div style={{ fontFamily: 'monospace', fontSize: 28, fontWeight: 700, color: 'var(--gold)' }}>
                      {Math.round(prixTotal)} €
                    </div>
                  </div>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" strokeWidth={2} style={{ animation: 'spin 1s linear infinite' }}>
                    <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                  </svg>
                )}
              </div>
            )}

            {step1Error && (
              <div style={{ color: 'var(--red)', fontSize: 12, marginBottom: 14, padding: '10px 14px', borderRadius: 8, background: 'rgba(var(--rouge-rvb),.08)', border: '1px solid rgba(var(--rouge-rvb),.2)' }}>
                {step1Error}
              </div>
            )}

            <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
              {[
                { icon: '✓', text: L.tarif_fixe_garanti },
                { icon: '✓', text: langue === 'en' ? ANNULATION_COURTE_EN : ANNULATION_COURTE },
                { icon: '✓', text: L.confirmation_immediate },
              ].map(({ icon, text }) => (
                <span key={text} style={{ fontSize: 12, color: 'var(--t2)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ color: 'var(--green)', fontWeight: 700 }}>{icon}</span> {text}
                </span>
              ))}
            </div>
            <button type="button" onClick={handleStep1} className="pay-btn" ref={boutonEtape1Ref}
              style={{ width: '100%', padding: '14px', borderRadius: 10, background: 'var(--encre)', color: 'var(--sur-encre)', fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer', letterSpacing: '.04em', transition: 'background .15s, transform .15s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <span>{L.continuer}</span>
              {prixTotal !== null && (
                <span style={{ fontFamily: 'var(--font-jetbrains, monospace)', fontSize: 16, fontWeight: 700, color: 'var(--gold)' }}>
                  — {Math.round(prixTotal)} €
                </span>
              )}
              <span>→</span>
            </button>

            {/* Un moyen de joindre quelqu'un, à l'endroit où l'on hésite.
                L'étape 2 portait déjà cette ligne sous le bouton « Payer » ;
                l'étape 1 — celle où le client arrive, remplit tout et décide —
                n'en avait aucune : ni téléphone, ni WhatsApp, ni e-mail. Les
                deux boutons flottants « Appeler » et « WhatsApp » qui suivent
                le visiteur partout ailleurs sur le site ne sont pas rendus ici.
                Placée SOUS le bouton, elle ne repousse ni les champs, ni le
                prix, ni le bouton de continuation.
                Le numéro est celui d'`identite-owise.ts`, seul numéro du
                projet : aucune coordonnée nouvelle n'est introduite.
                Aucune promesse d'horaire n'est faite — la disponibilité
                téléphonique n'est pas établie. */}
            <div style={{ marginTop: 16, textAlign: 'center', lineHeight: 1.6 }}>
              <span style={{ fontSize: 12, color: 'var(--t2)' }}>{L.question_avant}{' '}</span>
              <a href="tel:+33619106356"
                 style={{ fontSize: 12, color: 'var(--gold)', textDecoration: 'none', fontWeight: 600, display: 'inline-block', padding: '4px 2px' }}>
                06 19 10 63 56
              </a>
              <span style={{ fontSize: 12, color: 'var(--t2)' }}>{' '}{L.ou_sur}{' '}</span>
              <a href="https://wa.me/33619106356" target="_blank" rel="noopener"
                 style={{ fontSize: 12, color: 'var(--gold)', textDecoration: 'none', fontWeight: 600, display: 'inline-block', padding: '4px 2px' }}>
                WhatsApp
              </a>
            </div>
          </div>
        )}

        {/* ── STEP 2 ── */}
        {step === 2 && (
          <div>
            <button className="back-btn" type="button" onClick={() => setStep(1)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--t2)', marginBottom: 24, padding: 0, transition: 'color .15s' }}>
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/>
              </svg>
              {L.modifier_trajet}
            </button>

            <h1 style={{ fontFamily: 'var(--font-cormorant, Georgia), serif', fontSize: 30, fontWeight: 500, color: 'var(--t1)', margin: '0 0 6px' }}>
              {L.vos_informations}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--t2)', margin: '0 0 28px' }}>{L.email_confirmation}</p>

            {/* Récap */}
            <div style={{ background: 'var(--papier)', border: '1px solid rgba(var(--contraste-rvb),.08)', borderRadius: 10, padding: '14px 18px', marginBottom: 28 }}>
              <div style={{ fontSize: 12, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 10 }}>{L.recapitulatif}</div>
              <div style={{ fontSize: 13, color: 'var(--t1)', marginBottom: 4 }}>
                <span style={{ color: 'var(--t2)', fontSize: 12 }}>{L.depart} · </span>{depart.label}
              </div>
              <div style={{ fontSize: 13, color: 'var(--t1)', marginBottom: 10 }}>
                <span style={{ color: 'var(--t2)', fontSize: 12 }}>{L.arrivee} · </span>{arrivee.label}
              </div>
              <div style={{ display: 'flex', gap: 20, paddingTop: 10, borderTop: '1px solid rgba(var(--or-rvb),.06)', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 12, color: 'var(--t2)', textTransform: 'uppercase', letterSpacing: '.1em' }}>{L.date}</div>
                  <div style={{ fontSize: 12, color: 'var(--t1)' }}>{fmtDate(date)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: 'var(--t2)', textTransform: 'uppercase', letterSpacing: '.1em' }}>{L.vehicule}</div>
                  <div style={{ fontSize: 12, color: 'var(--t1)' }}>{labelVehicule}</div>
                </div>
                {!useForfait && distanceKm && (
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--t2)', textTransform: 'uppercase', letterSpacing: '.1em' }}>{L.distance}</div>
                    <div style={{ fontSize: 12, color: 'var(--t1)' }}>{distanceKm} km</div>
                  </div>
                )}
                {prixTotal !== null && (
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 12, color: 'var(--t2)', textTransform: 'uppercase', letterSpacing: '.1em' }}>
                      {allerRetour ? L.total_aller_retour : L.total}
                    </div>
                    {allerRetour && prix !== null && (
                      <div style={{ fontSize: 12, color: 'var(--t2)' }}>{Math.round(prix)} € × 2</div>
                    )}
                    <div style={{ fontFamily: 'monospace', fontSize: 20, fontWeight: 700, color: 'var(--gold)' }}>{Math.round(prixTotal)} €</div>
                  </div>
                )}
              </div>
            </div>

            {/* Identité */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
              {[
                { label: L.prenom, val: prenom, set: setPrenom, ph: 'Jean' },
                { label: L.nom, val: nom, set: setNom, ph: 'Dupont' },
              ].map(f => (
                <div key={f.label}>
                  <FieldLabel>{f.label}</FieldLabel>
                  <input className="res-input" style={baseInput} placeholder={f.ph} value={f.val} onChange={e => f.set(e.target.value)} />
                </div>
              ))}
            </div>
            {[
              { label: L.email, val: email, set: setEmail, type: 'email', ph: 'jean.dupont@email.com' },
              { label: L.telephone, val: telephone, set: setTelephone, type: 'tel', ph: '+33 6 12 34 56 78' },
            ].map(f => (
              <div key={f.label} style={{ marginBottom: 14 }}>
                <FieldLabel>{f.label}</FieldLabel>
                <input className="res-input" style={baseInput} type={f.type} placeholder={f.ph} value={f.val} onChange={e => f.set(e.target.value)} />
              </div>
            ))}

            {/* Comment nous avez-vous connus ? */}
            <div style={{ marginBottom: 14 }}>
              <label htmlFor="res-origine" style={{ fontSize: 12, fontWeight: 600, color: 'var(--t2)', letterSpacing: '.06em', textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>
                {L.comment_connus} <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>{L.optionnel}</span>
              </label>
              <select
                id="res-origine"
                className="res-input"
                style={baseInput}
                value={origine}
                onChange={e => setOrigine(e.target.value)}
              >
                <option value="">{L.prefere_pas_repondre}</option>
                <option value="Recherche Google">{L.src_google}</option>
                <option value="ChatGPT ou autre assistant">{L.src_assistant}</option>
                <option value="Recommandation d’un hôtel">{L.src_hotel}</option>
                <option value="Bouche-à-oreille">{L.src_bouche}</option>
                <option value="Réseaux sociaux">{L.src_reseaux}</option>
                <option value="Déjà client">{L.src_deja_client}</option>
                <option value="Autre">{L.src_autre}</option>
              </select>
            </div>

            {/* Code parrainage */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--t2)', letterSpacing: '.06em', textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>
                {L.code_parrain} <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>{L.code_parrain_option}</span>
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="res-input"
                  style={{ ...baseInput, flex: 1, textTransform: 'uppercase', letterSpacing: '.1em', fontFamily: 'monospace', fontSize: 15 }}
                  placeholder="OWR-XXXXXX"
                  value={codeParrain}
                  onChange={e => { setCodeParrain(e.target.value); setCodeValide(false); setCodeMsg('') }}
                  onBlur={e => checkCodeParrain(e.target.value)}
                  maxLength={10}
                />
                <button
                  type="button"
                  onClick={() => checkCodeParrain(codeParrain)}
                  disabled={codeLoading}
                  style={{ padding: '0 16px', borderRadius: 8, border: '1px solid rgba(var(--contraste-rvb),.12)', background: 'var(--elevated)', fontSize: 12, color: 'var(--t1)', cursor: 'pointer', flexShrink: 0 }}
                >
                  {codeLoading ? '…' : L.verifier}
                </button>
              </div>
              {codeMsg && (
                <div style={{ marginTop: 6, fontSize: 12, color: codeValide ? 'var(--green)' : 'var(--red)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  {codeMsg}
                  {codeValide && prixTotal !== null && (
                    <span style={{ marginLeft: 8, fontFamily: 'monospace', fontWeight: 700 }}>
                      <span style={{ textDecoration: 'line-through', color: 'var(--t2)', marginRight: 6 }}>{Math.round(prixTotal)} €</span>
                      <span style={{ color: 'var(--gold)' }}>{Math.round(prixFinal ?? prixTotal)} €</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {step2Error && (
              <div style={{ color: 'var(--red)', fontSize: 12, marginBottom: 14, padding: '10px 14px', borderRadius: 8, background: 'rgba(var(--rouge-rvb),.08)', border: '1px solid rgba(var(--rouge-rvb),.2)' }}>
                {step2Error}
              </div>
            )}

            <button type="button" onClick={handlePayer} disabled={pending} className="pay-btn"
              style={{ width: '100%', padding: '16px', borderRadius: 10, background: pending ? 'rgba(var(--sur-fonce-rvb),.45)' : 'var(--encre)', color: 'var(--sur-encre)', fontSize: 14, fontWeight: 700, border: 'none', cursor: pending ? 'wait' : 'pointer', letterSpacing: '.04em', transition: 'background .15s, transform .15s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              {pending ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ animation: 'spin 1s linear infinite' }}>
                    <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                  </svg>
                  Redirection vers le paiement…
                </>
              ) : (
                <>
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                  </svg>
                  {L.payer} {prixFinal !== null ? `${Math.round(prixFinal)} €` : ''} — {L.paiement_securise_court}
                </>
              )}
            </button>

            <div style={{ marginTop: 14, textAlign: 'center', fontSize: 12, color: 'var(--t2)' }}>
              {L.paiement_securise}
            </div>
            <div style={{ marginTop: 16, textAlign: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--t2)' }}>{L.preferez_telephone}{' '}</span>
              <a href="tel:+33619106356" style={{ fontSize: 12, color: 'var(--gold)', textDecoration: 'none', fontWeight: 600 }}>
                +33 6 19 10 63 56
              </a>
            </div>
          </div>
        )}
        </div>

        <div className={`reservation-summary-col${prixFinal !== null ? ' has-prix' : ''}`} style={{ flex: '1 1 320px', minWidth: 280, maxWidth: 360 }}>
          <ReservationSummary
            departLabel={depart.label}
            arriveeLabel={arrivee.label}
            dateOnly={dateOnly}
            timeOnly={timeOnly}
            vehiculeLabel={VEHICULE_NOM[vehicule] ?? vehicule}
            passagers={passagers}
            prix={prixFinal}
            allerRetour={allerRetour}
            langue={langue}
          />
        </div>
      </div>

      {/* La barre est posée ici, à la racine du rendu : un `position:fixed`
          placé à l'intérieur d'un ancêtre qui porte `transform` ou
          `filter` se positionnerait par rapport à CET ancêtre, et non par
          rapport à l'écran. Elle s'appuie sur `--bandeau-cookies`, la même
          variable que partout ailleurs, pour rester au-dessus du bandeau
          de consentement plutôt que dessous. */}
      {step === 1 && !actionDejaVisible && (
        <div className="res-barre-action">
          <div className="rba-prix">
            {prixTotal !== null ? (
              <><span className="rba-montant">{Math.round(prixTotal)} €</span>
                <span className="rba-mention">{L.tarif_fixe_garanti}</span></>
            ) : (
              <span className="rba-mention">{L.prix_estime}</span>
            )}
          </div>
          <button type="button" onClick={handleStep1} className="rba-btn">
            {L.continuer} <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </div>
  )
}
