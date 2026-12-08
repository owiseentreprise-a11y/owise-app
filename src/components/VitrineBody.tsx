'use client'

import { ANNULATION_COURTE, ANNULATION_PHRASE, ATTENTE_OFFERTE_MIN } from '@/lib/conditions'
import { GAMME, capaciteTexte, exigeUnDevis, vehiculeParCle, vehiculeParDefaut, vehiculesPour } from '@/lib/gamme'
import { PRESENTATION_VEHICULES, MENTION_ILLUSTRATION } from '@/lib/presentation-vehicules'

import { Fragment, useEffect, useMemo, useRef, useState, useCallback } from 'react'
import type { CSSProperties } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter, usePathname } from 'next/navigation'
import { searchAddresses, getSuggestionIcon, fetchPlaceDetails, libelleChoisi } from '@/lib/addressSearch'
import { LIEUX_CONNUS } from '@/lib/lieux'
import CarteParisEnMouvement from '@/components/CarteParisEnMouvement'
import IllustrationAutocar from '@/components/IllustrationAutocar'

type BcAddr  = { label: string; lat?: number; lng?: number; cp?: string }
type ZoneMin = { id: string; code: string; type: string; prefixes_postaux: string[] }
// Détection de zone et calcul de prix : voir @/lib/calcPrix (source unique
// partagée avec /reserver et le serveur, pour garantir prix affiché = prix facturé)

async function fetchGoogleDist(dep: BcAddr, arr: BcAddr): Promise<number | null> {
  if (!dep.lat || !dep.lng || !arr.lat || !arr.lng) return null
  try {
    const url = `/api/distance?olat=${dep.lat}&olng=${dep.lng}&dlat=${arr.lat}&dlng=${arr.lng}`
    const res  = await fetch(url, { signal: AbortSignal.timeout(8000) })
    const json = await res.json()
    return json.km ?? null
  } catch { return null }
}

async function geocodeAddress(label: string): Promise<{ lat: number; lng: number; cp: string } | null> {
  try {
    const res  = await fetch(`/api/geocode?q=${encodeURIComponent(label)}`, { signal: AbortSignal.timeout(5000) })
    const json = await res.json()
    if (json.lat && json.lng) return { lat: json.lat, lng: json.lng, cp: json.codePostal ?? '' }
  } catch {}
  return null
}

/** Complète une adresse saisie au clavier avec ses coordonnées et son code postal. */
async function resoudreAdresse(addr: BcAddr): Promise<BcAddr> {
  if (addr.lat && addr.cp) return addr
  const gc = await geocodeAddress(addr.label)
  return gc ? { label: addr.label, lat: gc.lat, lng: gc.lng, cp: gc.cp } : addr
}
import { soumettreDevis } from '@/app/vitrine/actions'
import { fbLead, fbContact } from '@/lib/pixel'
import { gtagEvent } from '@/lib/ga'
/* LE CONSENTEMENT N'EST PLUS GERE ICI. Cette page rendait son propre
   bandeau — le riche, celui qui porte le panneau de preferences — et le
   site en avait donc DEUX, avec un aiguillage qui devinait lequel montrer.
   Il se trompait : `/mise-a-disposition` n'en recevait aucun. Tout vit
   desormais dans `Consentement.tsx`, monte une fois dans le layout. Ici il
   ne reste que le lien du pied de page, qui DEMANDE l'ouverture du panneau
   sans savoir qui l'affichera. */
import { demanderPanneauConsentement } from '@/lib/consentement'
import { lieuPourStatistique } from '@/lib/estimation-anonyme'
import { lireOrigine } from '@/lib/origine-visite'
import { memoriserEstimation } from '@/lib/contact-clic'
import { logFunnel } from '@/lib/funnel'
import { calculerPrix, calculerPrixKm, calculerPrixEtapes, detectZone, prixFixePour, prixAPartirDe, prixAffiche, BASE_AFFICHAGE_VITRINE, KM_PAR_HEURE_MAD, DUREE_MIN_MAD, type TarifCalc as TarifRow2, type GrilleCalc, type ParamsCalc } from '@/lib/calcPrix'

/* ── vehicles ─────────────────────────────────────────── */
/* `from` a disparu de cette table : le badge « dès … € » de l'étape 2 du devis
   affichait 65/65/75/95 €, les mêmes constantes fausses que les cartes
   véhicules, à un deuxième endroit de la même page. Il lit désormais
   `prixAppel`, comme les cartes.

   `base` reste : ce n'est pas un affichage mais le dernier repli de
   `estimerPrixBase()`, utilisé quand ni la grille ni Google ne donnent de
   distance. Y toucher modifierait un prix de réservation — hors périmètre de
   ce sprint. Voir les risques résiduels du rapport. */
/**
 * La gamme montree par le simulateur — DERIVEE de `gamme.ts`.
 *
 * Elle portait jusqu'au 2026-11-03 ses propres prix en dur (65, 65, 75, 95 EUR,
 * +25 aeroport, +12 gare) et ses propres capacites. C'etait un second moteur
 * de prix, qui ignorait la grille, les coefficients, les frais de prise en
 * charge et les majorations de nuit et de week-end. Il repondait des que le
 * geocodage ou Google echouait, et c'est lui qui annoncait 120 EUR pour un
 * grand van sur n'importe quelle distance.
 *
 * Il n'y a plus de prix ici. Quand le calcul n'aboutit pas, le simulateur
 * n'affiche pas de prix — il n'en invente pas.
 */
const VEHICLES = GAMME.map(v => ({
  min: v.capaciteMin, max: v.capaciteMax, name: v.nom, sub: `${capaciteTexte(v)} · ${v.argument}`,
}))
/* Hors gamme, on rend le dernier vehicule pour l'affichage seul : aucun prix
   n'en depend plus depuis que la table ci-dessus n'en porte aucun. */
function getVehicle(p:number) { return VEHICLES.find(v=>p>=v.min&&p<=v.max)||VEHICLES[VEHICLES.length-1] }

/* ── FAQ data ──────────────────────────────────────────── */
const FAQS = [
  { q:'Comment réserver un chauffeur Owise ?', a:'Réservez directement via notre formulaire en ligne, disponible 24h/24. Renseignez votre trajet, vos passagers et l\'horaire souhaité, et recevez une confirmation immédiate par e-mail. Vous pouvez aussi nous joindre par téléphone ou WhatsApp pour une réservation assistée.' },
  { q:'Les tarifs sont-ils fixes et garantis ?', a:'Oui. Chaque devis est calculé à l\'avance et garanti — aucune majoration en cours de route, aucune surprise à l\'arrivée. Le tarif communiqué lors de la réservation est celui que vous payez, quelle que soit la durée du trajet ou les conditions de circulation.' },
  { q:'Quelles sont vos conditions d\'annulation ?', a: ANNULATION_PHRASE },
  { q:'Comment sont sélectionnés vos chauffeurs ?', a:'Tous nos chauffeurs sont titulaires de la carte professionnelle VTC, obligatoire en France, et justifient d\'un casier judiciaire vierge. Ils sont sélectionnés sur leur expérience de conduite et leur sens du service avant de rejoindre notre flotte, et nos véhicules disposent tous d\'une assurance transport de personnes en cours de validité.' },
  { q:'Quels moyens de paiement acceptez-vous ?', a:'Carte bancaire, via un paiement sécurisé par Stripe (chiffrement SSL/TLS). Aucune donnée bancaire n\'est stockée sur nos serveurs. Les comptes entreprise peuvent également être facturés mensuellement sur facture unique.' },
  { q:'Quels aéroports desservez-vous ?', a:'Nous assurons les transferts vers et depuis Paris-CDG (Roissy), Paris-Orly, et Beauvais-Tillé. Nous intervenons également sur les héliports parisiens et les aéroports secondaires d\'Île-de-France sur demande. Pour CDG, nous suivons les retards de vol en temps réel.' },
  { q:'Que se passe-t-il si mon vol est retardé ?', a:'Nous surveillons les horaires de vol en temps réel. Si votre vol est retardé, votre chauffeur ajuste son arrivée en conséquence, sans frais supplémentaires pour des retards raisonnables. En cas de délai important, notre équipe vous contacte directement pour adapter la prise en charge.' },
  { q:'Puis-je réserver à l\'avance ?', a:'Absolument — et c\'est même recommandé pour les transferts aéroport, les événements ou les déplacements d\'entreprise. Vous pouvez réserver jusqu\'à 6 mois à l\'avance. Votre confirmation est immédiate et votre chauffeur est attribué dès la réservation.' },
  { q:'Acceptez-vous les animaux de compagnie ?', a:'Les petits animaux en cage de transport sont acceptés dans tous nos véhicules. Pour les animaux de plus grande taille, merci de le mentionner lors de la réservation afin que nous adaptions le véhicule. Des frais de nettoyage peuvent s\'appliquer selon les cas.' },
  { q:'Proposez-vous des solutions pour les entreprises ?', a:'Oui. Nous proposons des comptes entreprise avec tableau de bord dédié, facturation mensuelle consolidée et gestion multi-collaborateurs. Vos équipes réservent facilement sans avoir à avancer de frais, et votre service comptable reçoit une facture unique en fin de mois.' },
  { q:'Couvrez-vous l\'Oise et les zones hors IDF ?', a:'Oui, nous opérons sur Paris, l\'ensemble de l\'Île-de-France et l\'Oise (Compiègne, Senlis, Chantilly, Creil, Beauvais). Pour les longues distances ou les destinations hors zone, contactez-nous directement — nous établissons un devis sur mesure avec tarif forfaitaire garanti.' },
  { q:'Comment obtenir une facture après ma course ?', a:'Une facture est automatiquement envoyée par e-mail à la fin de chaque course. Les clients ayant un compte entreprise reçoivent une facture mensuelle consolidée. Si vous avez besoin d\'une facture complémentaire ou d\'un justificatif spécifique, contactez notre service client.' },
]

/* ── services ──────────────────────────────────────────── */
// Palette resserrée à nuit + or (au lieu de 6 teintes hétérogènes) : 5 cartes
// nuit identiques + la carte événements en or, seule mise en avant.
const SERVICES = [
  { cls:'sc-dark',   title:'Course immédiate',     desc:'Réservez un chauffeur en quelques secondes. Prise en charge rapide, partout à Paris et en IDF.', cta:'Réserver',         href:'/reserver', icon:'bolt',      alt:'Course immédiate' },
  { cls:'sc-dark',   title:'Réserver à l\'avance', desc:'Planifiez votre trajet des jours à l\'avance. Votre chauffeur sera là, à l\'heure exacte.',        cta:'Planifier',         href:'/reserver', icon:'calendar',  alt:'Réserver à l\'avance' },
  { cls:'sc-dark',   title:'Transfert aéroport',   desc:'CDG, Orly, Beauvais — suivi de vol en temps réel, tarif fixe garanti, aucune attente.',             cta:'Réserver',         href:'/reserver', icon:'plane',     alt:'Transfert aéroport' },
  { cls:'sc-dark',   title:'Groupes & familles',   desc:'Van 7 ou 8 places, grand coffre. Idéal pour les transferts en famille ou entre collègues.',          cta:'Réserver',         href:'/reserver', icon:'group',     alt:'Groupes et familles' },
  { cls:'sc-dark',   title:'Comptes entreprise',   desc:'Facturation mensuelle centralisée, portail dédié, gestionnaire de compte. Zéro friction.',           cta:'En savoir plus',   href:'#contact',  icon:'briefcase', alt:'Comptes entreprise' },
  { cls:'sc-gold',   title:'Événements & soirées', desc:'Mariages, galas, soirées privées. Un chauffeur élégant, disponible le temps de votre événement.',   cta:'Demander un devis',href:'#devis',    icon:'sparkle',   alt:'Événements et soirées' },
]

function ServiceIcon({ name }: { name: string }) {
  const common = { width: 40, height: 40, viewBox: '0 0 24 24', fill: 'none' as const, stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (name) {
    case 'bolt':      return <svg {...common}><path className="icon-anim icon-bolt" d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg>
    case 'calendar':  return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>
        <path className="icon-anim icon-check" d="M8.5 14.5l2 2 4-4"/>
      </svg>
    )
    case 'plane':     return <svg {...common}><path className="icon-anim icon-plane" d="M12 2v20M12 2l-4 4v5l-6 3.5V17l6-1.5V20l-3 2v1l5-1 5 1v-1l-3-2v-3.5l6 1.5v-2.5L16 11V6l-4-4z"/></svg>
    case 'group':     return (
      <svg {...common}>
        <circle className="icon-anim icon-group-a" cx="9" cy="8" r="3.2"/><circle className="icon-anim icon-group-b" cx="17" cy="9.5" r="2.4"/>
        <path d="M3.5 20c.6-3.6 3-5.5 5.5-5.5s4.9 1.9 5.5 5.5M14.5 20c.4-2.6 1.8-4.3 3.5-4.7"/>
      </svg>
    )
    case 'briefcase': return (
      <svg {...common}>
        <rect x="3" y="8" width="18" height="12" rx="2"/>
        <path className="icon-anim icon-handle" d="M8 8V6a2 2 0 012-2h4a2 2 0 012 2v2M3 13h18"/>
      </svg>
    )
    case 'sparkle':   return (
      <svg {...common}>
        <path className="icon-anim icon-sparkle-big" d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/>
        <path className="icon-anim icon-sparkle-small" d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>
      </svg>
    )
    default: return null
  }
}

/* Avis Google réels d'Owise — vérifiés sur la fiche Google Business, capture du 2026-09-12 */
/* `fg` : l'encre de l'initiale, appariée à son fond et non choisie une fois pour
   toutes. `--sur-fonce` est de l'ivoire (palette A) ou du blanc (palette ville) :
   il convient aux quatre fonds sombres ou moyens, mesurés de 4,84 à 13,61. Il ne
   convient PAS à l'or ni au terracotta — l'avatar de Nathalie M. mesurait 2,75
   (palette A) et 2,29 (ville) pour un seuil de 4,5. Avec `--sur-or`, l'encre
   prévue pour ce qui s'écrit sur une surface dorée : 6,07 et 8,62.
   Mesures : étape 144. Ne pas remettre une couleur unique sur les cinq. */
const TESTIMONIALS = [
  { name:'Nathalie M.', initial:'N', color:'var(--gold)', fg:'var(--sur-or)', when:'sept. 2026', text:'Super expérience. Société à recommander vivement.' },
  { name:'Joelle P.',   initial:'J', color:'var(--nuit-haute)', fg:'var(--sur-fonce)', when:'août 2026',  text:'Très bonne prestation, chauffeur ponctuel et serviable.' },
  { name:'Nabila B.',   initial:'N', color:'var(--avatar-bronze)', fg:'var(--sur-fonce)', when:'août 2026',  text:'Service de transport très professionnel, ponctuel et sérieux. Tout s\'est très bien passé du début à la fin. Je recommande sans hésiter !' },
  { name:'Michèle M.',  initial:'M', color:'var(--avatar-ardoise)', fg:'var(--sur-fonce)', when:'août 2026',  text:'Excellentes prestations. Ponctualité. À recommander.' },
  { name:'Khacim D.',   initial:'K', color:'var(--nuit-haute)', fg:'var(--sur-fonce)', when:'juil. 2026', text:'Impeccable, un service au top.' },
]

const TRUST_POINTS = [
  { icon:'shield',  title:'Chauffeurs vérifiés',       desc:'Carte professionnelle VTC et casier judiciaire vierge exigés avant la première course.' },
  { icon:'car',     title:'Véhicules assurés',         desc:'Assurance transport de personnes et contrôle technique à jour sur l\'ensemble de la flotte.' },
  { icon:'lock',    title:'Paiement 100% sécurisé',    desc:'Stripe, chiffrement SSL/TLS. Aucune donnée bancaire n\'est stockée sur nos serveurs.' },
  { icon:'headset', title:'Assistance humaine 7j/7',   desc:'Un imprévu, une question ? Notre équipe répond par téléphone ou WhatsApp, à toute heure.' },
]

function TrustIcon({ name }: { name: string }) {
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none' as const, style: { stroke: 'var(--gold)' }, strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (name) {
    case 'shield':  return <svg {...common}><path d="M12 3l7 3v6c0 4.5-3 8.2-7 9-4-.8-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>
    case 'car':     return <svg {...common}><path d="M4 16V11l2-5h12l2 5v5"/><path d="M4 16a1.5 1.5 0 003 0M17 16a1.5 1.5 0 003 0M4 16h16M6 11h12"/></svg>
    case 'lock':    return <svg {...common}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>
    case 'headset': return <svg {...common}><path d="M4 13v-1a8 8 0 0116 0v1"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/><path d="M19 19v1a2 2 0 01-2 2h-3"/></svg>
    default: return null
  }
}

/* ── Cartes « Notre flotte » ──────────────────────────────────────────────
   Le nom, la capacite et le « sur devis » viennent de `gamme.ts` ; il ne reste
   ici que la presentation (image, fond, arguments).

   Cette liste etait la SIXIEME declaration de la gamme dans le projet. Elle
   portait ses propres prix en dur (65/65/75/95 EUR), sa propre abreviation
   (« Grand Van 8 pl. », nulle part ailleurs), et surtout `cle:'van'` pour le
   Grand Van — sa carte aurait affiche le tarif du van 7 places si elle avait
   affiche un prix. Mesure du 2026-11-03.
   ────────────────────────────────────────────────────────────────────────── */
/* LES ILLUSTRATIONS ET LES ARGUMENTS VIVENT DANS `presentation-vehicules.ts`.
   Ils etaient ecrits ici ; /mise-a-disposition en a eu besoin le 2026-11-13,
   et les recopier aurait fait vivre deux listes d'images cote a cote. */
const PRESENTATION = PRESENTATION_VEHICULES

/* Les colonnes du tableau de tarifs public.
   Leurs libelles etaient ecrits DEUX FOIS dans le meme bloc JSX — l'en-tete
   et, sous 768 px, le libelle porte par chaque montant — avec « Van 7 pl. »
   et « Premium », deux orthographes qui n'existaient nulle part ailleurs.
   C'etait la septieme declaration de la gamme ; elle a survecu au premier
   nettoyage du 2026-11-03 parce qu'on ne cherchait que « 8 pl. ».
   Le tableau chiffre trois vehicules : ceux dont le prix s'affiche. */
const EMOJI_VEHICULE: Record<string, string> = {
  berline: '🚘', berline_premium: '⭐', van: '🚐', grand_van: '🚐',
}
const COLONNES_TARIFS = GAMME.filter(v => !v.surDevis).map(v => ({
  label: v.nom,
  emoji: EMOJI_VEHICULE[v.cle] ?? '',
}))

const VEH_DISPLAY = GAMME.map(v => ({
  name: v.nom,
  cle: v.cle,
  cap: v.surDevis ? `${capaciteTexte(v)} · sur devis` : capaciteTexte(v),
  devis: v.surDevis,
  ...PRESENTATION[v.cle],
}))

/* ── VtAddressInput — input adresse avec autocomplete landmarks + API ── */
import type { AddressSuggestion as VtSugg } from '@/lib/addressSearch'
import { formaterMontant } from '@/lib/montant'

function VtAddressInput({ value, onSelect, placeholder, className, style }: {
  value: string
  onSelect: (v: BcAddr) => void
  placeholder?: string
  className?: string
  style?: React.CSSProperties
}) {
  const [sugg, setSugg]       = useState<VtSugg[]>([])
  const [open, setOpen]       = useState(false)
  const [focused, setFocused] = useState(-1)
  const timerRef              = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wrapRef               = useRef<HTMLDivElement>(null)
  // Vrai seulement si la valeur vient d'une sélection (suggestion cliquée), pas d'une simple frappe.
  const resolvedRef           = useRef(false)

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const search = useCallback(async (q: string) => {
    if (q.length < 2) { setSugg([]); setOpen(false); return }
    const all = await searchAddresses(q)
    setSugg(all); setOpen(all.length > 0)
  }, [])

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    resolvedRef.current = false
    onSelect({ label: e.target.value })
    setFocused(-1)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => search(e.target.value), 250)
  }

  // Filet de sécurité : si l'utilisateur quitte le champ sans avoir cliqué une
  // suggestion (clavier mobile qui masque la liste, Entrée sans sélection...),
  // on géocode quand même le texte tapé plutôt que de perdre l'adresse en
  // silence — même mécanisme que la résolution d'adresse pré-remplie sur /reserver.
  async function handleBlur() {
    if (resolvedRef.current || value.trim().length < 3) return
    const q = value.trim()
    try {
      const res  = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`)
      const json = await res.json()
      if (json.lat && json.lng) {
        resolvedRef.current = true
        onSelect({ label: json.label || q, lat: json.lat, lng: json.lng, cp: json.codePostal })
      }
    } catch {}
  }

  async function pick(s: VtSugg) {
    resolvedRef.current = true
    setSugg([]); setOpen(false); setFocused(-1)
    if (s.isLieu) {
      const lieu = LIEUX_CONNUS.find(l => l.label === s.label)
      onSelect({ label: s.label, lat: lieu?.lat, lng: lieu?.lng, cp: lieu?.codePostal })
      return
    }
    if (s.isGoogle && s.placeId) {
      onSelect({ label: s.label })
      const det = await fetchPlaceDetails(s.placeId)
      if (det) onSelect({ label: libelleChoisi(s.label, det.label), lat: det.lat, lng: det.lng, cp: det.codePostal })
      return
    }
    onSelect({ label: s.label, lat: s.lat, lng: s.lng, cp: s.codePostal })
  }

  function handleKey(e: React.KeyboardEvent) {
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocused(f => Math.min(f + 1, sugg.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setFocused(f => Math.max(f - 1, 0)) }
    if (e.key === 'Enter' && focused >= 0) { e.preventDefault(); pick(sugg[focused]) }
    if (e.key === 'Escape') { setOpen(false); setFocused(-1) }
  }



  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%' }}>
      <input
        className={className}
        type="text"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKey}
        onFocus={() => { if (sugg.length > 0) setOpen(true) }}
        onBlur={handleBlur}
        placeholder={placeholder}
        autoComplete="off"
        /* ── LA LARGEUR APPARTIENT AU COMPOSANT, PAS A L'APPELANT ──────
           Un `<input>` sans largeur declaree ne s'etire PAS : il prend
           sa largeur par defaut du navigateur, environ 218 px avec nos
           marges interieures. L'enveloppe juste au-dessus est bien en
           `width:100%`, mais c'est un bloc ordinaire — elle n'etire pas
           ce qu'elle contient.

           Jusqu'ici la largeur venait de la CLASSE passee par l'appelant :
           le widget du hero passait `className="binput"`, qui contient
           `width:100%` ; le formulaire de devis ne passait rien. Le meme
           composant, deux comportements. Mesure en production le
           2026-11-16 : enveloppe 788 px, champ 218 px, « Adresse de
           depart, hot… » coupe en plein mot a cote de champs Date et
           Heure de 386 px. Sur les 40 pages de la vitrine.

           `width` est pose AVANT `...style` : un appelant qui aurait une
           vraie raison de donner une autre largeur peut toujours le faire.
           Controle : `node test-champs-remplissent.mjs [url]`. */
        style={{ width: '100%', ...style }}
      />
      {open && sugg.length > 0 && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 500,
          background: 'var(--papier)', border: '1px solid rgba(var(--contraste-rvb),0.12)',
          borderTop: 'none', borderRadius: '0 0 10px 10px',
          boxShadow: '0 8px 24px rgba(var(--ombre-rvb),0.1)', overflow: 'hidden',
        }}>
          {sugg.map((s, i) => (
            <button
              key={i} type="button"
              onMouseDown={() => pick(s)}
              onMouseEnter={() => setFocused(i)}
              onMouseLeave={() => setFocused(-1)}
              style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                width: '100%', padding: '9px 14px',
                background: i === focused ? 'rgba(var(--contraste-rvb),0.04)' : 'var(--papier)',
                border: 'none', cursor: 'pointer', textAlign: 'left',
                borderBottom: i < sugg.length - 1 ? '1px solid rgba(var(--contraste-rvb),0.05)' : 'none',
                fontFamily: "'Plus Jakarta Sans', sans-serif",
              }}
            >
              <span style={{ fontSize: 13, flexShrink: 0, marginTop: 1 }}>
                {getSuggestionIcon(s)}
              </span>
              <div>
                <div style={{ fontSize: 13, fontWeight: s.isLieu ? 500 : 400, color: 'var(--encre)' }}>{s.label}</div>
                {s.sublabel && <div style={{ fontSize: 12, color: 'var(--t2)', marginTop: 1 }}>{s.sublabel}</div>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

type TarifRow  = TarifRow2
type GrilleMin = GrilleCalc

/**
 * Transforme le libellé d'une fiche de `lieux.ts` en adresse prête à servir.
 *
 * Les quatre informations sont RECOPIÉES de la fiche, jamais inventées — ce
 * sont exactement celles que `pick()` enregistre quand le client choisit la
 * suggestion dans la liste (voir plus haut : `onSelect({ label, lat, lng, cp })`
 * dans la branche `s.isLieu`). L'état obtenu est donc le même, au caractère
 * près, que celui d'un choix manuel : même libellé, mêmes coordonnées, même
 * code postal, donc même zone reconnue et même prix.
 *
 * Fournir les quatre ensemble a une conséquence précise : `resoudreAdresse()`
 * rend l'adresse telle quelle dès qu'elle porte `lat` et `cp`, sans appeler le
 * géocodage. Le pré-remplissage n'ajoute donc aucun aller-retour réseau, et ne
 * peut pas retomber sur le prix de secours codé en dur d'`estimerPrixBase()`.
 *
 * Un libellé inconnu rend une adresse vide : le champ reste comme aujourd'hui.
 */
function adresseDepuisFiche(label?: string): BcAddr {
  if (!label) return { label: '' }
  const lieu = LIEUX_CONNUS.find(l => l.label === label)
  if (!lieu) return { label: '' }
  return { label: lieu.label, lat: lieu.lat, lng: lieu.lng, cp: lieu.codePostal }
}

/* `palette` — opt-in, et rien d'autre.
 *
 * La palette A est posée page par page, en commençant par l'accueil
 * (étape 143). Les 38 pages villes appellent ce composant sans la prop :
 * `palette` y vaut `undefined`, la classe n'est pas ajoutée, et pas une
 * couleur ne change chez elles. C'est le seul interrupteur : il n'y a
 * aucune détection de chemin, rien qui puisse se déclencher tout seul. */
/* `lienAnglais` — la porte anglaise de CETTE page.
 *
 * Mesuré le 2026-11-06 : la page d'accueil n'offrait à un visiteur anglophone
 * NI lien visible NI `hreflang`. Rien ne menait nulle part. Et /vtc-paris et
 * /vtc-chantilly-cdg déclaraient bien un jumeau anglais à Google, sans jamais
 * le montrer à un humain — un visiteur ne pouvait pas le trouver.
 *
 * C'est la dernière marche du travail du jour : /en/book existe, fonctionne, et
 * affiche les mêmes prix au centime. Un anglophone venu de ChatGPT arrive sur
 * l'accueil, pas sur /en/book, et repartait sans savoir que l'anglais existe.
 *
 * Une seule cible par page, et c'est la page qui la donne : la plus précise
 * quand un jumeau existe, /en/book sinon. Deux liens côte à côte — un vers le
 * jumeau, un vers la réservation — n'apprendraient rien de plus au visiteur et
 * donneraient deux endroits à maintenir. */
export default function VitrineBody({ tarifs: tarifsProp = [], zones: zonesProp = [], grille: grilleProp = [], params: paramsProp = null, heroTitle, lieuDestination, palette, lienAnglais = '/en/book', avantPied }: { tarifs?: TarifRow[]; zones?: ZoneMin[]; grille?: GrilleMin[]; params?: ParamsCalc | null; heroTitle?: string; lieuDestination?: string; palette?: 'a'; lienAnglais?: string; avantPied?: React.ReactNode }) {
  const router   = useRouter()
  const pathname = usePathname()

  /* Prix d'appel des cartes vehicules.
   *
   * Derives de la grille via prixAPartirDe(), qui appelle calculerPrix() — la
   * meme fonction que /reserver et l'admin. Jusqu'au 2026-10-17 ces montants
   * etaient ecrits en dur (65/65/75/95 EUR) et ne correspondaient a aucune
   * ligne de la grille : la berline etait annoncee +36 EUR au-dessus du reel,
   * et la berline premium au MEME prix que la berline, ce qu'un coefficient
   * de 1,5 rend impossible.
   *
   * Aucune requete n'est ajoutee cote navigateur : grille, zones, tarifs et
   * parametres arrivent deja en props depuis le rendu serveur.
   *
   * Un vehicule sans prix calculable n'affiche pas de montant plutot qu'un
   * montant faux. */
  const prixAppel = useMemo(() => {
    const m: Record<string, number | null> = {}
    for (const v of VEH_DISPLAY) {
      if (m[v.cle] === undefined) {
        m[v.cle] = prixAPartirDe(v.cle, BASE_AFFICHAGE_VITRINE, grilleProp, tarifsProp as TarifRow2[], zonesProp, paramsProp)
      }
    }
    return m
  }, [grilleProp, tarifsProp, zonesProp, paramsProp])

  /* ── state ─────────────────────────────────────────────── */
  const [navScrolled,     setNavScrolled]     = useState(false)
  const [menuOpen,        setMenuOpen]         = useState(false)
  const [showFloating,    setShowFloating]     = useState(false)
  const [devisVisible,    setDevisVisible]     = useState(false)
  /* Les trois boutons flottants s'effacent devant le formulaire, mais
     SEULEMENT sous 1 024 px — au-dessus, ils sont dans les coins et ne
     gênent personne. La règle vit dans `vitrine.css` (@media max-width
     1023px, « .call-float.sur-formulaire »). Il faut la connaître ici pour
     savoir quand les sortir de l'ordre de tabulation : un bouton invisible
     qu'on peut encore atteindre au clavier est un arrêt dans le vide, et un
     bouton visible qu'on ne peut plus atteindre est pire. */
  const [etroit,          setEtroit]           = useState(false)
  const [faqOpen,         setFaqOpen]          = useState<number|null>(null)

  /* exit intent */
  const [exitVisible, setExitVisible] = useState(false)

  /* booking widget */
  const [bcPax,      setBcPax]      = useState(1)
  const [bcEtape,    setBcEtape]    = useState(false)
  const [bcEtapeAddr, setBcEtapeAddr] = useState<BcAddr>({ label: '' })
  const [bcPrice,    setBcPrice]    = useState<number|null>(null)
  /* null = on ne sait pas encore ; true/false = commune desservie ou non.
     Renseigne des que le depart est choisi, sans requete payante.
     Ce n'est PAS un etat : c'est une valeur entierement deduite de l'adresse
     de depart. Elle vivait dans un `useState` rempli par un `useEffect`, ce
     qui obligeait React a rendre la page DEUX fois a chaque frappe — une fois
     avec l'ancienne reponse, une fois avec la nouvelle. Voir `bcDepartDesservi`
     plus bas, calcule au rendu. */
  /* Le vehicule retenu par le client, et le prix de chacun de ceux qu'il
     peut choisir. Avant, le vehicule etait deduit du nombre de passagers :
     la Premium n'apparaissait qu'a exactement 4 personnes, et pesait
     8 estimations sur 149 depuis septembre. */
  const [bcVeh,      setBcVeh]      = useState<string|null>(null)
  const [bcPrixVeh,  setBcPrixVeh]  = useState<Record<string, number>>({})
  const [bcIsKm,     setBcIsKm]     = useState(false)
  const [bcLoading,  setBcLoading]  = useState(false)
  const [bcDepart,   setBcDepart]   = useState<BcAddr>({ label: '' })
  /* La destination est posée à la CRÉATION de l'état, pas par un `useEffect`.
     C'est la garantie qu'aucune saisie ne peut être écrasée : au moment où
     cette valeur existe, le champ n'a pas encore été affiché, le client n'a
     donc rien pu taper. Un effet différé, lui, aurait pu arriver après ses
     premières frappes. Ensuite, l'état vit sa vie normale : le client efface,
     corrige, remplace, et rien ne le remet. */
  const [bcArrivee,  setBcArrivee]  = useState<BcAddr>(() => adresseDepuisFiche(lieuDestination))
  // Trajet renseigné (les deux adresses) — anime la ligne dorée du radar hero
  const hasTrajet = bcDepart.label.length > 2 && bcArrivee.label.length > 2
  const [bcDate,     setBcDate]     = useState('')
  const [bcTime,     setBcTime]     = useState('09:00')

  /* devis form */
  const [step,         setStep]        = useState(1)
  const [pax,          setPaxN]        = useState(1)
  const [allerRetour,  setAllerRetour] = useState(false)
  const [etapeOpen,    setEtapeOpen]   = useState(false)
  const [suppls,       setSuppls]      = useState<Record<string,number>>({})
  // Adresses structurées pour le calcul de prix du devis (même type que bcDepart/bcArrivee)
  const [devisOrig,    setDevisOrig]   = useState<BcAddr>({ label: '' })
  const [desisDest,    setDesisDest]   = useState<BcAddr>({ label: '' })
  const [devisEtape,   setDevisEtape]  = useState<BcAddr>({ label: '' })
  /* Le prix du devis ET l'empreinte du trajet qui l'a produit, indissociables
     (voir le commentaire de l'effet d'estimation plus bas). */
  const [devisPrixCalcule, setDevisPrixCalcule] = useState<{ empreinte: string; prix: number } | null>(null)
  const [form, setForm] = useState({
    origin:'', dest:'', date:'', time:'09:00', destType:'addr',
    dateRetour:'', heureRetour:'09:00',
    nom:'', tel:'', email:'', societe:'',
  })
  const [submitErr,  setSubmitErr]  = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted,   setSubmitted]  = useState(false)
  const [confirmRef,  setConfirmRef] = useState('')
  const [reserverUrl, setReserverUrl] = useState('')

  /* ── refs ──────────────────────────────────────────────── */
  const cursorRef    = useRef<HTMLDivElement>(null)
  const ringRef      = useRef<HTMLDivElement>(null)
  const mxRef        = useRef(0); const myRef = useRef(0)
  const devisEstTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rxRef        = useRef(0); const ryRef = useRef(0)
  const rafRef       = useRef<number>(0)
  const autoEstTimer  = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastEstimRef  = useRef<string>('')

  /* ── cursor ────────────────────────────────────────────── */
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mxRef.current = e.clientX; myRef.current = e.clientY
      if (cursorRef.current) {
        cursorRef.current.style.left = e.clientX + 'px'
        cursorRef.current.style.top  = e.clientY + 'px'
      }
    }
    const animate = () => {
      rxRef.current += (mxRef.current - rxRef.current) * 0.14
      ryRef.current += (myRef.current - ryRef.current) * 0.14
      if (ringRef.current) {
        ringRef.current.style.left = rxRef.current + 'px'
        ringRef.current.style.top  = ryRef.current + 'px'
      }
      rafRef.current = requestAnimationFrame(animate)
    }
    document.addEventListener('mousemove', onMove)
    rafRef.current = requestAnimationFrame(animate)
    return () => {
      document.removeEventListener('mousemove', onMove)
      cancelAnimationFrame(rafRef.current)
    }
  }, [])

  /* ── scroll effects ─────────────────────────────────────── */
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY
      setNavScrolled(y > 60)
      setShowFloating(y > window.innerHeight - 100)
      /* Le formulaire de devis est-il à l'écran ?
         Mesuré à l'étape 86 sur un vrai gabarit de téléphone : à 390 px, le
         bouton noir « Réserver maintenant » se posait sur le champ « heure de
         prise en charge » et le clic n'atteignait plus le champ du tout.
         Aucun élément en position fixe ne peut promettre de ne rien recouvrir ;
         la seule garantie est de s'effacer tant que le formulaire est visible.
         Le CSS ne retient cette règle que sous 640 px : sur ordinateur les
         boutons sont dans les coins et aucun clic n'est bloqué. */
      const d = document.getElementById('devis')
      setDevisVisible(!!d && (() => {
        const r = d.getBoundingClientRect()
        return r.top < window.innerHeight && r.bottom > 0
      })())
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  /* La hauteur du bandeau de consentement est publiee par
     `Consentement.tsx` dans `--bandeau-cookies`, lue par le CSS des trois
     boutons flottants (`.call-float`, `.wa-float`, `.float-cta`). Elle
     etait mesuree DEUX fois, sous deux noms — `--ow-cb` en style en ligne
     pour les boutons, `--bandeau-cookies` pour le corps de page — alors
     que c'est la meme mesure du meme element. */

  /* ── les boutons flottants et le clavier ────────────────────
     Ils valent `opacity:0` dans deux cas : avant d'être apparus, et —
     sous 1 024 px seulement — quand le formulaire de devis est à l'écran.
     Dans ces deux cas ils doivent quitter l'ordre de tabulation.
     Au premier rendu, `showFloating` et `etroit` valent tous deux `false`
     des deux côtés : le serveur et le navigateur rendent donc le même
     `inert`, et l'hydratation ne signale rien. */
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)')
    const maj = () => setEtroit(mq.matches)
    maj()
    mq.addEventListener('change', maj)
    return () => mq.removeEventListener('change', maj)
  }, [])
  const flottantsInertes = !showFloating || (devisVisible && etroit)

  const bcTarifs = tarifsProp

  /* MISE A DISPOSITION : le prix d'appel, lu en base comme tout le reste.
     AUCUN MONTANT N'EST ECRIT ICI — `audit-tarifs.mjs` relit ce fichier, et
     un chiffre en dur y serait un second bareme, hors de portee
     d'/admin/tarifs. Le `null` est un etat possible : si aucun vehicule n'a
     de tarif horaire, le bandeau annonce le service sans prix plutot qu'un
     prix invente. */
  const madDepuis = useMemo(() => {
    const heures = (bcTarifs as { prix_heure?: number | null }[])
      .map(t => (t?.prix_heure == null ? null : Number(t.prix_heure)))
      .filter((n): n is number => n != null && Number.isFinite(n) && n > 0)
    return heures.length ? Math.min(...heures) : null
  }, [bcTarifs])


  /* ── scroll reveal + countup ────────────────────────────── */
  useEffect(() => {
    /* LE DEFAUT QUI TUAIT TOUT LE MOUVEMENT DE LA PAGE (mesure du 2026-12-06).
       Ici se trouvait un filet de securite : au bout de 2 secondes, TOUT
       recevait `visible`, « au cas ou l'observateur serait bloque ». Il ne
       verifiait jamais si l'observateur marchait, donc il s'appliquait
       toujours. Deux secondes, c'est avant qu'un visiteur ait fait defiler
       quoi que ce soit : il arrivait en bas et les 52 sections etaient deja
       posees. Mesure : 52 sur 52 portaient `visible` sans aucun defilement,
       opacite moyenne 1.00 avant comme apres. 38 keyframes et 41 regles
       d'animation dormaient pour rien. C'est la premiere cause du « le site
       n'a pas de vie » — pas un manque d'animations, un filet trop large.

       Le filet reste necessaire (un navigateur sans IntersectionObserver ne
       doit pas afficher une page blanche) mais il ne se declenche plus que
       dans ce cas precis, et immediatement. Idem si le visiteur demande
       moins de mouvement : on montre tout d'emblee, sans animation. */
    const sansObservateur = typeof IntersectionObserver !== 'function'
    const moinsDeMouvement =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const aAnimer = '.reveal,.reveal-left,.reveal-right,.reveal-scale'
    let revealObs: IntersectionObserver | null = null
    if (sansObservateur || moinsDeMouvement) {
      document.querySelectorAll(aAnimer).forEach(el => el.classList.add('visible'))
    } else {
      const obs = new IntersectionObserver(entries => {
        entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target) } })
      }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' })
      document.querySelectorAll(aAnimer).forEach(el => obs.observe(el))
      revealObs = obs
    }

    /* ── Le compteur et « réduire les animations » ──────────────────────
       Les chiffres montent de 0 à leur valeur en deux secondes. C'est du
       mouvement, et il ignorait la préférence : elle est désormais lue aux
       TROIS endroits où une décision se prend — à l'entrée à l'écran, au
       démarrage différé de chaque chiffre, et à chaque image de
       l'animation.

       Lue EN DIRECT, et non capturée au montage. Deux raisons :
         · si la préférence change pendant que la page est ouverte, le
           chiffre en cours s'achève à l'image suivante, soit en moins de
           20 ms, au lieu de continuer à monter ;
         · aucun écouteur n'est ajouté, donc aucun ne peut fuir. C'est la
           réponse la plus simple à la question posée, et la seule qui ne
           crée pas le problème qu'elle devrait éviter.

       Une seule écriture de la valeur finale, `valeurFinale()`, employée
       par les quatre chemins qui la posent. Le piège de cette correction
       est connu : supprimer l'animation SANS écrire la valeur laisserait
       les chiffres à zéro, ce qui serait pire que le mouvement. */
    const mouvementReduit = () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const valeurFinale = (el: HTMLElement) => {
      const cible = parseFloat(el.dataset.target || '0')
      return (el.dataset.float === '1' ? cible.toFixed(1) : String(cible)) + (el.dataset.suffix || '')
    }

    const countObs = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return
        const allStats = Array.from(document.querySelectorAll('[data-target]')) as HTMLElement[]
        allStats.forEach((el, idx) => {
          if (el.dataset.counted) return
          el.dataset.counted = '1'
          const target  = parseFloat(el.dataset.target || '0')
          const suffix  = el.dataset.suffix || ''
          const isFloat = el.dataset.float === '1'
          /* 1. La préférence est posée : la valeur finale, tout de suite. */
          if (mouvementReduit()) { el.textContent = valeurFinale(el); return }
          const delay   = idx * 120
          const dur     = 2000
          setTimeout(() => {
            /* 2. Elle a pu être posée pendant le délai d'attente. */
            if (mouvementReduit()) { el.textContent = valeurFinale(el); return }
            const start = performance.now()
            const tick = (now: number) => {
              /* 3. Ou pendant l'animation elle-même. */
              if (mouvementReduit()) { el.textContent = valeurFinale(el); return }
              const p    = Math.min((now - start) / dur, 1)
              // ease out quart — démarre vite, ralentit à la fin
              const ease = 1 - Math.pow(1 - p, 4)
              const v    = target * ease
              el.textContent = (isFloat ? v.toFixed(1) : Math.round(v)) + suffix
              if (p < 1) requestAnimationFrame(tick)
              else el.textContent = valeurFinale(el)
            }
            requestAnimationFrame(tick)
          }, delay)
        })
        countObs.disconnect()
      })
    }, { threshold: 0.2 })
    const firstStat = document.querySelector('[data-target]')
    if (firstStat) countObs.observe(firstStat)

    return () => { revealObs?.disconnect(); countObs.disconnect() }
  }, [])

  /* ── Exit intent — souris quitte le haut de la page ───────────────────── */
  useEffect(() => {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('ow_exit_seen')) return
    let triggered = false
    const onMouseOut = (e: MouseEvent) => {
      if (triggered) return
      if (e.clientY <= 10 && e.relatedTarget === null) {
        triggered = true
        setExitVisible(true)
        localStorage.setItem('ow_exit_seen', '1')
      }
    }
    document.addEventListener('mouseout', onMouseOut)
    return () => document.removeEventListener('mouseout', onMouseOut)
  }, [])

  /* ── Auto-estimation — se déclenche dès que les 2 adresses sont saisies ── */
  useEffect(() => {
    const dep = bcDepart.label.trim()
    const arr = bcArrivee.label.trim()
    if (dep.length < 3 || arr.length < 3) return
    /* 8 passagers : aucun prix automatique. Le Grand Van depend d'un
       partenaire, et la table `tarifs` n'a pas de ligne pour lui — faute de
       quoi le code retombait sur une valeur en dur et annoncait 120 € quelle
       que soit la distance, moins cher qu'un van 7 places a 196 €.
       Mesure du 2026-11-03 sur owise.fr. */
    /* Sortie seche, sans toucher a l'etat : l'affichage du prix est deja
       conditionne a `!exigeUnDevis(bcPax)`, et appeler setState ici
       declencherait un rendu en cascade. */
    if (autoEstTimer.current) clearTimeout(autoEstTimer.current)
    autoEstTimer.current = setTimeout(async () => {
      setBcLoading(true)
      setBcPrice(null)
      /* `null` est une reponse legitime : « on ne sait pas chiffrer ce
         trajet ». L'affichage est deja conditionne a `bcPrice !== null`. */
      let prixFinal: number | null
      let isKmFinal: boolean

      /* Un prix par vehicule compatible : c'est ce qui permet de montrer
         Berline et Premium cote a cote. `resoudreAdresse` court-circuite
         quand l'adresse porte deja ses coordonnees, donc deux chiffrages ne
         font pas deux geocodages. */
      /* On chiffre AUSSI les vehicules « sur devis ». Le prix sert d'ordre
         de grandeur — « a partir de » — pour que le client sache a quoi
         s'attendre avant de remplir la demande. Il ne mene jamais a un
         paiement : `exigeUnDevis` continue de l'interdire. */
      const compatibles = vehiculesPour(bcPax)
      const avecEtape   = bcEtape && bcEtapeAddr.label.trim().length >= 3
      const parVeh: Record<string, number> = {}
      for (const v of compatibles) {
        const r = avecEtape
          ? await estimerAvecEtapes(bcDepart, [bcEtapeAddr], bcArrivee, bcPax, bcDate, bcTime, v.cle)
          : await bcEstimate(v.cle)
        if (r) parVeh[v.cle] = r.prix
      }
      setBcPrixVeh(parVeh)

      /* Le choix du client tient tant qu'il reste compatible ; sinon on
         retombe sur le moins cher, qui est le premier de la gamme. */
      /* Aucun vehicule compatible : rien a chiffrer, et surtout pas une
         berline par defaut. */
      const retenu = bcVeh && compatibles.some(v => v.cle === bcVeh) ? bcVeh : compatibles[0]?.cle
      if (!retenu) { setBcPrice(null); setBcLoading(false); return }
      if (retenu !== bcVeh) setBcVeh(retenu)

      if (avecEtape) {
        const result = await estimerAvecEtapes(bcDepart, [bcEtapeAddr], bcArrivee, bcPax, bcDate, bcTime, retenu)
        prixFinal = result?.prix ?? null
        isKmFinal = result?.isKm ?? false
      } else {
        // Étape ouverte mais adresse pas encore saisie : on ne peut pas mesurer
        // le détour, on n'annonce donc que le trajet direct. Le prix se remet à
        // jour dès que l'adresse de l'étape est renseignée.
        const result = await bcEstimate(retenu)
        prixFinal = result?.prix ?? null
        isKmFinal = result?.isKm ?? false
      }

      setBcPrice(prixFinal)
      setBcIsKm(isKmFinal)
      setBcLoading(false)
      const dep = bcDepart.label.trim()
      const arr = bcArrivee.label.trim()
      /* Le vehicule REELLEMENT retenu, pas celui deduit du nombre de
         passagers. Avec l'ancienne version, une estimation a 8 places etait
         enregistree sous l'etiquette « van » et devenait indistinguable des
         autres — c'est ce qui a empeche, le 2026-11-03, de dire combien de
         clients avaient declenche le prix errone du Grand Van. */
      const vh  = retenu
      const key = `${dep}|${arr}|${vh}`
      const depResolved = bcDepart.lat != null || !!bcDepart.cp
      const arrResolved = bcArrivee.lat != null || !!bcArrivee.cp
      if (prixFinal !== null && prixFinal > 0 && depResolved && arrResolved && key !== lastEstimRef.current) {
        lastEstimRef.current = key
        logFunnel('hero_widget_price_shown', { prix: prixFinal })
        /* Ce qui part en statistique n'est pas l'adresse tapée : seulement la
           zone tarifaire reconnue et la commune. Le numéro et la rue ne
           servent à aucune mesure et c'est eux qui rendent la ligne
           identifiante. `key` ci-dessus garde les libellés complets, mais il
           ne quitte jamais le navigateur : il ne sert qu'à ne pas enregistrer
           deux fois la même estimation. */
        const zDep = detectZone(bcDepart.cp ?? '', zonesProp, bcDepart.label)
        const zArr = detectZone(bcArrivee.cp ?? '', zonesProp, bcArrivee.label)
        const org = lireOrigine()
        /* Le dernier prix vu, joint au clic « Appeler » / WhatsApp s'il suit (contact-clic.ts). */
        memoriserEstimation({ depart: lieuPourStatistique(dep, bcDepart.cp, zDep?.code), arrivee: lieuPourStatistique(arr, bcArrivee.cp, zArr?.code), vehicule: vh, prix: prixFinal })
        fetch('/api/estimations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            adresse_depart:  lieuPourStatistique(dep, bcDepart.cp, zDep?.code),
            adresse_arrivee: lieuPourStatistique(arr, bcArrivee.cp, zArr?.code),
            vehicule:        vh,
            prix:            prixFinal,
            source:          'vitrine',
            /* Le détail demandé par l'exploitant le 2026-11-09. Il part dans
               des champs distincts : les deux lignes ci-dessus restent
               généralisées et restent la source des agrégats. */
            adresse_depart_saisie:  dep,
            adresse_arrivee_saisie: arr,
            page:         typeof window !== 'undefined' ? window.location.pathname : null,
            referent:     org.referent,
            utm_source:   org.utm_source,
            utm_campaign: org.utm_campaign,
            gclid:        org.gclid,
          }),
        }).catch(() => {})
      }
    }, 900)
    return () => { if (autoEstTimer.current) clearTimeout(autoEstTimer.current) }
  // `bcEtapeAddr.label` fait partie des déclencheurs : sans lui, une adresse
  // d'étape tapée au clavier sans choisir de suggestion laissait le prix figé
  // sur le trajet sans étape.
  // La position (cp, lat) des deux adresses aussi : quand le libellé de la
  // suggestion est gardé (libelleChoisi), il ne change plus à l'arrivée des
  // détails Google, et sans ces deux champs le prix restait calculé sur
  // l'adresse encore incomplète — estimation jamais enregistrée (2026-11-29).
  //
  // La ligne ci-dessous doit rester COLLÉE au tableau : placée plus haut, elle
  // visait une ligne de commentaire et ne protégeait rien — l'avertissement
  // passait quand même, et la directive elle-même était signalée inutile.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bcDepart.label, bcDepart.cp, bcDepart.lat, bcArrivee.label, bcArrivee.cp, bcArrivee.lat, bcPax, bcTime, bcEtape, bcEtapeAddr.label, bcEtapeAddr.cp, bcEtapeAddr.lat])

  /* ── Estimation devis — même logique que le widget ──────────────────────
     LE PRIX EST RANGÉ AVEC LE TRAJET QU'IL CHIFFRE, pas tout seul.

     Avant, l'effet remettait le prix à `null` DANS SON CORPS dès que les
     adresses redevenaient trop courtes. Deux ennuis :
       · un `setState` synchrone dans un effet fait rendre la page deux fois
         de suite — React le signale comme une erreur ;
       · surtout, le prix et le trajet pouvaient se désaccorder. Le calcul est
         asynchrone : pendant les ~600 ms d'attente puis l'aller-retour réseau,
         le client peut changer sa destination. Le montant affiché était alors
         celui du trajet PRÉCÉDENT, sans que rien ne le signale.

     Désormais le prix est conservé AVEC l'empreinte du trajet qui l'a produit.
     Au rendu, il ne s'affiche que si cette empreinte correspond encore à ce
     qui est saisi. Un prix périmé ne peut donc plus apparaître : la page
     repasse à « pas de prix » toute seule, sans qu'aucun effet n'ait besoin
     de l'effacer. */
  const empreinteDevis = JSON.stringify([
    devisOrig.label, devisOrig.cp, devisOrig.lat, desisDest.label, desisDest.cp, desisDest.lat,
    pax, form.date, form.time, suppls, etapeOpen, devisEtape.label, devisEtape.cp, devisEtape.lat,
  ])
  const devisPrix = devisPrixCalcule?.empreinte === empreinteDevis ? devisPrixCalcule.prix : null

  useEffect(() => {
    const dep = devisOrig.label.trim()
    const arr = desisDest.label.trim()
    /* Plus de `setDevisPrix(null)` ici : le rendu s'en charge, puisque
       l'empreinte ne correspond plus. */
    if (dep.length < 3 || arr.length < 3) return
    if (devisEstTimer.current) clearTimeout(devisEstTimer.current)
    devisEstTimer.current = setTimeout(async () => {
      const result = await estimerAvecEtapes(
        devisOrig, etapeOpen ? [devisEtape] : [], desisDest, pax, form.date, form.time,
      )
      /* Sans prix de base, pas de prix de devis non plus : les options ne
         s'ajoutent pas a un montant inconnu. L'ecran 3 du formulaire sait
         deja se presenter sans prix. */
      if (!result) return
      const suppTotal = Object.values(suppls).reduce((a, b) => a + b, 0)
      setDevisPrixCalcule({ empreinte: empreinteDevis, prix: Math.round(result.prix + suppTotal) })
    }, 600)
    return () => { if (devisEstTimer.current) clearTimeout(devisEstTimer.current) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empreinteDevis])

  /* ── Parallax souris hero ───────────────────────────────── */
  useEffect(() => {
    const hero = document.getElementById('hero')
    if (!hero) return
    const orb1 = hero.querySelector<HTMLElement>('.orb-1')
    const orb2 = hero.querySelector<HTMLElement>('.orb-2')
    const orb3 = hero.querySelector<HTMLElement>('.orb-3')
    const rings = hero.querySelector<HTMLElement>('.hero-rings')
    const onMove = (e: MouseEvent) => {
      const cx = window.innerWidth / 2
      const cy = window.innerHeight / 2
      const dx = (e.clientX - cx) / cx
      const dy = (e.clientY - cy) / cy
      if (orb1)  orb1.style.transform  = `translate(${dx * -28}px, ${dy * -20}px) scale(1.12)`
      if (orb2)  orb2.style.transform  = `translate(${dx *  22}px, ${dy *  18}px)`
      if (orb3)  orb3.style.transform  = `translate(${dx * -14}px, ${dy *  10}px) scale(1.09)`
      if (rings) rings.style.transform = `translateY(-52%) rotate(${dx * 4}deg)`
    }
    hero.addEventListener('mousemove', onMove)
    return () => hero.removeEventListener('mousemove', onMove)
  }, [])


  /* ── 3D tilt ─────────────────────────────────────────────── */
  useEffect(() => {
    document.querySelectorAll<HTMLElement>('.tilt-card').forEach(card => {
      const onMove = (e: MouseEvent) => {
        const r = card.getBoundingClientRect()
        const x = (e.clientX - r.left) / r.width  - 0.5
        const y = (e.clientY - r.top)  / r.height - 0.5
        card.style.transform = `perspective(800px) rotateY(${x*10}deg) rotateX(${-y*7}deg) translateZ(6px)`
        card.style.transition = 'transform 0.05s'
      }
      const onLeave = () => {
        card.style.transform = ''
        card.style.transition = 'transform 0.5s ease, border-color 0.25s, box-shadow 0.25s'
      }
      card.addEventListener('mousemove', onMove)
      card.addEventListener('mouseleave', onLeave)
    })
  }, [])

  /* ── helpers ─────────────────────────────────────────────── */
  const scrollTo = (id: string) => {
    document.querySelector(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  // Source unique pour le calcul de prix — utilisée par le widget ET le devis
  /**
   * Le prix d'un trajet pour UN vehicule donne.
   *
   * `cleChoisie` permet de chiffrer plusieurs vehicules sur le meme trajet —
   * c'est ce qui permet de montrer Berline et Premium cote a cote. Sans elle,
   * le vehicule etait deduit du nombre de passagers, et la Premium n'etait
   * jamais proposee en dessous de 4 personnes.
   */
  /* Le depart est-il dans une zone desservie ?
     On ne repond QUE si l'adresse porte deja ses coordonnees, c'est-a-dire
     si elle a ete CHOISIE dans la liste. Une premiere version geocodait a
     chaque lettre : « C », « Cr », « Cre » ne rendent aucun code postal, la
     reponse etait donc « hors zone », et le message clignotait « nous ne
     venons pas chez vous » pendant que le visiteur ecrivait. Pire que le
     silence qu'on voulait supprimer. Trouve en cherchant a refuter le
     message, pas en le relisant.
     Consequence voulue : cet affichage ne declenche AUCUN appel reseau. */
  const bcDepartDesservi = useMemo<boolean | null>(() => {
    const a = bcDepart
    const resolue = a.cp != null || a.lat != null
    if (!a.label || a.label.trim().length < 3 || !resolue) return null
    return !!detectZone(a.cp ?? '', zonesProp, a.label)
  }, [bcDepart, zonesProp])

  async function estimerPrixBase(dep: BcAddr, arr: BcAddr, paxN: number, date: string, time: string, cleChoisie?: string): Promise<{ prix: number; isKm: boolean } | null> {
    const vg = cleChoisie ? vehiculeParCle(cleChoisie) : vehiculeParDefaut(paxN)
    /* Hors gamme : on ne chiffre pas. La version precedente passait
       `vg?.cle ?? 'berline'` au moteur — un groupe hors gamme se voyait
       annoncer un prix de BERLINE. Le defaut n'etait pas atteignable (la
       gamme couvre 1 a 8 passagers), mais il attendait son heure. */
    if (!vg) return null
    const tarif = bcTarifs.find(t => t.vehicule === vg.nomTarif)

    const realDate = date ? `${date}T${time || '09:00'}` : ''

    if (tarif && dep.label && arr.label) {
      const [depGc, arrGc] = await Promise.all([resoudreAdresse(dep), resoudreAdresse(arr)])
      const zoneDep = detectZone(depGc.cp ?? '', zonesProp, depGc.label)
      const zoneArr = detectZone(arrGc.cp ?? '', zonesProp, arrGc.label)

      if (zoneDep && zoneArr) {
        const px  = calculerPrix(zoneDep.id, zoneArr.id, vg.cle, realDate, grilleProp, tarifsProp, zonesProp, paramsProp)
        if (px !== null) return { prix: Math.round(px), isKm: false }
      }

      if (depGc.lat && depGc.lng && arrGc.lat && arrGc.lng) {
        const distKm = await fetchGoogleDist(depGc, arrGc)
        if (distKm !== null) {
          const px = calculerPrixKm(distKm, vg.cle, realDate, tarifsProp, paramsProp)
          if (px !== null) return { prix: Math.round(px), isKm: true }
        }
      }
    }

    /* Ni la grille ni Google n'ont pu chiffrer ce trajet. On ne donne donc
       pas de prix. La version precedente en inventait un depuis une table
       en dur, et le client pouvait payer ce montant : c'est l'origine du
       120 EUR forfaitaire du grand van. */
    return null
  }

  async function bcEstimate(cle?: string): Promise<{ prix: number; isKm: boolean } | null> {
    return estimerPrixBase(bcDepart, bcArrivee, bcPax, bcDate, bcTime, cle)
  }

  /**
   * Prix d'un trajet comportant une ou plusieurs étapes.
   *
   * On mesure le trajet direct et chaque tronçon par la route, puis on laisse
   * calcPrix.ts appliquer la règle (détour + frais par étape). Le tarif d'une
   * étape n'est défini qu'à cet endroit-là, jamais ici.
   */
  async function estimerAvecEtapes(
    dep: BcAddr, etapes: BcAddr[], arr: BcAddr, paxN: number, date: string, time: string,
    cleChoisie?: string,
  ): Promise<{ prix: number; isKm: boolean } | null> {
    const retenues = etapes.filter(e => e.label.trim().length >= 3)
    if (retenues.length === 0) return estimerPrixBase(dep, arr, paxN, date, time, cleChoisie)

    const direct   = await estimerPrixBase(dep, arr, paxN, date, time, cleChoisie)
    /* Sans prix de trajet direct, il n'y a rien a majorer : on ne chiffre pas
       une etape sur un trajet qu'on n'a pas su chiffrer. */
    if (!direct) return null
    const realDate = date ? `${date}T${time || '09:00'}` : ''
    const vg       = cleChoisie ? vehiculeParCle(cleChoisie) : vehiculeParDefaut(paxN)
    if (!vg) return null
    const cle      = vg.cle

    const points = await Promise.all([dep, ...retenues, arr].map(resoudreAdresse))
    const troncons = await Promise.all(
      points.slice(0, -1).map((p, i) => fetchGoogleDist(p, points[i + 1])),
    )
    const distDirecte = await fetchGoogleDist(points[0], points[points.length - 1])

    // Une distance manquante rend le détour immesurable : on facture alors le
    // trajet direct plus les frais d'étape, jamais moins que sans étape.
    if (distDirecte === null || troncons.some(d => d === null)) {
      return {
        prix: calculerPrixEtapes(direct.prix, 0, retenues.map(() => 0).concat(0), cle, realDate, bcTarifs, paramsProp),
        isKm: direct.isKm,
      }
    }

    return {
      prix: calculerPrixEtapes(direct.prix, distDirecte, troncons as number[], cle, realDate, bcTarifs, paramsProp),
      isKm: direct.isKm,
    }
  }

  // Construit l'URL /reserver avec toutes les infos déjà saisies, pour que
  // le parcours direct (paiement) et le parcours rappel partagent la même
  // logique de pré-remplissage — pas de seconde implémentation qui diverge.
  function buildReserverUrl() {
    const params = new URLSearchParams()
    if (form.origin)  params.set('depart',  form.origin)
    if (form.dest)    params.set('arrivee', form.dest)
    // L'arrêt suit jusqu'au paiement, sinon le client paierait le trajet direct.
    if (etapeOpen && devisEtape.label.trim()) params.set('etape', devisEtape.label.trim())
    if (form.date)    params.set('date',    form.date)
    if (form.time)    params.set('time',    form.time)
    params.set('pax',   String(pax))
    if (form.nom)     params.set('nom',     form.nom)
    if (form.tel)     params.set('tel',     form.tel)
    if (form.email)   params.set('email',   form.email)
    // Reporter gclid/UTM de la page d'atterrissage vers /reserver,
    // sinon l'origine publicitaire du clic est perdue avant paiement.
    const currentParams = new URLSearchParams(window.location.search)
    for (const key of ['gclid','utm_source','utm_campaign','utm_content','utm_medium']) {
      const v = currentParams.get(key)
      if (v) params.set(key, v)
    }
    return '/reserver?' + params.toString()
  }

  // Chemin direct : paiement immédiat, sans passer par la demande de rappel.
  function goToReserver() {
    logFunnel('devis_cta_payer_click', { pax, price: devisPrix })
    router.push(buildReserverUrl())
  }

  async function submitDevis() {
    logFunnel('devis_cta_rappel_click', { pax, price: devisPrix })
    if (!form.nom.trim() || !form.tel.trim() || !form.email.trim()) {
      setSubmitErr('Veuillez renseigner votre nom, téléphone et e-mail.')
      logFunnel('devis_rappel_validation_error')
      return
    }
    setSubmitErr('')
    setSubmitting(true)
    const v       = getVehicle(pax)
    /* Le prix accompagne la demande : il est desormais juste — Van 7 places
       + 20 EUR — et sert de point de depart au devis que l'exploitant
       prepare. Il valait 120 EUR jusqu'au 2026-11-03, une valeur inventee
       qu'il aurait pu reprendre telle quelle. */
    const price   = devisPrix
    const ref     = 'OW-' + Date.now().toString(36).toUpperCase()
    // La table `devis` n'a pas de colonne pour les étapes : l'adresse voyage
    // avec les suppléments, pour que l'admin la voie dans la demande.
    const etapeSaisie = etapeOpen ? devisEtape.label.trim() : ''
    const supList = [...Object.keys(suppls), ...(etapeSaisie ? [`Étape : ${etapeSaisie}`] : [])]

    try {
      await soumettreDevis({
        nom:         form.nom,
        tel:         form.tel,
        email:       form.email,
        societe:     form.societe || null,
        origin:      form.origin,
        destination: form.dest,
        date_course: form.date || null,
        heure:       form.time || null,
        pax,
        vehicle:     v.name,
        price:       price ?? null,
        supplements: supList.length ? supList : null,
        dest_type:   form.destType,
      })
      fbContact()
      fbLead({ value: price ?? undefined, currency: 'EUR', content_category: 'VTC' })
      gtagEvent('generate_lead', { value: price ?? undefined, currency: 'EUR' })
      logFunnel('devis_rappel_submitted', { price })
      setReserverUrl(buildReserverUrl())
      setConfirmRef(ref)
      setStep(4)
      setSubmitted(true)
    } catch {
      setSubmitErr('Erreur lors de l\'envoi. Réessayez ou contactez-nous par WhatsApp.')
      logFunnel('devis_rappel_submit_error')
    } finally {
      setSubmitting(false)
    }
  }

  function resetDevis() {
    setStep(1); setSubmitted(false); setConfirmRef('')
    setForm({ origin:'', dest:'', date:'', time:'09:00', destType:'addr', dateRetour:'', heureRetour:'09:00', nom:'', tel:'', email:'', societe:'' })
    /* Vider les adresses suffirait : l'empreinte ne correspondrait plus et le
       prix disparaîtrait de lui-même. On jette quand même la valeur gardée,
       pour ne rien laisser traîner d'un devis terminé. */
    setDevisOrig({ label: '' }); setDesisDest({ label: '' }); setDevisPrixCalcule(null)
    setPaxN(1); setSuppls({}); setEtapeOpen(false); setAllerRetour(false)
  }


  /* Descendre jusqu'au formulaire de devis.
     Un seul `scrollIntoView` ne suffit pas : la page fait 13 135 px et son
     contenu se charge au fur et a mesure de la descente, si bien que la
     position visee est perimee avant d'etre atteinte. Mesure sur la
     previsualisation : le clic partait de 2 739 px, s'arretait a 3 604, et
     laissait #devis 6 376 px plus bas. Le defilement manuel depuis le haut
     de la page echouait pareillement.
     On recale donc jusqu'a quatre fois, a 220 ms d'intervalle, et on
     s'arrete des que la section est en haut de l'ecran. Le compteur borne
     la boucle : elle ne peut pas tourner indefiniment si la page continue
     de bouger. */
  function allerAuDevis() {
    let essais = 0
    const viser = () => {
      const el = document.getElementById('devis')
      if (!el) return
      const haut = el.getBoundingClientRect().top
      if (Math.abs(haut) < 80 || essais >= 4) return
      essais++
      window.scrollBy({ top: haut, behavior: 'auto' })
      setTimeout(viser, 220)
    }
    viser()
  }

  const currentEst = devisPrix

  /* Le prix du 8 places montré au client : estimation, ou prix que
     l'exploitant a fixé lui-même sur ce trajet ?
     La différence n'est pas cosmétique. « À partir de » annonce qu'on peut
     revenir avec un autre chiffre ; « prix ferme » engage. Dire « ferme »
     sur un montant calculé serait une promesse qu'Owise n'a pas faite.
     Le calcul se fait ici, dans le rendu, à partir des zones reconnues sans
     appel réseau : on ne touche pas au chemin asynchrone qui établit le prix,
     et une erreur ici ne peut donc pas fausser un montant. */
  const grandVanFerme = (() => {
    const zD = detectZone(devisOrig.cp ?? '', zonesProp, devisOrig.label)
    const zA = detectZone(desisDest.cp ?? '', zonesProp, desisDest.label)
    if (!zD || !zA) return false
    return prixFixePour(zD.id, zA.id, 'grand_van', grilleProp) != null
  })()

  const currentVeh = getVehicle(pax)
  /* On passe par la CLE du vehicule, pas par son nom affiche. La version
     precedente faisait `NOM_VERS_CLE[currentVeh.name]` sur une table qui
     connaissait « Grand Van » quand le reste du projet disait « Grand Van
     8 places » : la cle etait introuvable, le `?? 'berline'` s'appliquait, et
     a 8 passagers le client lisait un prix de BERLINE. */
  /* Pas de vehicule pour ce nombre de passagers → pas de badge, plutot qu'un
     prix de berline presente comme celui d'un autre vehicule. */
  const cleCourante    = vehiculeParDefaut(pax)?.cle
  const currentVehPrix = cleCourante ? prixAppel[cleCourante] : undefined

  /* ── JSX ─────────────────────────────────────────────────── */
  return (
    <div className={palette === 'a' ? 'vt vt-palette-a' : 'vt'}>
      {/* custom cursor */}
      <div className="cursor" ref={cursorRef} />
      <div className="cursor-ring" ref={ringRef} />

      {/* ── Exit intent popup ────────────────────────────────── */}
      {exitVisible && (
        <div style={{
          position:'fixed',inset:0,zIndex:9000,
          background:'rgba(var(--nuit-rvb),0.75)',backdropFilter:'blur(8px)',
          display:'flex',alignItems:'center',justifyContent:'center',
          padding:'20px',
          animation:'fadeIn .3s ease',
        }} onClick={()=>setExitVisible(false)}>
          <div onClick={e=>e.stopPropagation()} style={{
            background:'var(--nuit-modale)',border:'1px solid rgba(var(--or-rvb),0.2)',
            borderRadius:20,padding:'40px 36px',maxWidth:440,width:'100%',
            boxShadow:'0 40px 100px rgba(var(--ombre-rvb),0.6)',
            position:'relative',textAlign:'center',
          }}>
            <button onClick={()=>setExitVisible(false)} style={{
              position:'absolute',top:14,right:14,width:28,height:28,
              borderRadius:8,background:'rgba(var(--sur-fonce-rvb),0.06)',border:'none',
              color:'rgba(var(--ivoire-rvb),0.5)',cursor:'pointer',fontSize:16,
              display:'flex',alignItems:'center',justifyContent:'center',
            }}>✕</button>

            {/* Badge */}
            <div style={{
              display:'inline-flex',alignItems:'center',gap:6,
              background:'rgba(var(--or-rvb),0.1)',border:'1px solid rgba(var(--or-rvb),0.25)',
              borderRadius:20,padding:'5px 14px',fontSize:12,color:'var(--gold)',
              letterSpacing:'.1em',textTransform:'uppercase',marginBottom:20,
            }}>
              <span style={{width:5,height:5,borderRadius:'50%',background:'var(--gold)',flexShrink:0}}/>
              Offre exclusive
            </div>

            <h3 style={{
              fontFamily:"'Cormorant Garamond',serif",fontSize:32,fontWeight:500,
              color:'var(--ivoire)',lineHeight:1.1,marginBottom:12,
            }}>
              Avant de partir…
            </h3>
            <p style={{fontSize:13,color:'rgba(var(--ivoire-rvb),0.6)',lineHeight:1.7,marginBottom:28}}>
              Obtenez votre tarif en 30 secondes.<br/>
              Notre équipe vous répond <strong style={{color:'var(--ivoire)'}}>immédiatement sur WhatsApp</strong> pour tout trajet Paris · IDF · Oise.
            </p>

            {/* CTA WhatsApp */}
            <a
              href="https://wa.me/33619106356?text=Bonjour%2C%20je%20souhaite%20un%20devis%20pour%20un%20chauffeur%20priv%C3%A9"
              target="_blank" rel="noopener"
              onClick={()=>setExitVisible(false)}
              style={{
                display:'flex',alignItems:'center',justifyContent:'center',gap:10,
                background:'var(--marque-whatsapp)',color:'var(--sur-marque)',borderRadius:12,
                padding:'14px 24px',fontSize:14,fontWeight:700,
                textDecoration:'none',marginBottom:12,
                transition:'transform .15s,box-shadow .15s',
              }}
              onMouseEnter={e=>{e.currentTarget.style.transform='translateY(-2px)';e.currentTarget.style.boxShadow='0 8px 24px rgba(var(--marque-whatsapp-rvb),0.35)'}}
              onMouseLeave={e=>{e.currentTarget.style.transform='';e.currentTarget.style.boxShadow=''}}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.126.556 4.118 1.524 5.847L.053 23.693a.5.5 0 00.612.67l5.988-1.568A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.6a9.6 9.6 0 01-4.975-1.381l-.354-.21-3.684.964.984-3.59-.23-.37A9.6 9.6 0 1112 21.6z"/></svg>
              Demander un devis sur WhatsApp
            </a>

            {/* Ou réserver directement */}
            <button
              onClick={()=>{ setExitVisible(false); document.querySelector('.hero-booking-wrap')?.scrollIntoView({behavior:'smooth'}) }}
              style={{
                background:'none',border:'1px solid rgba(var(--or-rvb),0.2)',
                borderRadius:10,padding:'11px 20px',color:'rgba(var(--ivoire-rvb),0.6)',
                fontSize:12,cursor:'pointer',width:'100%',
                transition:'border-color .15s,color .15s',
              }}
              onMouseEnter={e=>{e.currentTarget.style.borderColor='rgba(var(--or-rvb),0.5)';e.currentTarget.style.color='var(--gold)'}}
              onMouseLeave={e=>{e.currentTarget.style.borderColor='rgba(var(--or-rvb),0.2)';e.currentTarget.style.color='rgba(var(--ivoire-rvb),0.6)'}}
            >
              Voir les tarifs →
            </button>

            <p style={{fontSize:12,color:'rgba(var(--ivoire-rvb),0.25)',marginTop:16,letterSpacing:'.04em'}}>
              Disponible 24h/24 · Tarif fixe garanti · Sans engagement
            </p>
          </div>
        </div>
      )}

      {/* scroll progress */}
      {/* LA BARRE DE PROGRESSION DE LECTURE A ETE RETIREE.
          Elle etait rendue ici depuis le debut, avec un identifiant et un
          degrade dore, mais RIEN n'a jamais pose sa largeur : mesuree en
          production le 2026-11-16, elle faisait 0 px de large en haut de
          page comme apres 6 845 px de defilement — tout en faisant tourner
          une animation infinie (`shimmerBtn`) sur les 40 pages de la
          vitrine. Un element qui n'affiche rien et qui coute a chaque
          image.
          Pour la remettre : rendre ce div et poser sa largeur dans le
          `onScroll` deja present plus haut dans ce fichier. */}

      {/* mobile menu
          `inert` tant qu'il est fermé : sans lui, ses six liens, son bouton
          « Espace client » et ses trois liens sociaux restent dans l'ordre
          de tabulation alors que le menu est à `opacity:0`. Mesuré à
          l'étape 120 : 40 arrêts du clavier dans le vide, sur les quatre
          gabarits, y compris sur ordinateur où le menu n'existe pas.
          `inert` et non `aria-hidden` : `aria-hidden` sur un conteneur qui
          garde des éléments focalisables est une faute — le lecteur
          d'écran les tait, mais le clavier continue de s'y arrêter. */}
      <div className={`mobile-menu${menuOpen ? ' open' : ''}`} inert={!menuOpen}>
        <div className="mm-links">
          {['#vehicules','#tarifs','#comment','#zones','#faq','#contact'].map((h,i) => (
            <a key={i} href={h} className="mm-link" onClick={()=>setMenuOpen(false)}>
              {h==='#vehicules'?'Véhicules':h==='#tarifs'?'Tarifs':h==='#comment'?'Comment ça marche':h==='#zones'?'Zones':h==='#faq'?'FAQ':'Contact'}
            </a>
          ))}
        </div>
        {/* Le menu mobile porte le MÊME lien : Search Console mesure plus
            d'impressions sur téléphone que sur ordinateur sur les requêtes
            villes, et un lien posé seulement dans la barre de bureau serait
            invisible pour la majorité des visiteurs. */}
        {/* MÊME LIBELLÉ QUE LA BARRE DE BUREAU. Ce lien disait « Chauffeur
            à l'heure » quand la barre, elle, n'en portait aucun ; en lui
            en donnant un le 2026-11-13, deux noms se sont retrouvés sur une
            seule page. On garde « Mise à disposition » : c'est le titre de
            la page, le terme du métier, et surtout celui que les gens
            tapent — cette page est née d'une mesure Search Console sur
            « mise à disposition chauffeur ». */}
        <Link href="/mise-a-disposition" className="mm-link" onClick={()=>setMenuOpen(false)}>Mise à disposition</Link>
        {/* Même raison que la barre de bureau, et même libellé : deux noms pour
            une même page s'étaient déjà produits ici le 2026-11-13. */}
        <Link href="/autocar" className="mm-link mm-link-phare" onClick={()=>setMenuOpen(false)}>Autocar (groupes)</Link>
        <Link href={lienAnglais} className="mm-link" lang="en" hrefLang="en" prefetch={false} onClick={()=>setMenuOpen(false)}>English</Link>
        {/* RÉSERVER — IL N'Y AVAIT AUCUN CHEMIN.
            Mesuré le 2026-11-15 : ce menu portait douze entrées, et pas une
            seule ne menait à `/reserver`. Le bouton « Obtenir un devis » de
            la barre de bureau est masqué sous 1050 px (`.nav-cta`), et le
            premier lien vers la réservation dans le corps de la page est à
            3 549 px. Sur téléphone — la majorité des visiteurs — le tunnel
            qui encaisse n'était atteignable par aucun geste depuis le menu.
            Posé juste avant « Espace client », en bas de liste, là où le
            pouce arrive. */}
        <Link href="/reserver" className="mm-link" onClick={()=>setMenuOpen(false)}>Réserver</Link>
        <Link href="/espace-client" className="mm-cta" onClick={()=>setMenuOpen(false)}>Espace client</Link>
        <div className="mm-sub">Chauffeur privé · Paris & Oise</div>
        <div style={{display:'flex',gap:12,marginTop:28}}>
          <a href="https://www.facebook.com/Owise.vtc" className="fs-link" style={{width:44,height:44,borderRadius:12}} target="_blank" rel="noopener" aria-label="Facebook">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z"/></svg>
          </a>
          <a href="https://www.tiktok.com/@owise857" className="fs-link" style={{width:44,height:44,borderRadius:12}} target="_blank" rel="noopener" aria-label="TikTok">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.79 1.53V6.77a4.85 4.85 0 01-1.02-.08z"/></svg>
          </a>
          <a href="https://wa.me/33619106356" className="fs-link fs-wa" style={{width:44,height:44,borderRadius:12}} target="_blank" rel="noopener" aria-label="WhatsApp">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.126.556 4.118 1.524 5.847L.053 23.693a.5.5 0 00.612.67l5.988-1.568A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.6a9.6 9.6 0 01-4.975-1.381l-.354-.21-3.684.964.984-3.59-.23-.37A9.6 9.6 0 1112 21.6z"/></svg>
          </a>
        </div>
      </div>

      {/* Call float */}
      <div className={`call-float${showFloating?' show':''}${devisVisible?' sur-formulaire':''}`} inert={flottantsInertes}>
        <a href="tel:+33619106356" className="call-btn" aria-label="Appeler Owise">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.362 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.338 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>
          <span className="fb-txt">Appeler</span>
        </a>
      </div>

      {/* WhatsApp float */}
      <div className={`wa-float${showFloating?' show':''}${devisVisible?' sur-formulaire':''}`} inert={flottantsInertes}>
        <a href="https://wa.me/33619106356" className="wa-btn" target="_blank" rel="noopener" aria-label="WhatsApp" style={{position:'relative'}}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.126.556 4.118 1.524 5.847L.053 23.693a.5.5 0 00.612.67l5.988-1.568A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.6a9.6 9.6 0 01-4.975-1.381l-.354-.21-3.684.964.984-3.59-.23-.37A9.6 9.6 0 1112 21.6z"/></svg>
          <span className="fb-txt">WhatsApp</span>
          <span className="wa-pulse" />
        </a>
      </div>

      {/* Floating CTA */}
      <div className={`float-cta${showFloating?' show':''}${devisVisible?' sur-formulaire':''}`} inert={flottantsInertes}>
        {/* « RÉSERVER MAINTENANT » MÈNE À LA RÉSERVATION.
            Ce bouton — le plus visible des 40 pages, flottant et toujours
            à portée du pouce — pointait sur `#devis` : il faisait défiler
            jusqu'au formulaire de DEVIS. Le libellé promettait une chose,
            le lien en faisait une autre. Mesuré le 2026-11-15, en même
            temps que l'absence de toute entrée « Réserver » dans le menu
            replié : sur téléphone, le tunnel qui encaisse n'était
            atteignable par aucun geste direct.
            Décision de l'exploitant, le 2026-11-15 : il mène à
            `/reserver`. Le formulaire de devis reste accessible par son
            propre lien, et par le lien « Pas encore prêt à réserver ? »
            du tunnel lui-même. */}
        <Link href="/reserver" className="float-cta-btn">
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
          <span className="fb-txt">Réserver maintenant</span>
        </Link>
      </div>

      {/* NAV */}
      <nav className={`${navScrolled ? 'scrolled' : ''}${heroTitle ? ' nav-with-bar' : ''}`}>
        <Link
          href="/"
          className="nav-logo"
          style={{textDecoration:'none'}}
          onClick={e=>{
            // Sur la home, un Link vers "/" ne fait rien (route déjà active) — le clic
            // paraît cassé pour qui a scrollé loin. On remonte en haut à la place.
            if (pathname === '/') { e.preventDefault(); window.scrollTo({top:0, behavior:'smooth'}) }
          }}
        >
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
            <rect width="36" height="36" rx="8" style={{fill:'var(--nuit)'}}/>
            <circle cx="18" cy="18" r="10" style={{stroke:'rgba(var(--sur-fonce-rvb),0.88)'}} strokeWidth="1.8" fill="none"/>
            <path d="M18 8 A10 10 0 0 1 28 18" style={{stroke:'var(--gold)'}} strokeWidth="2.2" strokeLinecap="round" fill="none"/>
            <circle cx="18" cy="18" r="2.2" style={{fill:'var(--gold)'}}/>
          </svg>
          <div className="nav-divider" />
          <div className="nav-name-wrap">
            <span className="nav-name">OWISE</span>
            <span className="nav-sub">Chauffeur privé</span>
          </div>
        </Link>
        <div className="nav-links">
          {/* « Comment ça marche » a quitté cette liste le 2026-11-13 pour
              laisser la place à « Mise à disposition » — voir la note plus
              bas. La section existe toujours, à son ancre `#comment`, et
              reste atteignable en défilant et depuis le menu du téléphone,
              qui n'a aucune contrainte de largeur. */}
          {[['#vehicules','Véhicules'],['#tarifs','Tarifs'],['#zones','Zones'],['#faq','FAQ'],['#contact','Contact']].map(([h,l])=>(
            <a key={h} href={h} className="nav-link" onClick={e=>{e.preventDefault();scrollTo(h)}}>{l}</a>
          ))}
          {/* LE SERVICE A L'HEURE EST DANS LA BARRE, et il a fallu faire de
              la place pour l'y mettre.

              Le 2026-11-13 au matin, une premiere mesure avait conclu :
              « un huitieme lien casse la barre des 1366 px ». C'etait vrai,
              et la conclusion — ne pas l'y mettre — etait fausse. Le soir,
              l'exploitant : « sur les onglets tout en haut, on n'est meme
              pas fait reference, donc on risque pas d'y arriver ». Un
              service que le visiteur ne peut pas trouver ne rapporte rien,
              quelle que soit la largeur de la barre.

              Ce qui a ete fait, plutot que d'ajouter un huitieme lien :
              « Comment ca marche » (17 caracteres, qui menait a une section
              de la MEME page, atteignable en defilant) cede sa place a
              « Mise a disposition », une page a part entiere que rien
              n'annoncait. La barre n'y gagne pas de largeur, elle y gagne
              un service vendable.

              Libelle : surtout pas « A l'heure ». Sur un site de VTC, cela
              se lit « ponctuel », pas « a la duree » — le mot vante la
              ponctualite au lieu de nommer le service.

              Remesurer avec `node mesurer-nav.mjs <base>` apres toute
              modification de cette liste. */}
          <Link href="/mise-a-disposition" className="nav-link">Mise à disposition</Link>
          {/* AUTOCAR — le service existait depuis le 2026-12-01 et AUCUN chemin n'y
              menait : mesuré le 2026-12-06, zéro lien dans tout le site, le mot
              « autocar » absent de l'accueil. L'exploitant lui-même ne le trouvait pas.
              Libellé « Autocar » et non « Groupes » : c'est le mot que les gens
              tapent, et celui du métier. Remesurer avec `node mesurer-nav.mjs <base>`. */}
          {/* Mise en valeur du 2026-12-06. Mesuré avant : ce mot avait
              exactement la taille, le poids et la couleur de « FAQ ».
              Pastille dorée + couleur de la charte plutôt qu'un cadre ou un
              fond : ceux-ci ajoutent de la LARGEUR, or la barre ne tient
              qu'à 15 px près à 1051 px (voir `mesurer-nav.mjs`). */}
          <Link href="/autocar" className="nav-link nav-link-phare">
            <span className="nav-pastille" aria-hidden="true" />
            Autocar
          </Link>
          <Link href="/blog" className="nav-link">Blog</Link>
        </div>
        <div className="nav-r">
          {/* `lang` et `hrefLang` sur « English » : sans eux, un lecteur d'écran
              prononce le mot à la française, et Google ne sait pas que la cible
              change de langue. `prefetch={false}` — lien rarement cliqué. */}
          <Link href={lienAnglais} className="nav-ghost" lang="en" hrefLang="en" prefetch={false}>English</Link>
          <Link href="/espace-client" className="nav-ghost">Espace client</Link>
          <button className="nav-cta" onClick={()=>scrollTo('#devis')}>Obtenir un devis</button>
        </div>
        <button className={`nav-hamburger${menuOpen?' open':''}`} onClick={()=>setMenuOpen(v=>!v)} aria-label="Menu">
          <span/><span/><span/>
        </button>
      </nav>

      {/* HERO */}
      <section className={`hero${heroTitle ? ' hero-with-bar' : ''}`} id="hero">
        <div className="hero-bg">
          <div className="hero-photo-overlay"/>
          <div className="hero-vignette"/>
          <span className="orb orb-1"/>
          <span className="orb orb-2"/>
          <span className="orb orb-3"/>
          <div className="hero-rings">
            <svg width="700" height="700" viewBox="0 0 700 700" fill="none">
              <circle cx="350" cy="350" r="340" style={{stroke:'rgba(var(--decor-bleu-rvb),0.1)'}} strokeWidth="1"/>
              <circle cx="350" cy="350" r="300" style={{stroke:'rgba(var(--decor-turquoise-rvb),0.12)'}} strokeWidth="1" strokeDasharray="5 9"/>
              <circle cx="350" cy="350" r="255" style={{stroke:'rgba(var(--decor-bleu-rvb),0.14)'}} strokeWidth="1.5"/>
              <circle cx="350" cy="350" r="208" style={{stroke:'rgba(var(--decor-violet-rvb),0.1)'}} strokeWidth="1" strokeDasharray="3 7"/>
              <circle cx="350" cy="350" r="160" style={{stroke:'rgba(var(--decor-turquoise-rvb),0.16)'}} strokeWidth="1.5"/>
              <circle cx="350" cy="350" r="110" style={{stroke:'rgba(var(--or-rvb),0.13)'}} strokeWidth="1" strokeDasharray="2 5"/>
              <circle cx="350" cy="350" r="62" style={{stroke:'rgba(var(--or-rvb),0.2)'}} strokeWidth="2"/>
              <circle cx="350" cy="350" r="24" style={{stroke:'rgba(var(--or-rvb),0.26)'}} strokeWidth="1.5"/>
              <line x1="350" y1="6" x2="350" y2="36" style={{stroke:'rgba(var(--decor-turquoise-rvb),0.22)'}} strokeWidth="1.5"/>
              <line x1="350" y1="664" x2="350" y2="694" style={{stroke:'rgba(var(--decor-turquoise-rvb),0.22)'}} strokeWidth="1.5"/>
              <line x1="6" y1="350" x2="36" y2="350" style={{stroke:'rgba(var(--decor-turquoise-rvb),0.22)'}} strokeWidth="1.5"/>
              <line x1="664" y1="350" x2="694" y2="350" style={{stroke:'rgba(var(--decor-turquoise-rvb),0.22)'}} strokeWidth="1.5"/>
              <line x1="100" y1="100" x2="118" y2="118" style={{stroke:'rgba(var(--or-rvb),0.18)'}} strokeWidth="1.2"/>
              <line x1="600" y1="100" x2="582" y2="118" style={{stroke:'rgba(var(--or-rvb),0.18)'}} strokeWidth="1.2"/>
              <line x1="100" y1="600" x2="118" y2="582" style={{stroke:'rgba(var(--or-rvb),0.18)'}} strokeWidth="1.2"/>
              <line x1="600" y1="600" x2="582" y2="582" style={{stroke:'rgba(var(--or-rvb),0.18)'}} strokeWidth="1.2"/>
              {/* Trajet en direct : ligne dorée qui se dessine dès que départ + arrivée
                  sont renseignés, avant même l'affichage du prix — décor stylisé sur le
                  radar existant, pas une carte géographique réelle. */}
              <g className={`hero-route${hasTrajet ? ' active' : ''}`}>
                <circle cx="350" cy="350" r="5" style={{fill:'var(--gold)'}}/>
                <path className="hero-route-path" d="M350 350 C 430 300, 490 230, 540 165" fill="none" style={{stroke:'var(--gold)'}} strokeWidth="1.6" strokeLinecap="round"/>
                <circle className="hero-route-end" cx="540" cy="165" r="5" style={{fill:'var(--gold)'}}/>
              </g>
            </svg>
          </div>
        </div>

        <div className="hero-center">
          <div className="hero-live-badge">
            <span className="live-dot"/>
            Disponible maintenant<span className="hlb-lieu"> · Paris, Île-de-France &amp; Oise</span>
          </div>
          <h1 className="hero-headline">
            {heroTitle ? heroTitle : (
              <>Votre chauffeur privé,<br/>
              <em className="hero-em">où vous le souhaitez.</em></>
            )}
          </h1>
          <div className="hero-booking-wrap">
            <div className="booking-card">
              <div className="bc-header">
                <span className="bc-title">Estimation rapide</span>
                <span className="bc-badge">{bcIsKm && bcPrice !== null ? 'Tarif au km' : 'Tarif fixe garanti'}</span>
              </div>
              <div className="bc-body">
                <div className="route-wrap">
                  <div className="route-connector"/>
                  <div className="binput-row" style={{marginBottom:8}}>
                    <span className="binput-dot s"/>
                    <VtAddressInput className="binput" placeholder="Adresse de départ…" value={bcDepart.label} onSelect={setBcDepart}/>
                  </div>
                  {bcEtape && (
                    <div className="binput-row" style={{marginBottom:8}}>
                      <span className="binput-dot" style={{width:7,height:7,background:'var(--ambre-vif)',border:'none',boxShadow:'0 0 5px rgba(var(--ambre-vif-rvb),0.4)'}}/>
                      <VtAddressInput className="binput" placeholder="Étape intermédiaire…" value={bcEtapeAddr.label} onSelect={setBcEtapeAddr}/>
                    </div>
                  )}
                  <div className="binput-row">
                    <span className="binput-dot e"/>
                    <VtAddressInput className="binput" placeholder="Destination, aéroport, gare…" value={bcArrivee.label} onSelect={setBcArrivee}/>
                  </div>
                </div>
                <button onClick={()=>{setBcEtape(v=>!v);setBcEtapeAddr({label:''})}} style={{display:'inline-flex',alignItems:'center',gap:5,fontSize:12,color:'var(--t2)',cursor:'pointer',background:'none',border:'none',fontFamily:'inherit',padding:'2px 0 6px',transition:'color .15s'}}>
                  <svg width="10" height="10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                  {bcEtape ? "Retirer l'étape" : 'Ajouter une étape'}
                </button>
                <div className="bg2">
                  <div>
                    <span className="bc-label">Date</span>
                    <input className="binput" type="date" value={bcDate} onChange={e=>setBcDate(e.target.value)} style={{padding:'12px 14px'}}/>
                  </div>
                  <div>
                    <span className="bc-label">Heure</span>
                    <input className="binput" type="time" value={bcTime} onChange={e=>setBcTime(e.target.value)} style={{padding:'12px 14px'}}/>
                  </div>
                </div>
                <div>
                  <span className="bc-label" style={{marginBottom:8,display:'block'}}>Passagers</span>
                  <div className="bc-pax-row">
                    {[1,2,3,4,5,6,7,8].map(n=>(
                      <div key={n} className={`bc-pax-btn${bcPax===n?' on':''}`} onClick={()=>setBcPax(n)}>{n}</div>
                    ))}
                  </div>
                </div>
                {bcLoading && (
                  <div style={{display:'flex',alignItems:'center',gap:8,padding:'10px 14px',background:'rgba(var(--or-rvb),0.06)',borderRadius:10,border:'1px solid rgba(var(--or-rvb),0.15)'}}>
                    <svg style={{animation:'spin 1s linear infinite',flexShrink:0,stroke:'var(--gold)'}} width="14" height="14" fill="none" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                    <span style={{fontSize:12,color:'var(--gold)',fontWeight:500}}>Calcul du tarif en cours…</span>
                  </div>
                )}
                {/* LE FIL VIVANT — 2026-12-06.
                    Avant : un seul message, affiché tant que le départ faisait
                    moins de 3 caractères. Dès la troisième lettre il
                    disparaissait et rien ne le remplaçait — mesuré : le
                    visiteur tape, et la carte devient muette jusqu'au prix.
                    Maintenant elle répond à chaque étape, et elle dit aussi
                    ce qui manque quand le prix ne vient pas : neuf fois sur
                    dix, une adresse tapée mais pas choisie dans la liste. */}
                {!bcLoading && bcPrice === null && (() => {
                  const aDepart  = bcDepart.label.trim().length >= 3
                  const aArrivee = bcArrivee.label.trim().length >= 3  /* vrai seulement si CHOISIE */
                  const faites   = (aDepart ? 1 : 0) + (aArrivee ? 1 : 0)
                  const commune  = bcDepart.label.split(',')[0].trim()
                  /* Deux etats seulement, et c'est voulu : un controle du
                     2026-12-06 a montre qu'un troisieme message (« choisissez
                     dans la liste ») etait INATTEIGNABLE. `bcArrivee.label` ne
                     se remplit qu'a la selection ; taper sans choisir equivaut,
                     pour ce composant, a ne rien avoir tape. Le message du
                     50 % nomme donc le geste exact — choisir dans la liste —
                     ce qui couvre les deux situations d'un seul coup. */
                  const texte = !aDepart
                    ? 'Saisissez vos adresses pour voir le prix instantanément'
                    : bcDepartDesservi === true
                      ? `${commune} est dans nos zones desservies — choisissez votre destination dans la liste.`
                      : bcDepartDesservi === false
                        ? `${commune} sort de nos zones habituelles — indiquez la destination, nous chiffrons au kilomètre.`
                        : `Départ depuis ${commune} — choisissez votre destination dans la liste.`
                  return (
                    <div className="bc-fil" aria-live="polite">
                      <div className="bc-fil-jauge"><span style={{ width: `${faites * 50}%` }} /></div>
                      <div className="bc-fil-texte">{texte}</div>
                    </div>
                  )
                })()}
                {/* Le choix du vehicule. Il n'apparait que lorsqu'il y a
                    vraiment un choix — a 5 passagers seul le van convient, a
                    8 c'est un devis. C'est entre 1 et 4 personnes que le
                    client peut arbitrer entre Berline et Premium, et c'est
                    justement la que la Premium n'etait jamais proposee. */}
                {!bcLoading && vehiculesPour(bcPax).filter(v => !v.surDevis).length > 1
                  && Object.keys(bcPrixVeh).length > 1 && (
                  <div style={{display:'flex',flexDirection:'column',gap:6}}>
                    {vehiculesPour(bcPax).filter(v => !v.surDevis).map(v => {
                      const choisi = (bcVeh ?? '') === v.cle
                      const prix = bcPrixVeh[v.cle]
                      return (
                        <button
                          key={v.cle}
                          type="button"
                          aria-pressed={choisi}
                          onClick={() => { setBcVeh(v.cle); if (prix != null) setBcPrice(prix) }}
                          style={{
                            display:'flex', alignItems:'center', gap:10, width:'100%',
                            textAlign:'left', cursor:'pointer', fontFamily:'inherit',
                            padding:'10px 13px', borderRadius:10,
                            background: choisi ? 'rgba(var(--or-rvb),0.10)' : 'transparent',
                            border: choisi ? '1px solid rgba(var(--or-rvb),0.45)'
                                           : '1px solid rgba(var(--contraste-rvb),.12)',
                          }}
                        >
                          <span style={{
                            width:14, height:14, borderRadius:'50%', flexShrink:0,
                            border: choisi ? '4px solid var(--gold)'
                                           : '1px solid rgba(var(--contraste-rvb),.3)',
                          }} />
                          <span style={{flex:1, minWidth:0}}>
                            <span style={{display:'block',fontSize:12.5,fontWeight:600,color:'var(--t1)'}}>{v.nom}</span>
                            <span style={{display:'block',fontSize:12,color:'var(--t2)',marginTop:1}}>
                              {capaciteTexte(v)}{v.cle === 'berline_premium' ? ' · haut de gamme' : ''}
                            </span>
                          </span>
                          <span style={{fontSize:13.5,fontWeight:700,color: choisi ? 'var(--gold)' : 'var(--t1)',whiteSpace:'nowrap'}}>
                            {prix != null ? `${prix} €` : '—'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
                {exigeUnDevis(bcPax) && (
                  <div style={{padding:'14px 16px',borderRadius:10,background:'rgba(var(--or-rvb),0.06)',border:'1px solid rgba(var(--or-rvb),0.18)'}}>
                    <div style={{fontSize:12,letterSpacing:'.16em',textTransform:'uppercase',color:'var(--t2)',marginBottom:3}}>À partir de</div>
                    {bcPrice !== null && (
                      <div style={{fontSize:30,fontWeight:700,color:'var(--gold)',lineHeight:1.1,marginBottom:4}}>
                        {/* Usage français : le montant d'abord, le symbole après,
                            sur la ligne. Il était en exposant AVANT le chiffre
                            (« €59 »), qui est l'usage anglais. */}
                        {bcPrice}<span style={{fontSize:18,marginLeft:3}}>€</span>
                      </div>
                    )}
                    <div style={{fontSize:12,fontWeight:600,color:'var(--t1)',marginBottom:5}}>
                      {vehiculeParDefaut(bcPax)?.nom ?? 'Ce véhicule'} · sous réserve de disponibilité
                    </div>
                    <div style={{fontSize:12,color:'var(--t2)',lineHeight:1.65}}>
                      Ce transfert dépend de la disponibilité de nos partenaires.
                      Laissez-nous vos coordonnées : nous confirmons rapidement avec
                      un tarif ferme.
                    </div>
                  </div>
                )}
                {bcPrice !== null && !exigeUnDevis(bcPax) && (
                  <div className="bc-price show" key={bcPrice}>
                    <div className="bc-price-label">{bcIsKm ? 'Estimation TTC' : 'Tarif fixe TTC'}</div>
                    <div className="bc-price-amount"><span className="chrome-gold-static">{bcPrice}</span><span className="bc-price-cur chrome-gold-static">{' €'}</span></div>
                    <div className="bc-price-sub">{(bcVeh ? vehiculeParCle(bcVeh)?.nom : null) ?? vehiculeParDefaut(bcPax)?.nom ?? getVehicle(bcPax).name} · {bcIsKm ? 'Tarif au km · Prix estimé' : 'Tarif fixe · Prix garanti'}</div>
                  </div>
                )}
                <button className="btn-book" onClick={()=>{
                  /* 8 passagers : pas de reservation en ligne. On reporte ce
                     que le client vient de saisir dans le formulaire de devis
                     de cette meme page — le canal deja surveille, qui alimente
                     /admin/devis — plutot que de l'envoyer sur /reserver, qui
                     ne sait pas traiter 8 passagers et le perdrait. */
                  if (exigeUnDevis(bcPax)) {
                    logFunnel('hero_widget_devis_click', { pax: bcPax })
                    setForm(f => ({ ...f, origin: bcDepart.label, dest: bcArrivee.label,
                                    date: bcDate || f.date, time: bcTime || f.time }))
                    setDevisOrig(bcDepart)
                    setDesisDest(bcArrivee)
                    setPaxN(bcPax)
                    document.getElementById('devis')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    return
                  }
                  logFunnel('hero_widget_confirm_click', { prix: bcPrice })
                  const p = new URLSearchParams()
                  if (bcDepart.label)  p.set('depart',  bcDepart.label)
                  if (bcArrivee.label) p.set('arrivee', bcArrivee.label)
                  // Sans ce report, l'arrêt disparaissait entre l'estimation et
                  // le paiement : le client voyait le prix avec étape et payait
                  // celui du trajet direct.
                  if (bcEtape && bcEtapeAddr.label.trim()) p.set('etape', bcEtapeAddr.label.trim())
                  if (bcDate)    p.set('date',    bcDate)
                  if (bcTime)    p.set('time',    bcTime)
                  p.set('pax', String(bcPax))
                  /* Sans ce report, le client choisissait une Premium sur
                     l'accueil et arrivait sur /reserver avec une Berline. */
                  if (bcVeh) p.set('veh', bcVeh)
                  // Reporter gclid/UTM de la page d'atterrissage vers /reserver,
                  // sinon l'origine publicitaire du clic est perdue avant paiement.
                  const current = new URLSearchParams(window.location.search)
                  for (const key of ['gclid','utm_source','utm_campaign','utm_content','utm_medium']) {
                    const v = current.get(key)
                    if (v) p.set(key, v)
                  }
                  router.push('/reserver?' + p.toString())
                }}>
                  {/* La coche dit « c'est validé » : elle n'accompagne que « Réserver ce trajet », quand le prix est affiché. */}
                  {bcPrice !== null && !exigeUnDevis(bcPax) && <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>}
                  {exigeUnDevis(bcPax) ? 'Demander un devis' : bcPrice !== null ? 'Réserver ce trajet' : 'Voir mon prix'}
                </button>
                <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:14,marginTop:4,flexWrap:'wrap'}}>
                  <span style={{display:'flex',alignItems:'center',gap:4,fontSize:12,color:'var(--t2)'}}>
                    <svg width="10" height="10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                    Paiement sécurisé Stripe
                  </span>
                  <span style={{width:1,height:10,background:'var(--t3)',flexShrink:0}}/>
                  <span style={{fontSize:12,color:'var(--t2)'}}>✓ Chauffeurs certifiés</span>
                  <span style={{width:1,height:10,background:'var(--t3)',flexShrink:0}}/>
                  <span style={{fontSize:12,color:'var(--t2)'}}>✓ {ANNULATION_COURTE}</span>
                </div>
                {bcPrice !== null && (
                  <button onClick={async()=>{
                    setBcLoading(true);setBcPrice(null);
                    const r = await estimerAvecEtapes(bcDepart, bcEtape ? [bcEtapeAddr] : [], bcArrivee, bcPax, bcDate, bcTime);
                    setBcPrice(r?.prix ?? null);setBcIsKm(r?.isKm ?? false);
                    setBcLoading(false);
                  }} style={{fontSize:12,color:'var(--t3)',background:'none',border:'none',cursor:'pointer',textAlign:'center',width:'100%',marginTop:2}}>
                    ↺ Recalculer
                  </button>
                )}
                <button onClick={()=>scrollTo('#devis')} style={{fontSize:12,color:'var(--gold)',background:'none',border:'none',cursor:'pointer',textAlign:'center',width:'100%',marginTop:8,padding:'8px 0',borderTop:'1px solid var(--gold-border)',fontFamily:'inherit'}}>
                  Pas encore prêt à réserver ? Demandez un devis sans engagement →
                </button>
              </div>
            </div>
          </div>{/* /hero-booking-wrap */}
          <div className="hero-trust-bar">
            {['Paris · IDF · Oise','Prix fixe garanti','Disponible 24h/24',ANNULATION_COURTE,'Paiement sécurisé'].map((label,i)=>(
              <Fragment key={label}>
                {i>0 && <div className="htb-sep"/>}
                <div className="htb-item">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4.5 4.5L19 7"/></svg>
                  {label}
                </div>
              </Fragment>
            ))}
          </div>
        </div>{/* /hero-center */}

        <div className="scroll-hint">
          <div className="scroll-line"/>
          <span className="scroll-label">Découvrir</span>
        </div>
      </section>

      {/* CARTE ANIMÉE — « Paris en mouvement »
          Posée juste après le premier écran, et non dedans : le formulaire
          reste le premier objet de la page, sur mobile comme sur ordinateur.
          Allumée le 2026-10-27. Elle a vécu derrière un drapeau de
          prévisualisation et rendait `null` sur le site ; le drapeau est
          retiré, le bloc est rendu comme les autres. Il reste décoratif :
          `aria-hidden`, aucun élément focalisable, et les mêmes villes
          sont listées en texte dans « Nos zones desservies ». */}
      <CarteParisEnMouvement />

      {/* MARQUEE */}
      <div className="marquee-section">
        <div className="marquee-track">
          {[0,1].map(i=>(
            <div key={i} className="marquee-item" aria-hidden={i===1||undefined}>
              Paris <span className="m-dot"/> Aéroport CDG <span className="m-dot"/> Orly <span className="m-dot"/> Beauvais <span className="m-dot"/> Gare du Nord <span className="m-dot"/> Gare de Lyon <span className="m-dot"/> Gare Montparnasse <span className="m-dot"/> Versailles <span className="m-dot"/> Compiègne <span className="m-dot"/> Chantilly <span className="m-dot"/> Senlis <span className="m-dot"/> Roissy <span className="m-dot"/> Saint-Germain-en-Laye <span className="m-dot"/> Opéra <span className="m-dot"/>
            </div>
          ))}
        </div>
      </div>

      {/* STATS */}
      <div className="stats-section">
        <div className="stats-inner">
          {[{t:'100',s:'%',l:'Tarif fixe garanti'},{t:'3',s:'',l:'Aéroports desservis'},{t:String(ATTENTE_OFFERTE_MIN),s:' min',l:'D’attente offerte'},{t:'24',s:'/7',l:'Disponibilité'}].map((st,i)=>(
            <div key={i} className={`stat-item reveal${i>0?' rd'+i:''}`}>
              <span className="stat-num chrome-gold-static" data-target={st.t} data-suffix={st.s}>{st.t}{st.s}</span>
              <span className="stat-lbl">{st.l}</span>
            </div>
          ))}
        </div>
      </div>

      {/* TRUST / SÉCURITÉ */}
      <section className="trust-section">
        <div className="trust-inner">
          <div className="section-header reveal" style={{marginBottom:40}}>
            <div className="section-tag">Sécurité &amp; confiance</div>
            <h2 className="section-title" style={{marginTop:10}}>Voyagez <em>l&apos;esprit tranquille</em></h2>
          </div>
          <div className="trust-grid">
            {TRUST_POINTS.map((t,i)=>(
              <div key={i} className={`trust-card reveal${i>0?' rd'+i:''}`}>
                <div className="trust-card-icon"><TrustIcon name={t.icon} /></div>
                <div>
                  <div className="trust-card-title">{t.title}</div>
                  <div className="trust-card-desc">{t.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SERVICES */}
      <section className="services-section">
        <div className="services-inner">
          <div className="section-header reveal" style={{marginBottom:44}}>
            <div className="section-tag">Nos services</div>
            <h2 className="section-title" style={{marginTop:10}}>Choisissez votre <em>expérience de voyage</em></h2>
          </div>
          <div className="services-grid">
            {SERVICES.map((s,i)=>(
              <div key={i} className={`service-card ${s.cls} reveal${i%2===1?' rd1':i%3===2?' rd2':''}`}>
                <div className="sc-left">
                  <div className="sc-title">{s.title}</div>
                  <div className="sc-desc">{s.desc}</div>
                  <button className="sc-btn" onClick={()=>s.href.startsWith('/')?router.push(s.href):scrollTo(s.href)}>{s.cta} <span className="sc-btn-arrow">→</span></button>
                </div>
                <div className="sc-img" aria-hidden="true">
                  <ServiceIcon name={s.icon} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* VEHICLES */}
      <section className="vehicles-section" id="vehicules">
        <div className="section-header reveal">
          <div className="section-tag">Notre flotte</div>
          <h2 className="section-title">Des véhicules<br/><em className="chrome-gold-slow">à la hauteur de vos exigences</em></h2>
        </div>
        <div className="vehicles-grid">
          {VEH_DISPLAY.map((v,i)=>(
            <div key={i} className={`vehicle-card tilt-card reveal rd${i+1}${v.dark?' vc-dark':''}`} style={v.badge?{borderColor:'rgba(var(--sur-fonce-rvb),0.22)'}:{}}>
              <div className="vc-visual" style={{background:v.bg}}>
                {v.badge && <span className="vc-badge" style={{position:'absolute',top:12,right:12,zIndex:5,color:'rgba(var(--sur-fonce-rvb),0.82)',background:'rgba(var(--sur-fonce-rvb),0.08)',border:'1px solid rgba(var(--sur-fonce-rvb),0.14)',backdropFilter:'blur(4px)'}}>{v.badge}</span>}
                <Image src={v.img} alt={v.alt} fill sizes="(max-width:900px) 50vw, 25vw" style={{objectFit:'contain',objectPosition:'center'}}/>
              </div>
              <div className="vc-name">{v.name}</div>
              <div className="vc-cap">
                <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                {v.cap}
              </div>
              <div className="vc-features">
                {v.feats.map((f,j)=><div key={j} className="vc-feat"><div className="vc-feat-dot"/>{f}</div>)}
              </div>
              {/* Le 8 places n'affiche AUCUN prix, et c'est voulu.
                  Le moteur sait desormais le chiffrer (van 7 places + 20 EUR
                  de forfait, + 0,10 EUR du kilometre), mais la disponibilite
                  depend d'un chauffeur partenaire qu'Owise ne peut pas
                  garantir. Un prix affiche est un engagement ; ecrire
                  « sur demande » a cote d'un chiffre ferme ne l'annule pas,
                  le client retient le chiffre. */}
              {v.devis ? (
                <div className="vc-price" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
                  <span className="vc-amount" style={{ fontSize: 19, fontWeight: 600 }}>Sur devis</span>
                  <button
                    type="button"
                    className="vc-devis-btn"
                    onClick={() => {
                      setPaxN(8)
                      allerAuDevis()
                    }}
                  >
                    Demander un devis
                  </button>
                </div>
              ) : prixAppel[v.cle] != null && (
                <div className="vc-price">
                  <span className="vc-from">dès</span>
                  <span className="vc-amount chrome-gold-static">{prixAppel[v.cle]} €</span>
                  <span className="vc-unit">/ course</span>
                </div>
              )}
            </div>
          ))}
        </div>
        {/* Les textes alternatifs de ces quatre images disent déjà
            « Illustration de la catégorie… », mais rien ne le signalait à
            l'écran. Owise ne possède pas encore de photos de son parc : le
            dire visiblement vaut mieux que de laisser croire le contraire. */}
        <p style={{
          textAlign: 'center', marginTop: 28, fontSize: 12,
          color: 'rgba(var(--t2-rvb),0.85)', letterSpacing: '.02em',
        }}>
          {MENTION_ILLUSTRATION}
          <br />
          À partir de 4 passagers, une berline plus grande est nécessaire : c&apos;est
          ce que couvre la Berline Premium. Au-delà de 7 passagers, le véhicule
          dépend de la disponibilité de nos chauffeurs partenaires — nous
          établissons un devis avant toute réservation.
        </p>
      </section>

      {/* PROCESS */}
      {/* MISE A DISPOSITION — deplacee ici le 2026-11-13.

          ELLE ETAIT ENTRE TARIFS ET ZONES, c'est-a-dire au milieu de la page.
          L'exploitant : « la ou tu as positionne le service, c'est vraiment
          en plein milieu du site, ce n'est pas coherent avec le reste », et
          « tu ne donnes pas envie de faire une simulation ».

          ELLE EST DESORMAIS JUSTE APRES LES VEHICULES. C'est le moment ou le
          visiteur vient de voir les voitures et leur prix au trajet : la
          question « et si j'en ai besoin toute la journee ? » se pose la, pas
          trois sections plus bas.

          ET ELLE ANNONCE UN PRIX. Un bandeau qui decrit un service sans
          chiffre ne declenche rien ; celui-ci porte le prix d'appel, la duree
          minimale et les kilometres compris, tous lus en base. */}
      {/* CETTE SECTION FIXE SON FOND EN SOMBRE : SES TEXTES NE PEUVENT PAS
          UTILISER `--t1` NI `--t2`.

          Régression réelle, livrée le 2026-11-13 et corrigée le même jour.
          Ce corps de page est rendu sous DEUX palettes :
            · l'accueil et /mise-a-disposition portent `vt vt-palette-a`,
              la palette chaude SOMBRE, où `--t1` vaut #F7F2EA — clair ;
            · les 38 pages villes portent `vt` SEUL, la palette CLAIRE, où
              `--t1` vaut #09091A… c'est-à-dire exactement `--nuit`, le fond
              de cette section.

          Résultat sur les 38 pages villes : le titre « Un chauffeur rien que
          pour vous » était écrit en bleu nuit SUR du bleu nuit — contraste
          1,00, purement invisible — et l'accroche au-dessus avec lui.
          Mesuré, puis vu à l'écran : un grand vide sombre.

          `--sur-fonce` et `--sur-fonce-rvb` sont faits pour ça : ils désignent
          « ce qui se pose sur une surface DÉJÀ sombre » et restent clairs dans
          les DEUX palettes (#FFFFFF ici, #F7F2EA là). Contrastes obtenus :
          19,7 et 17,6 pour le titre, 12,5 et 11,3 pour le paragraphe.

          Les cartes à l'intérieur gardent `--t2` : leur fond à elles est
          `--papier`, blanc sur la palette claire. Redéfinir `--t2` pour toute
          la section rendrait leurs libellés illisibles — c'est pourquoi la
          correction vise les textes un par un, et non le jeton. */}
      <section style={{ background:'var(--nuit)', padding:'72px 24px' }}>
        <div className="reveal" style={{ maxWidth:1080, margin:'0 auto' }}>
          <div style={{ textAlign:'center', marginBottom:34 }}>
            {/* `.section-tag` colore son texte ET ses deux filets avec
                `--t2` ; on redéfinit donc le jeton sur ce seul élément,
                une couleur en ligne n'atteindrait pas les pseudo-éléments. */}
            <div className="section-tag"
              style={{ ['--t2' as string]: 'rgba(var(--sur-fonce-rvb),.78)' } as CSSProperties}>
              À l’heure ou à la journée
            </div>
            <h2 style={{
              fontFamily:"var(--font-cormorant), 'Cormorant Garamond', serif",
              fontSize:'clamp(28px, 4.2vw, 44px)', fontWeight:500, lineHeight:1.12,
              margin:'14px 0 12px', color:'var(--sur-fonce)',
            }}>
              Un chauffeur rien que pour vous,<br />le temps qu’il vous faut
            </h2>
            <p style={{ fontSize:16, lineHeight:1.7, color:'rgba(var(--sur-fonce-rvb),.80)', margin:'0 auto', maxWidth:580 }}>
              Une journée de rendez-vous, un tournage, un mariage : le chauffeur
              reste avec vous et vous décidez du programme au fur et à mesure.
            </p>
          </div>

          <div style={{
            display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(190px, 1fr))',
            gap:14, marginBottom:30,
          }}>
            {[
              madDepuis != null
                ? { h:`${formaterMontant(madDepuis)} / h`, d:'Tarif d\u2019appel, Berline' }
                : { h:'Sur devis', d:'Selon le v\u00e9hicule' },
              { h:`${DUREE_MIN_MAD} heures`, d:'Dur\u00e9e minimale' },
              { h:`${KM_PAR_HEURE_MAD} km / h`, d:'Kilom\u00e8tres compris' },
              { h:'Vous d\u00e9cidez', d:'Le programme, au fil de la journ\u00e9e' },
            ].map((c, i) => (
              <div key={i} style={{
                background:'var(--papier)', borderRadius:13, padding:'18px 20px',
                border:'1px solid rgba(var(--contraste-rvb),.08)',
                borderLeft:'3px solid var(--gold)',
              }}>
                <div style={{
                  fontFamily:'var(--font-jetbrains), monospace',
                  fontSize:19, fontWeight:600, color:'var(--gold)', lineHeight:1.15, marginBottom:5,
                }}>{c.h}</div>
                <div style={{ fontSize:12.5, color:'var(--t2)', lineHeight:1.5 }}>{c.d}</div>
              </div>
            ))}
          </div>

          <div style={{ textAlign:'center' }}>
            <Link href="/mise-a-disposition" style={{
              display:'inline-flex', alignItems:'center', justifyContent:'center',
              minHeight:52, padding:'0 34px', borderRadius:9,
              background:'var(--gold)', color:'var(--sur-or)',
              fontSize:15.5, fontWeight:700, textDecoration:'none',
            }}>
              Calculer ma mise à disposition
            </Link>
            {/* Posé sur le fond sombre, comme le titre : voir le commentaire
                en tête de section. */}
            <div style={{ fontSize:13, color:'rgba(var(--sur-fonce-rvb),.72)', marginTop:12 }}>
              Prix affiché immédiatement, sans engagement.
            </div>
          </div>
        </div>
      </section>

      {/* AUTOCAR — groupes.
          Ajouté le 2026-12-06. Le service existait depuis des jours et
          n'était cité QUE par un mot gris dans le menu, identique à « FAQ ».
          Mesuré : dans le pied de page, le même service était écrit en
          12,5 px à 11 724 pixels du haut — treize écrans de descente.
          Un lien ne vend rien ; il fallait un endroit qui dise ce que c'est.

          Placé ICI, et pas ailleurs : la section des véhicules s'arrête à
          8 places, celle du dessus parle d'une journée avec un chauffeur.
          C'est exactement le moment où un visiteur qui vient pour 40
          personnes comprend qu'aucune voiture ne fera l'affaire.

          Les quatre chiffres sont vérifiés dans le code, pas estimés :
          63 places est la capacité du plus grand car (`flotte.ts`),
          500 le maximum chiffré automatiquement (`PASSAGERS_MAX_AUTO`),
          l'Europe a été mesurée le 2026-12-05 (Creil → Barcelone chiffré),
          et l'estimation s'affiche immédiatement dans le formulaire.
          Aucun délai de réponse n'est promis ici : il est indicatif et se
          dit sur la page autocar, à l'endroit où il engage. */}
      <section className="ac-accueil" id="autocar">
        <div className="ac-accueil-inner reveal">
          <div className="ac-accueil-texte">
            <div className="section-tag"
              style={{ ['--t2' as string]: 'rgba(var(--sur-fonce-rvb),.78)' } as CSSProperties}>
              Groupes & autocars
            </div>
            <h2 className="ac-accueil-titre">
              Vous êtes trop nombreux<br />
              <em>pour une voiture.</em>
            </h2>
            <p className="ac-accueil-desc">
              Mariage, séminaire, club, voyage scolaire, sortie en Europe :
              décrivez le trajet, voyez le prix tout de suite, puis recevez
              les offres chiffrées d’autocaristes avec licence.
            </p>

            <div className="ac-accueil-chiffres">
              {[
                { n: '63', u: 'places', d: 'par autocar' },
                { n: '500', u: 'personnes', d: 'chiffrées automatiquement' },
                { n: 'Europe', u: '', d: 'France et au-delà' },
                { n: '2 min', u: '', d: 'pour une estimation' },
              ].map((c, i) => (
                <div key={i} className="ac-accueil-chiffre">
                  <div className="ac-accueil-n">
                    {c.n}{c.u && <span className="ac-accueil-u"> {c.u}</span>}
                  </div>
                  <div className="ac-accueil-l">{c.d}</div>
                </div>
              ))}
            </div>

            <div className="ac-accueil-actions">
              <Link href="/autocar" className="ac-accueil-cta">
                Obtenir mon devis autocar
                <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </Link>
              <Link href="/autocar/comment-ca-marche" className="ac-accueil-lien">
                Comment ça marche →
              </Link>
            </div>
            <p className="ac-accueil-note">
              Gratuit et sans engagement : vous ne vous engagez qu’en acceptant une offre.
            </p>
          </div>

          <div className="ac-accueil-image">
            <IllustrationAutocar />
          </div>
        </div>
      </section>

      <section className="process-section" id="comment">
        <div className="section-header reveal" style={{maxWidth:900,margin:'0 auto 60px'}}>
          <div className="section-tag">Simple & rapide</div>
          <h2 className="section-title">Comment ça marche</h2>
        </div>
        <div className="process-steps">
          {[
            { num:'01', title:'Renseignez votre trajet', desc:"Indiquez votre départ, votre destination et l'heure de prise en charge. Notre estimateur calcule le tarif en quelques secondes.", icon:<svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg> },
            { num:'02', title:'Confirmez la réservation', desc:"Renseignez vos coordonnées et validez. Confirmation immédiate par e-mail avec tous les détails de votre course.", icon:<svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg> },
            { num:'03', title:'Votre chauffeur arrive', desc:"Le jour J, votre chauffeur est ponctuel et vous attend. Tarif fixe, aucune mauvaise surprise en fin de course.", icon:<svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M5 3l14 9-14 9V3z"/></svg> },
          ].map((s,i)=>(
            <div key={i} className={`process-step reveal${i===0?' reveal-left':i===2?' reveal-right':''}${i>0?' rd'+i:''}`}>
              <div className="process-num chrome-gold-static">{s.num}</div>
              <div className="process-icon">{s.icon}</div>
              <div className="process-step-title">{s.title}</div>
              <div className="process-step-desc">{s.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── TARIFS ───────────────────────────────────────────── */}
      <section id="tarifs" style={{ background:'var(--surface)', padding:'80px 24px' }}>
        <div style={{ maxWidth:960, margin:'0 auto' }}>
          {/* Header */}
          <div className="reveal" style={{ textAlign:'center', marginBottom:48 }}>
            <div className="faq-eyebrow" style={{ justifyContent:'center' }}>Tarification</div>
            <h2 style={{
              fontFamily:"'Cormorant Garamond',serif",
              fontSize:'clamp(36px,4vw,58px)',
              fontWeight:500,
              color:'var(--t1)',
              lineHeight:1.1,
              letterSpacing:'-.01em',
              marginBottom:12,
            }}>
              Prix fixe garanti<br/><em style={{ fontStyle:'italic', color:'var(--gold)' }}>zéro surprise à l&apos;arrivée</em>
            </h2>
            <p style={{ fontSize:15, color:'var(--t2)', maxWidth:520, margin:'0 auto' }}>
              Le prix affiché est celui que vous payez. Pas de majoration, pas de frais cachés — quelles que soient les conditions de trafic.
            </p>
          </div>

          {/* Table — prix lus dans la grille par prixAffiche(), jamais dans
              tarifs.cdg_fixe / orly_fixe / beauvais_fixe.

              Ces trois colonnes étaient l'ancien repli du moteur, retiré le
              2026-09-19. Plus rien ne les mettait à jour : sept des neuf
              cellules annonçaient MOINS que le prix facturé, jusqu'à 42 €
              d'écart sur un van Paris → Beauvais-Tillé, sous le titre « Prix
              fixe garanti, zéro surprise à l'arrivée » qui surplombe ce
              tableau.

              `prixAffiche` appelle `calculerPrix()` — la même fonction que le
              serveur rappelle avant de créer la session Stripe. Un prix
              affiché ici ne peut donc plus diverger de celui qui sera débité,
              et un changement de coefficient dans /admin/tarifs se répercute
              immédiatement. Une liaison sans forfait rend `null`, et la
              cellule affiche « — » au lieu d'un montant inventé.

              La condition porte sur la grille, et non plus sur `bcTarifs` :
              c'est la grille qui fournit désormais les prix. */}
          {grilleProp.length > 0 && (() => {
            const px = (code: string, cle: string) =>
              prixAffiche(code, 'Z1', cle, grilleProp, tarifsProp as TarifRow2[], zonesProp, paramsProp)

            const rows = [
              {
                icon: '✈', label: 'CDG / Roissy',
                sub: 'Paris → Aéroport Charles de Gaulle',
                berline: px('CDG', 'berline'), premium: px('CDG', 'berline_premium'), van: px('CDG', 'van'),
                isFixed: true,
              },
              {
                icon: '✈', label: 'Orly',
                sub: 'Paris → Aéroport d\'Orly',
                berline: px('ORY', 'berline'), premium: px('ORY', 'berline_premium'), van: px('ORY', 'van'),
                isFixed: true,
              },
              {
                icon: '✈', label: 'Beauvais-Tillé',
                sub: 'Paris → Aéroport de Beauvais',
                berline: px('BVA', 'berline'), premium: px('BVA', 'berline_premium'), van: px('BVA', 'van'),
                isFixed: true,
              },
            ]

            return (
              <div className="reveal" style={{ borderRadius:16, overflow:'hidden', border:'1px solid rgba(var(--contraste-rvb),0.1)', background:'var(--papier)' }}>
                {/* En-têtes colonnes */}
                <div className="tar-tete" style={{
                  display:'grid', gridTemplateColumns:'1fr repeat(3,140px)',
                  background:'rgba(var(--contraste-rvb),0.04)',
                  borderBottom:'1px solid rgba(var(--contraste-rvb),0.09)',
                  padding:'14px 24px',
                }}>
                  <div style={{ fontSize:12, letterSpacing:'.12em', textTransform:'uppercase', color:'var(--t2)' }}>Trajet</div>
                  {COLONNES_TARIFS.map(v => (
                    <div key={v.label} style={{ textAlign:'center' }}>
                      <div style={{ fontSize:12, fontWeight:600, color:'var(--t1)' }}>{v.emoji} {v.label}</div>
                    </div>
                  ))}
                </div>

                {/* Lignes */}
                {rows.map((r, i) => (
                  <div key={i} className="tar-ligne" style={{
                    display:'grid', gridTemplateColumns:'1fr repeat(3,140px)',
                    padding:'18px 24px', alignItems:'center',
                    borderBottom: i < rows.length-1 ? '1px solid rgba(var(--contraste-rvb),0.06)' : 'none',
                    background: i % 2 === 0 ? 'transparent' : 'rgba(var(--contraste-rvb),0.015)',
                  }}>
                    <div>
                      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                        <span style={{ fontSize:18 }}>{r.icon}</span>
                        <span style={{ fontSize:14, fontWeight:600, color:'var(--t1)' }}>{r.label}</span>
                      </div>
                      <div style={{ fontSize:12, color:'var(--t2)', marginTop:2, paddingLeft:26 }}>{r.sub}</div>
                    </div>
                    {[r.berline, r.premium, r.van].map((prix, j) => (
                      <div key={j} style={{ textAlign:'center' }}>
                        {/* Sous 768 px l'en-tête du tableau disparaît : chaque
                            montant porte alors son propre libellé de véhicule,
                            sans quoi on ne saurait plus lequel on lit. */}
                        <div className="tar-lab">{COLONNES_TARIFS[j] ? `${COLONNES_TARIFS[j].emoji} ${COLONNES_TARIFS[j].label}` : ''}</div>
                        {prix != null ? (
                          <div>
                            {/* JetBrains Mono, comme TOUS les chiffres du site.
                                Ces deux montants — ici et sur les cartes de
                                destination — etaient les seuls ecrits en
                                Courier New, une police de machine a ecrire :
                                14 prix par page ville, « 69 € », « 59 € »,
                                « 1,25 €/km », dans un dessin qui n'est celui
                                d'aucun autre chiffre du site. Trouve par
                                `test-charte-vitrine.mjs`, qui lit les polices
                                du projet dans `polices.css`. */}
                            <span style={{
                              fontFamily:"'JetBrains Mono',monospace",
                              fontSize:20, fontWeight:700, color:'var(--gold)',
                            }}>{Math.round(Number(prix))}</span>
                            {/* L'espace est une INSÉCABLE dans le texte, pas une
                                marge CSS : une marge se voit mais ne s'écrit pas,
                                et le montant se lisait « 69€ » à la copie comme
                                pour un lecteur d'écran. */}
                            <span style={{ fontSize:12, color:'var(--t2)' }}>{' €'}</span>
                            {!r.isFixed && <div style={{ fontSize:12, color:'var(--t2)', letterSpacing:'.06em', textTransform:'uppercase' }}>dès</div>}
                          </div>
                        ) : <span style={{ color:'rgba(var(--contraste-rvb),0.2)' }}>—</span>}
                      </div>
                    ))}
                  </div>
                ))}

              </div>
            )
          })()}

          {/* Notes + CTA */}
          <div className="reveal" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginTop:24, flexWrap:'wrap', gap:16 }}>
            <div style={{ fontSize:12, color:'var(--t2)', display:'flex', flexDirection:'column', gap:4 }}>
              <span>🧳 Bagages inclus · ✈ Suivi vol en temps réel</span>
              <span>💳 Paiement sécurisé par carte en ligne · 📞 Réservation aussi par WhatsApp</span>
            </div>
            <button
              onClick={() => scrollTo('#devis')}
              style={{
                background:'var(--gold)', color:'var(--sur-or)', border:'none', borderRadius:10,
                padding:'13px 28px', fontSize:14, fontWeight:700, cursor:'pointer',
                fontFamily:'DM Sans, sans-serif', whiteSpace:'nowrap',
              }}
            >
              Obtenir mon prix →
            </button>
          </div>
        </div>
      </section>

      {/* TESTIMONIALS — avis Google réels et vérifiés */}
      <section className="testimonials-section">
        <div className="section-header reveal">
          <div className="section-tag" style={{justifyContent:'center'}}>Avis clients</div>
          <h2 className="section-title" style={{marginTop:10}}>Ils nous ont fait <em>confiance</em></h2>
        </div>
        <div className="testimonials-grid">
          {TESTIMONIALS.map((t,i)=>(
            <div key={i} className={`testimonial-card reveal${i>0?' rd'+(i%3):''}`}>
              <span className="t-quote-mark">&ldquo;</span>
              <div className="t-stars">{Array.from({length:5}).map((_,s)=>(<span key={s} className="t-star">★</span>))}</div>
              <p className="t-text">{t.text}</p>
              <div className="t-author">
                <div className="t-avatar" style={{background:t.color,display:'flex',alignItems:'center',justifyContent:'center',color:t.fg,fontFamily:"'Plus Jakarta Sans',sans-serif",fontWeight:600,fontSize:22}}>{t.initial}</div>
                <div>
                  <div className="t-name">{t.name}</div>
                  <div className="t-role">Avis Google vérifié · {t.when}</div>
                </div>
              </div>
            </div>
          ))}
          <a
            href="https://g.page/r/CY0-ORyXWwpXEAE"
            target="_blank" rel="noopener"
            className="testimonial-card reveal rd2"
            style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',textAlign:'center',gap:12,textDecoration:'none',cursor:'pointer'}}
          >
            <div className="t-stars">{Array.from({length:5}).map((_,s)=>(<span key={s} className="t-star">★</span>))}</div>
            <div style={{fontSize:15,fontWeight:600,color:'var(--t1)'}}>Voir tous nos avis</div>
            <div style={{fontSize:12.5,color:'var(--t2)'}}>sur Google →</div>
          </a>
        </div>
      </section>

      {/* ENTERPRISE CTA */}
      <section className="enterprise-section">
        {/* Grain texture */}
        <svg style={{position:'absolute',inset:0,width:'100%',height:'100%',opacity:.025,pointerEvents:'none'}} aria-hidden="true">
          <filter id="ent-grain"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="4" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
          <rect width="100%" height="100%" filter="url(#ent-grain)"/>
        </svg>
        {/* Gold top line */}
        <div style={{position:'absolute',top:0,left:0,right:0,height:1,background:'linear-gradient(90deg,transparent,var(--gold) 30%,var(--gold) 70%,transparent)'}}/>
        {/* Decorative circle */}
        <div style={{position:'absolute',right:-120,top:'50%',transform:'translateY(-50%)',width:500,height:500,borderRadius:'50%',border:'1px solid rgba(var(--or-rvb),0.06)',pointerEvents:'none'}}/>
        <div style={{position:'absolute',right:-80,top:'50%',transform:'translateY(-50%)',width:340,height:340,borderRadius:'50%',border:'1px solid rgba(var(--or-rvb),0.04)',pointerEvents:'none'}}/>

        <div className="enterprise-inner reveal">
          {/* Left */}
          <div className="ent-left">
            <div className="ent-label">Comptes entreprises</div>
            <h2 className="ent-title">
              Vos équipes,<br/>
              <em>toujours à l&apos;heure.</em>
            </h2>
            <p className="ent-desc">
              Tarifs négociés, facturation mensuelle centralisée, portail multi-collaborateurs — tout ce qu&apos;il faut pour gérer les déplacements de votre société sans friction.
            </p>

            {/* Stats */}
            <div className="ent-stats">
              {[
                {n:'10+', label:'courses/mois pour les tarifs préférentiels'},
                {n:'1', label:'facture par mois, sur accord préalable'},
                {n:`${ATTENTE_OFFERTE_MIN} min`, label:'d’attente offerte à chaque prise en charge'},
              ].map((s,i)=>(
                <div key={i} className="ent-stat">
                  <div className="ent-stat-n">{s.n}</div>
                  <div className="ent-stat-l">{s.label}</div>
                </div>
              ))}
            </div>

            <div className="ent-actions">
              <button className="btn-ent" onClick={()=>scrollTo('#contact')}>
                Demander un devis entreprise
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
              </button>
              <button className="btn-ent-ghost" onClick={()=>scrollTo('#devis')}>Ou réserver directement →</button>
            </div>
          </div>

          {/* Right — feature cards */}
          <div className="ent-features">
            {[
              {
                icon:<svg width="20" height="20" fill="none" viewBox="0 0 24 24" style={{stroke:'var(--gold)'}} strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 14.25l6-6m4.5-3.493V21.75l-3.75-1.5-3.75 1.5-3.75-1.5-3.75 1.5V4.757c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0c1.1.128 1.907 1.077 1.907 2.185z"/></svg>,
                title:'Tarifs négociés',
                desc:'Accès aux grilles entreprise dès 10 courses/mois',
              },
              {
                icon:<svg width="20" height="20" fill="none" viewBox="0 0 24 24" style={{stroke:'var(--gold)'}} strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"/></svg>,
                title:'Facturation mensuelle',
                desc:'Une facture consolidée + export comptable CSV/PDF',
              },
              {
                icon:<svg width="20" height="20" fill="none" viewBox="0 0 24 24" style={{stroke:'var(--gold)'}} strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"/></svg>,
                title:'Portail collaborateurs',
                desc:'Chaque collaborateur réserve sans avancer de frais',
              },
              {
                icon:<svg width="20" height="20" fill="none" viewBox="0 0 24 24" style={{stroke:'var(--gold)'}} strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M17.982 18.725A7.488 7.488 0 0012 15.75a7.488 7.488 0 00-5.982 2.975m11.963 0a9 9 0 10-11.963 0m11.963 0A8.966 8.966 0 0112 21a8.966 8.966 0 01-5.982-2.275M15 9.75a3 3 0 11-6 0 3 3 0 016 0z"/></svg>,
                title:'Gestionnaire dédié',
                desc:'Un interlocuteur unique, joignable 7j/7',
              },
            ].map((f,i)=>(
              <div key={i} className="ent-feature-card">
                <div className="ent-feature-icon">{f.icon}</div>
                <div>
                  <div className="ent-feature-title">{f.title}</div>
                  <div className="ent-feature-desc">{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ZONES — Destinations avec prix réels */}
      <section id="zones" style={{ background:'var(--base)', padding:'80px 24px' }}>
        <div style={{ maxWidth:1080, margin:'0 auto' }}>

          {/* Header */}
          <div className="reveal" style={{ textAlign:'center', marginBottom:52 }}>
            <div className="section-tag">Nos destinations</div>
            <h2 className="section-title">
              Partout où vous en<br/><em className="chrome-gold-slow">avez besoin</em>
            </h2>
            <p style={{ fontSize:15, color:'var(--t2)', maxWidth:500, margin:'12px auto 0' }}>
              Disponible 24h/24 — Réservez en ligne ou par WhatsApp
            </p>
          </div>

          {/* Grid de cartes — mêmes prix, même source que le tableau plus haut.
              `prixAffiche` appelle `calculerPrix()` ; les colonnes
              tarifs.*_fixe ne sont plus lues. Le `.toFixed(0)` qui était ici
              disparaît avec elles : c'était une seconde écriture du format d'un
              montant, à côté de `formaterMontant()`. */}
          {(() => {
            const pxBerline = (code: string) =>
              prixAffiche(code, 'Z1', 'berline', grilleProp, tarifsProp as TarifRow2[], zonesProp, paramsProp)
            const prixCdg = pxBerline('CDG')
            const prixOrly = pxBerline('ORY')
            const prixBva = pxBerline('BVA')
            /* La carte « Gares parisiennes » annonce un MINIMUM : le forfait le
               plus bas vers une gare, qui part de Paris intramuros. */
            const prixGare = prixAffiche('Z1', 'GARE', 'berline', grilleProp, tarifsProp as TarifRow2[], zonesProp, paramsProp)
            /* `b` reste nécessaire pour les cartes « Paris & IDF » et « Gares
               parisiennes », qui annoncent un tarif au kilomètre : elles lisent
               `prix_km` et `prise_en_charge`, qui sont des entrées réelles du
               moteur — pas les colonnes aéroport abandonnées. */
            const b = bcTarifs.find(t => t.vehicule === 'Berline')
            const destinations = [
              {
                emoji: '✈',
                color: 'var(--bleu-info)',
                name: 'CDG / Roissy',
                villes: ['Terminal 1', 'Terminal 2', 'Terminal 3'],
                prix: prixCdg !== null ? `${prixCdg} €` : null,
                prixLabel: 'Prix fixe berline',
                tag: 'Tarif fixe garanti',
                tagColor: '--bleu-info', tagRvb: '--bleu-info-rvb',
                dest: 'Aéroport Charles de Gaulle',
                cta: 'Réserver',
                href: '#devis',
              },
              {
                emoji: '✈',
                color: 'var(--vert-vif)',
                name: 'Orly',
                villes: ['Terminal 1', 'Terminal 2', 'Terminal 3 & 4'],
                prix: prixOrly !== null ? `${prixOrly} €` : null,
                prixLabel: 'Prix fixe berline',
                tag: 'Tarif fixe garanti',
                tagColor: '--vert-vif', tagRvb: '--vert-vif-rvb',
                dest: 'Aéroport d\'Orly',
                cta: 'Réserver',
                href: '#devis',
              },
              {
                emoji: '✈',
                color: 'var(--gris-ardoise)',
                name: 'Beauvais (BVA)',
                villes: ['Ryanair', 'Wizz Air', 'easyJet'],
                prix: prixBva !== null ? `${prixBva} €` : null,
                prixLabel: 'Prix fixe berline',
                tag: 'Tarif fixe garanti',
                tagColor: '--gris-ardoise', tagRvb: '--gris-ardoise-rvb',
                dest: 'Aéroport Paris-Beauvais',
                cta: 'Réserver',
                href: '#devis',
              },
              {
                emoji: '🏙',
                color: 'var(--gold)',
                name: 'Paris & IDF',
                villes: ['Tous arrondissements', 'Versailles', 'Boulogne, Saint-Denis…'],
                prix: b ? `${formaterMontant(Number(b.prix_km))}/km` : null,
                prixLabel: `+ ${b ? Number(b.prise_en_charge).toFixed(0) : '20'} € prise en charge`,
                tag: 'Tarif au kilomètre',
                tagColor: '--sur-voile-or', tagRvb: '--or-rvb',
                dest: 'Paris et Île-de-France',
                cta: 'Estimer mon prix',
                href: '#devis',
              },
              {
                emoji: '🚉',
                color: 'var(--ambre-vif)',
                name: 'Gares parisiennes',
                villes: ['Gare du Nord', 'Gare de Lyon', 'Montparnasse, Saint-Lazare…'],
                /* Le prix vient de la grille, par prixAffiche(), comme les
                   cartes aéroport juste au-dessus.
                   Avant : `Math.round(prise_en_charge + 8 × prix_km)`, soit une
                   TROISIÈME écriture du calcul au kilomètre dans ce composant.
                   Elle rendait 49 €, alors que la grille porte Paris ↔ Gares
                   parisiennes à 40 € — 9 € annoncés en trop, qui font renoncer
                   un client sans le tromper. Et comme un forfait existe, parler
                   de « selon la distance » était faux deux fois. */
                prix: prixGare !== null ? `dès ${prixGare} €` : null,
                prixLabel: 'depuis Paris, prix fixe',
                tag: 'Tarif fixe garanti',
                tagColor: '--ambre-vif', tagRvb: '--ambre-vif-rvb',
                dest: 'Toutes gares de Paris',
                cta: 'Estimer mon prix',
                href: '#devis',
              },
              {
                emoji: '🌿',
                color: 'var(--gold)',
                name: 'Oise',
                villes: ['Chantilly', 'Creil', 'Compiègne, Senlis…'],
                prix: null,
                prixLabel: 'Devis personnalisé',
                tag: 'Sur devis',
                tagColor: '--sur-voile-or', tagRvb: '--or-rvb',
                dest: 'Oise (60)',
                cta: 'Demander un devis',
                href: 'https://wa.me/33619106356?text=Bonjour%2C%20je%20souhaite%20un%20devis%20pour%20l\'Oise',
                external: true,
              },
            ]

            return (
              <div style={{
                display:'grid',
                /* `repeat(3,1fr)` imposait trois colonnes quelle que soit la
                   place : à 320 px cela donnait trois colonnes de 80 px, et les
                   six boutons des cartes — larges de 76 à 110 px — étaient
                   rognés par `overflow:hidden`, invisibles mais toujours
                   atteignables au clavier. Ce style est écrit EN LIGNE : aucune
                   règle de `vitrine.css` ne peut l'atteindre, contrairement aux
                   onze grilles voisines qui ont toutes leur règle mobile.
                   `min(300px, 100%)` est le point important : le plancher cède
                   quand le conteneur est plus étroit que 300 px. Un
                   `minmax(300px, 1fr)` nu garderait une colonne de 300 px dans
                   un conteneur de 272 px et ferait déborder la page — c'est le
                   défaut des grilles de `page.tsx`. 300 px est le seuil qui
                   restitue exactement trois colonnes sur ordinateur. */
                gridTemplateColumns:'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
                gap:16,
              }}>
                {destinations.map((d, i) => (
                  <div key={i} className="reveal" style={{
                    background:'var(--papier)',
                    borderRadius:16,
                    border:'1px solid rgba(var(--contraste-rvb),0.07)',
                    overflow:'hidden',
                    boxShadow:'0 2px 20px rgba(var(--ombre-rvb),0.06)',
                    display:'flex',
                    flexDirection:'column',
                  }}>
                    {/* Bandeau couleur */}
                    <div style={{ height:4, background:d.color, flexShrink:0 }}/>

                    <div style={{ padding:'20px 22px', flex:1, display:'flex', flexDirection:'column', gap:12 }}>
                      {/* Header */}
                      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                          <span style={{ fontSize:22 }}>{d.emoji}</span>
                          <div>
                            <div style={{ fontSize:15, fontWeight:700, color:'var(--encre)', lineHeight:1.2 }}>{d.name}</div>
                            <div style={{ fontSize:12, color:'var(--gris-ardoise)', marginTop:1 }}>{d.dest}</div>
                          </div>
                        </div>
                        <span style={{
                          fontSize:12, padding:'3px 8px', borderRadius:20, fontWeight:600,
                          background:`rgba(var(${d.tagRvb}),.082)`, color:`var(${d.tagColor})`,
                          border:`1px solid rgba(var(${d.tagRvb}),.188)`,
                          whiteSpace:'nowrap',
                        }}>{d.tag}</span>
                      </div>

                      {/* Villes clés */}
                      <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                        {d.villes.map((v, j) => (
                          <div key={j} style={{ display:'flex', alignItems:'center', gap:6 }}>
                            <div style={{ width:4, height:4, borderRadius:'50%', background:d.color, flexShrink:0 }}/>
                            <span style={{ fontSize:12, color:'var(--gris-sombre)', lineHeight:1.3 }}>{v}</span>
                          </div>
                        ))}
                      </div>

                      {/* Prix */}
                      <div style={{
                        marginTop:'auto',
                        paddingTop:12,
                        borderTop:'1px solid rgba(var(--contraste-rvb),0.06)',
                        display:'flex',
                        alignItems:'flex-end',
                        justifyContent:'space-between',
                      }}>
                        <div>
                          {d.prix ? (
                            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:22, fontWeight:700, color:'var(--gold)', lineHeight:1 }}>
                              {d.prix}
                            </div>
                          ) : (
                            <div style={{ fontSize:14, fontWeight:600, color:'var(--gold)' }}>Sur devis</div>
                          )}
                          <div style={{ fontSize:12, color:'var(--gris-ardoise)', marginTop:2 }}>{d.prixLabel}</div>
                        </div>
                        {d.external ? (
                          <a href={d.href} target="_blank" rel="noopener" style={{
                            padding:'9px 16px', borderRadius:8, fontSize:12, fontWeight:600,
                            background:'var(--marque-whatsapp)', color:'var(--sur-marque)', textDecoration:'none',
                            display:'flex', alignItems:'center', gap:6,
                          }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                            {d.cta}
                          </a>
                        ) : (
                          <button onClick={() => scrollTo(d.href)} style={{
                            padding:'9px 16px', borderRadius:8, fontSize:12, fontWeight:600,
                            background:'var(--nuit)', color:'var(--gold)', border:'none', cursor:'pointer',
                            fontFamily:'DM Sans, sans-serif',
                          }}>
                            {d.cta} →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          })()}

          {/* Disponibilité 24h/24 */}
          <div className="reveal" style={{
            marginTop:32, padding:'18px 28px', borderRadius:12,
            background:'var(--nuit)', display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:12,
          }}>
            <div style={{ display:'flex', alignItems:'center', gap:12 }}>
              <div style={{ width:8, height:8, borderRadius:'50%', background:'var(--vert-vif)', boxShadow:'0 0 0 3px rgba(var(--vert-vif-rvb),0.2)' }}/>
              <span style={{ fontSize:14, color:'var(--ivoire)', fontWeight:500 }}>Disponible 24h/24, 7j/7 — Réservez en ligne ou par WhatsApp</span>
            </div>
            {/* `--sur-marque`, et non `--sur-fonce` : le vert de WhatsApp n'est pas une
                surface sombre, et `--sur-fonce` vaut de l'ivoire. Troisième bouton
                WhatsApp de la page : les deux autres (.wa-btn, .faq-btn-wa) ont reçu
                cette encre à l'étape 117, celui-ci portait sa couleur en style inline
                et y avait échappé. Mesuré étape 144 : 1,78 — corrigé à 9,98 (seuil 4,5),
                sur les deux palettes. L'adresse et la cible du lien sont inchangées. */}
            <a href="https://wa.me/33619106356?text=Bonjour%2C%20je%20souhaite%20réserver%20un%20chauffeur%20priv%C3%A9"
               target="_blank" rel="noopener"
               style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 20px', borderRadius:8, background:'var(--marque-whatsapp)', color:'var(--sur-marque)', fontSize:13, fontWeight:600, textDecoration:'none' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              Réserver par WhatsApp
            </a>
          </div>

        </div>
      </section>

      {/* FAQ */}
      <section className="faq-section" id="faq">
        <div className="faq-inner">
          {/* Header */}
          <div className="faq-header reveal">
            <div className="faq-eyebrow">Questions fréquentes</div>
            <h2 className="faq-title">
              Tout ce que vous<br/>
              <em>devez savoir</em>
            </h2>
          </div>

          {/* Accordion */}
          <div className="faq-list">
            {FAQS.map((f,i)=>(
              <div
                key={i}
                className={`faq-item${faqOpen===i?' open':''}`}
                /* La question est un <button> : c'est LUI qui ouvre et ferme, au
                   clic comme au clavier. Ce gestionnaire-ci ne sert plus qu'au
                   reste de la boîte — cliquer la réponse la referme, comme avant
                   l'étape 149. Sans la garde, un clic sur le bouton remonterait
                   jusqu'ici et basculerait deux fois : ouvert puis refermé. */
                onClick={e=>{
                  if ((e.target as HTMLElement).closest('.faq-q')) return
                  setFaqOpen(faqOpen===i?null:i)
                }}
              >
                {/* `<button>` natif, et non un <div tabindex> : il apporte le
                    focus, Entrée et Espace sans une ligne de JavaScript. Avant
                    l'étape 149, les 12 questions étaient des <div> sans tabindex
                    ni rôle : aucune n'était atteignable au clavier, donc les 12
                    réponses étaient hors de portée de qui n'a pas de souris. */}
                <button
                  type="button"
                  className="faq-q"
                  id={`faq-q-${i}`}
                  aria-expanded={faqOpen===i}
                  aria-controls={`faq-a-${i}`}
                  onClick={()=>setFaqOpen(faqOpen===i?null:i)}
                >
                  <span className="faq-num">{String(i+1).padStart(2,'0')}</span>
                  <span className="faq-q-text">{f.q}</span>
                  <span className="faq-icon">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
                      <line x1="6" y1="1" x2="6" y2="11" className="faq-icon-v"/>
                      <line x1="1" y1="6" x2="11" y2="6"/>
                    </svg>
                  </span>
                </button>
                {/* La réponse repliée garde sa place dans le document : elle est
                    masquée par `max-height:0`, ce qui anime l'ouverture mais ne
                    la retire NI de l'arbre d'accessibilité NI de l'ordre de
                    tabulation. Un lecteur d'écran lirait donc les 12 réponses
                    alors que `aria-expanded` annonce « fermé ». `inert` règle
                    les deux sans toucher à l'animation. */}
                <div
                  className="faq-a"
                  id={`faq-a-${i}`}
                  role="region"
                  aria-labelledby={`faq-q-${i}`}
                  inert={faqOpen!==i}
                >
                  <div className="faq-a-inner">{f.a}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="faq-footer reveal">
            <p className="faq-footer-text">Une question qui ne figure pas ici ?</p>
            <div className="faq-footer-btns">
              <a href="https://wa.me/33619106356" className="faq-btn-wa" target="_blank" rel="noopener">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                WhatsApp
              </a>
              <button onClick={()=>scrollTo('#devis')} className="faq-btn-devis">
                Obtenir un devis →
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* DEVIS FORM */}
      <section className="devis-section" id="devis">
        <div style={{maxWidth:880,margin:'0 auto',position:'relative',zIndex:1,textAlign:'center',paddingBottom:56}}>
          <div className="section-tag reveal" style={{justifyContent:'center'}}>Réservation</div>
          <h2 className="reveal rd1" style={{
            fontFamily:"'Plus Jakarta Sans',sans-serif",
            fontSize:'clamp(52px,6vw,92px)',
            fontWeight:800,letterSpacing:'-.03em',lineHeight:1.02,
            color:'var(--encre)',marginTop:12,marginBottom:0,
          }}>Réservez<br/><span style={{color:'var(--gold)'}}>maintenant</span></h2>
          <p className="reveal rd2" style={{fontSize:16,color:'var(--t2)',marginTop:18,fontWeight:300,lineHeight:1.7}}>
            Tarif fixe garanti · Confirmation immédiate · 0 surprise en fin de course
          </p>
        </div>
        <div className="devis-card-wrap reveal rd3">
        <div className="devis-card">
          <div className="devis-tabs">
            {[['1','Itinéraire'],['2','Options'],['3','Estimation']].map(([n,l])=>{
              const ni = parseInt(n)
              return (
                <div key={n} className={`dtab${step===ni?' on':''}${step>ni?' done':''}`}>
                  <span className="dtab-num">{n}</span>{l}
                </div>
              )
            })}
          </div>
          <div className="devis-body">

            {/* step 1 */}
            {step===1 && (
              <div className="step-panel on">
                <div className="route-fields">
                  <div className="route-input-wrap" style={{marginBottom:8}}>
                    <div className="route-dot o"/>
                    <div className="field" style={{flex:1}}>
                      <label>Prise en charge</label>
                      <VtAddressInput placeholder="Adresse de départ, hôtel, bureau…" value={form.origin} onSelect={v=>{setForm(f=>({...f,origin:v.label}));setDevisOrig(v)}}/>
                    </div>
                  </div>
                  <div className="route-sep"/>
                  {etapeOpen && (
                    <div className="route-input-wrap" style={{marginBottom:8}}>
                      <div className="route-dot" style={{background:'var(--amber)',width:8,height:8,left:18}}/>
                      <div className="field" style={{flex:1}}>
                        <label>Étape intermédiaire</label>
                        <VtAddressInput placeholder="Adresse de l'étape" value={devisEtape.label} onSelect={v=>setDevisEtape(v)}/>
                      </div>
                    </div>
                  )}
                  <div className="route-input-wrap">
                    <div className="route-dot d"/>
                    <div className="field" style={{flex:1}}>
                      <label>Destination</label>
                      <VtAddressInput placeholder="Destination, aéroport, gare…" value={form.dest} onSelect={v=>{setForm(f=>({...f,dest:v.label}));setDesisDest(v)}}/>
                    </div>
                  </div>
                </div>
                <button style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12,color:'var(--t2)',cursor:'pointer',background:'none',border:'none',fontFamily:'inherit',padding:0,transition:'color .15s',marginBottom:16}} onClick={()=>setEtapeOpen(v=>{ if(v) setDevisEtape({label:''}); return !v })}>
                  <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                  {etapeOpen ? "Retirer l'étape" : 'Ajouter une étape intermédiaire'}
                </button>
                <div className="form-grid">
                  <div className="field"><label>Date</label><input type="date" value={form.date} onChange={e=>setForm(f=>({...f,date:e.target.value}))}/></div>
                  <div className="field"><label>Heure de prise en charge</label><input type="time" value={form.time} onChange={e=>setForm(f=>({...f,time:e.target.value}))}/></div>
                </div>

                {/* aller-retour */}
                <div style={{marginBottom:16}}>
                  <button type="button" onClick={()=>setAllerRetour(v=>!v)} style={{display:'inline-flex',alignItems:'center',gap:7,padding:'8px 14px',borderRadius:8,border:'1px solid rgba(var(--contraste-rvb),0.12)',background:'transparent',fontFamily:'inherit',fontSize:12,color:'var(--t2)',cursor:'pointer',transition:'transform .15s'}}>
                    <span>↩</span> Aller-Retour
                    <span style={{fontSize:12,padding:'2px 6px',borderRadius:4,background:allerRetour?'rgba(var(--or-rvb),0.15)':'rgba(var(--contraste-rvb),0.06)',color:allerRetour?'var(--gold)':'var(--t2)',fontWeight:700,letterSpacing:'.04em',border:allerRetour?'1px solid rgba(var(--or-rvb),0.3)':'none'}}>
                      {allerRetour?'ON':'OFF'}
                    </span>
                  </button>
                  {allerRetour && (
                    <div style={{marginTop:10,padding:14,borderRadius:10,background:'rgba(var(--or-rvb),0.05)',border:'1px solid rgba(var(--or-rvb),0.2)'}}>
                      <div className="form-grid" style={{marginBottom:10}}>
                        <div className="field"><label>Date de retour</label><input type="date" value={form.dateRetour} onChange={e=>setForm(f=>({...f,dateRetour:e.target.value}))}/></div>
                        <div className="field"><label>Heure de retour</label><input type="time" value={form.heureRetour} onChange={e=>setForm(f=>({...f,heureRetour:e.target.value}))}/></div>
                      </div>
                      <div style={{fontSize:12,color:'var(--t2)',display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                        <span style={{color:'var(--red)',fontSize:12}}>●</span>
                        <span>Destination</span>
                        <span style={{color:'var(--t3)'}}>→</span>
                        <span style={{color:'var(--green)',fontSize:12}}>●</span>
                        <span>Départ de l&apos;aller</span>
                        <span style={{color:'var(--t3)',fontSize:12}}>(adresses automatiquement inversées)</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="field" style={{marginBottom:16}}>
                  <label>Type de destination</label>
                  <select value={form.destType} onChange={e=>setForm(f=>({...f,destType:e.target.value}))}>
                    <option value="addr">Adresse standard</option>
                    <option value="airport">Aéroport (CDG, Orly, Beauvais…)</option>
                    <option value="gare">Gare (Nord, Lyon, Montparnasse…)</option>
                    <option value="event">Événement / soirée</option>
                  </select>
                </div>
                <div className="form-nav">
                  {/* Étape 97 : cet événement transmettait `form.origin` et
                      `form.dest`, c'est-à-dire l'adresse COMPLÈTE choisie
                      dans la liste de suggestions — « 12 Rue de Paris,
                      60500 Chantilly, France ». L'étape 88 avait généralisé
                      les adresses dans la table `estimations` ; celle-ci
                      était restée. On garde l'information utile — de quelle
                      zone part-on, vers quelle zone va-t-on — sans la rue
                      ni le numéro, avec le même généralisateur qu'ailleurs. */}
                  <button className="btn-next" onClick={()=>{logFunnel('devis_step2_enter', {
                    zone_depart:  lieuPourStatistique(devisOrig.label, devisOrig.cp, detectZone(devisOrig.cp ?? '', zonesProp, devisOrig.label)?.code),
                    zone_arrivee: lieuPourStatistique(desisDest.label, desisDest.cp, detectZone(desisDest.cp ?? '', zonesProp, desisDest.label)?.code),
                  }); setStep(2)}}>Suivant — Passagers <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg></button>
                </div>
              </div>
            )}

            {/* step 2 */}
            {step===2 && (
              <div className="step-panel on">
                <span className="pax-lbl">Nombre de passagers</span>
                <div className="pax-selector">
                  {[1,2,3,4,5,6,7,8].map(n=>(
                    <div key={n} className={`pax-btn${pax===n?' on':''}`} onClick={()=>setPaxN(n)}>{n}</div>
                  ))}
                </div>
                <div className="vehicle-hint">
                  <div className="vh-icon">
                    <svg width="20" height="16" viewBox="0 0 20 16" fill="none"><path d="M2 8 L4 3 Q5 1 7.5 1 L12.5 1 Q15 1 16 3 L18 8 Z" style={{fill:'var(--encre)'}}/><path d="M5 8 Q6 3.5 8 3 L12 3 L12 8 Z" style={{fill:'var(--illu-bleu)'}} opacity=".7"/><rect x="18" y="6.5" width="1.5" height="2.5" rx=".7" style={{fill:'var(--illu-phare)'}}/><rect x=".5" y="6.5" width="1.5" height="2.5" rx=".7" style={{fill:'var(--illu-feu)'}} opacity=".8"/><path d="M2 8 L18 8 L18.5 9.5 L1.5 9.5 Z" style={{fill:'var(--encre-profonde)'}}/><circle cx="5.5" cy="11" r="2.5" style={{fill:'var(--encre-sourde)'}}/><circle cx="5.5" cy="11" r="1.3" style={{fill:'var(--encre-tiede)'}}/><circle cx="14.5" cy="11" r="2.5" style={{fill:'var(--encre-sourde)'}}/><circle cx="14.5" cy="11" r="1.3" style={{fill:'var(--encre-tiede)'}}/></svg>
                  </div>
                  <div>
                    <div className="vh-name">{currentVeh.name}</div>
                    <div className="vh-sub">{currentVeh.sub}</div>
                  </div>
                  {currentVehPrix != null && <div className="vh-badge">dès {currentVehPrix} €</div>}
                </div>
                <div className="supps">
                  {[
                    { key:'bagages', actif: paramsProp?.supplement_bagages_actif ?? true, prix: paramsProp?.supplement_bagages_prix ?? 10, label:'🧳 Bagages volumineux (ski, golf…)' },
                    { key:'panneau', actif: paramsProp?.supplement_panneau_actif ?? true, prix: paramsProp?.supplement_panneau_prix ?? 8,  label:'📋 Panneau nominatif à l\'arrivée' },
                    { key:'animaux', actif: paramsProp?.supplement_animaux_actif ?? true, prix: paramsProp?.supplement_animaux_prix ?? 15, label:'🐾 Animal de compagnie (cage requise)' },
                    { key:'siege_enfant', actif: paramsProp?.supplement_siege_enfant_actif ?? true, prix: paramsProp?.supplement_siege_enfant_prix ?? 10, label:'👶 Siège enfant' },
                  ].filter(o => o.actif).map(({key:k, prix:p, label})=>(
                    <div key={k} className={`supp-row${suppls[k]?' on':''}`} onClick={()=>setSuppls(s=>{const n={...s};if(n[k]) delete n[k]; else n[k]=p; return n})}>
                      <div className="supp-lbl"><div className="supp-check"/>{label}</div>
                      <span className="supp-price">+ {p} €</span>
                    </div>
                  ))}
                </div>
                <div className="form-nav">
                  <button className="btn-prev" onClick={()=>setStep(1)}>← Retour</button>
                  <button className="btn-next" onClick={()=>{logFunnel('devis_step3_enter', {pax, price:devisPrix}); setStep(3)}}>Voir l&apos;estimation <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg></button>
                </div>
              </div>
            )}

            {/* step 3 */}
            {step===3 && !submitted && (
              <div className="step-panel on">
                {/* 8 passagers : ni prix ni paiement. Cet ecran affichait
                    « ESTIMATION TTC €120 · Grand Van » et un bouton « Reserver
                    et payer », alors que la carte flotte annonce « sur devis »
                    et que la table `tarifs` n'a aucune ligne pour ce vehicule.
                    Le 120 € venait d'un repli code en dur, sans rapport avec la
                    distance. Constate le 2026-11-03 en parcourant le tunnel. */}
                {exigeUnDevis(pax) ? (
                  <div className="estimate-display" style={{textAlign:'center'}}>
                    <div className="est-lbl">{grandVanFerme ? 'Prix ferme' : 'À partir de'}</div>
                    {currentEst != null && (
                      <div className="est-price"><span>{currentEst}</span><span className="est-cur">{' €'}</span></div>
                    )}
                    <div style={{fontSize:14,fontWeight:600,color:'var(--gold)',margin:'6px 0 6px'}}>
                      {vehiculeParDefaut(pax)?.nom ?? 'Grand Van 8 places'} · sous réserve de disponibilité
                    </div>
                    <div style={{fontSize:12,color:'var(--t2)',lineHeight:1.7,maxWidth:420,margin:'0 auto'}}>
                      {grandVanFerme ? (
                        <>
                          Ce prix est ferme : il ne changera pas. Il reste à confirmer
                          qu’un véhicule 8 places est disponible à cette date — laissez-nous
                          vos coordonnées, nous vous confirmons la réservation.
                        </>
                      ) : (
                        <>
                          Ce transfert dépend de la disponibilité de nos partenaires.
                          Laissez-nous vos coordonnées : nous revenons vers vous avec un
                          tarif ferme.
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                <div className="estimate-display">
                  <div className="est-lbl">Estimation TTC</div>
                  {/* Le « € » ne s'affiche QU'AVEC un montant : sans cette garde,
                      l'écran annonçait un « € TTC » tout seul quand l'estimation
                      n'était pas encore revenue. */}
                  <div className="est-price">{currentEst != null && <><span>{currentEst}</span><span className="est-cur">{' €'}</span> </>}<span className="est-ttc">TTC</span></div>
                  <div className="est-details">
                    <span>{currentVeh.name}</span> · <span>
                      {/cdg|roissy|charles de gaulle|orly|beauvais/i.test(form.dest+form.origin)||form.destType==='airport'?'Transfert aéroport':/\bgare\b/i.test(form.dest+form.origin)||form.destType==='gare'?'Transfert gare':etapeOpen?'Avec étape':'Course standard'}
                    </span>
                  </div>
                </div>
                )}
                <p style={{fontSize:12,color:'var(--t2)',textAlign:'center',marginBottom:20,lineHeight:1.6}}>
                  {exigeUnDevis(pax)
                    ? 'Nous vous répondons avec un tarif ferme, sans engagement de votre part.'
                    : 'Prix fixe garanti, confirmation immédiate. Coordonnées utiles pour votre réservation, ou pour être rappelé(e) si vous préférez en parler avant.'}
                </p>
                <div className="form-grid" style={{marginBottom:20}}>
                  <div className="field"><label>Prénom &amp; Nom</label><input type="text" placeholder="Jean Dupont" value={form.nom} onChange={e=>setForm(f=>({...f,nom:e.target.value}))}/></div>
                  <div className="field"><label>Téléphone</label><input type="tel" placeholder="+33 6 00 00 00 00" value={form.tel} onChange={e=>setForm(f=>({...f,tel:e.target.value}))}/></div>
                  <div className="field"><label>E-mail</label><input type="email" placeholder="jean@entreprise.fr" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))}/></div>
                  <div className="field"><label>Société (optionnel)</label><input type="text" placeholder="Nom de l'entreprise" value={form.societe} onChange={e=>setForm(f=>({...f,societe:e.target.value}))}/></div>
                </div>
                {submitErr && (
                  <div style={{display:'block',background:'rgba(var(--rouge-doux-rvb),0.08)',border:'1px solid rgba(var(--rouge-doux-rvb),0.2)',borderRadius:8,padding:'10px 14px',fontSize:12,color:'var(--rouge-doux)',marginBottom:12,textAlign:'center'}}>{submitErr}</div>
                )}
                {exigeUnDevis(pax) ? (
                  <button className="btn-next" onClick={submitDevis} disabled={submitting}
                          style={{width:'100%',padding:'15px 36px',fontSize:14.5,marginBottom:14}}>
                    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                    {submitting ? 'Envoi…' : 'Demander un devis →'}
                  </button>
                ) : (
                  <button className="btn-next" onClick={goToReserver} style={{width:'100%',padding:'15px 36px',fontSize:14.5,marginBottom:14}}>
                    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                    Réserver et payer maintenant →
                  </button>
                )}
                <div className="form-nav">
                  <button className="btn-prev" onClick={()=>setStep(2)}>← Retour</button>
                  {!exigeUnDevis(pax) && (
                    <button onClick={submitDevis} disabled={submitting} style={{background:'none',border:'none',color:'var(--t2)',fontSize:12.5,textDecoration:'underline',cursor:'pointer',fontFamily:'inherit',opacity:submitting?.6:1}}>
                      {submitting ? 'Envoi…' : 'Plutôt être rappelé(e) sous 30 min →'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* step 4 — success */}
            {step===4 && submitted && (
              <div className="step-panel on" style={{textAlign:'center',padding:'20px 0 10px'}}>
                <div style={{width:60,height:60,borderRadius:'50%',background:'rgba(var(--vert-vif-rvb),0.1)',border:'1px solid rgba(var(--vert-vif-rvb),0.25)',display:'inline-flex',alignItems:'center',justifyContent:'center',marginBottom:20}}>
                  <svg width="26" height="26" fill="none" viewBox="0 0 24 24" style={{stroke:'var(--vert-vif)'}} strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                </div>
                <div style={{fontFamily:"'Cormorant Garamond',serif",fontSize:26,fontWeight:500,color:'var(--encre)',marginBottom:10}}>Demande reçue !</div>
                <p style={{fontSize:13,color:'var(--t2)',lineHeight:1.7,maxWidth:340,margin:'0 auto 8px'}}>
                  {pax >= 8 ? (
                      <>Votre demande est enregistrée. Nous vérifions la disponibilité
                      d&apos;un véhicule {pax} places auprès de nos chauffeurs partenaires
                      et vous envoyons un devis. <strong>Rien n&apos;est réservé tant que
                      vous ne l&apos;avez pas accepté.</strong></>
                    ) : (
                      <>Nous avons bien reçu votre demande. Un conseiller vous
                      contactera dans les <strong>30 minutes</strong>.</>
                    )}
                </p>
                <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:12,color:'var(--t2)',background:'rgba(var(--contraste-rvb),0.04)',borderRadius:6,padding:'8px 14px',display:'inline-block',marginBottom:20}}>{confirmRef}</div>

                {/* Option : payer directement sans attendre le rappel.
                      MASQUEE au-dela de 7 passagers : ce bouton mene au
                      paiement, et la disponibilite d'un 8 places n'est pas
                      acquise — elle depend d'un chauffeur partenaire. Faire
                      payer avant de l'avoir verifiee serait vendre ce qu'on
                      n'a pas. */}
                  {pax < 8 && (<>
                <div style={{background:'rgba(var(--or-rvb),0.06)',border:'1px solid rgba(var(--or-rvb),0.2)',borderRadius:10,padding:'14px 20px',marginBottom:20,maxWidth:360,margin:'0 auto 20px'}}>
                  <div style={{fontSize:12,color:'var(--t2)',marginBottom:10}}>Vous souhaitez confirmer et payer maintenant sans attendre ?</div>
                  <button onClick={()=>router.push(reserverUrl)} style={{
                    display:'inline-flex',alignItems:'center',gap:8,
                    background:'linear-gradient(135deg,var(--gold),var(--gold-bright))',
                    color:'var(--sur-fonce)',border:'none',borderRadius:8,
                    padding:'10px 22px',fontSize:13,fontWeight:600,
                    cursor:'pointer',fontFamily:'inherit',
                  }}>
                    <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                    Réserver et payer maintenant
                  </button>
                </div>
                  </>)}

                  <button onClick={resetDevis} style={{background:'none',border:'1px solid rgba(var(--contraste-rvb),0.15)',borderRadius:8,padding:'8px 18px',fontSize:12,color:'var(--t2)',cursor:'pointer',fontFamily:'inherit'}}>
                  Nouvelle demande
                </button>
              </div>
            )}
          </div>
        </div>{/* /devis-card */}
        </div>{/* /devis-card-wrap */}
      </section>

      {/* FOOTER */}
      {/* `avantPied` — ajouté le 2026-12-06.
          L'accueil posait sa section de maillage interne (« Nos zones
          desservies », 34 cartes) APRÈS <VitrineBody/>, donc après le pied
          de page : mesuré, le bloc s'affichait sous « © 2026 Owise — Tous
          droits réservés ». Le pied de page vit à l'intérieur de ce
          composant ; sans ce point d'accroche, aucun appelant ne peut
          glisser quoi que ce soit avant lui. Les ~170 autres pages ne
          passent rien et ne changent pas d'un pixel. */}
      {avantPied}

      <footer id="contact">
        <div className="footer-inner">
          <div className="footer-brand">
            <div className="brand-name" style={{alignItems:'center',gap:12,marginBottom:12}}>
              <svg width="36" height="36" viewBox="0 0 36 36" fill="none" style={{flexShrink:0}}>
                <rect width="36" height="36" rx="8" style={{fill:'var(--encre)'}}/>
                <text x="18" y="26" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="18" fontWeight="800" fill="var(--sur-encre)">O</text>
              </svg>
              <div>
                <div style={{fontFamily:"'Plus Jakarta Sans',sans-serif",fontSize:22,fontWeight:800,letterSpacing:'.2em',color:'var(--encre)'}}>OWISE</div>
                <div style={{fontSize:12,letterSpacing:'.32em',textTransform:'uppercase',color:'rgba(var(--contraste-rvb),0.59)',marginTop:2}}>Chauffeur privé</div>
              </div>
            </div>
            <div className="brand-sub">Paris, Île-de-France & Oise.</div>
            <span className="footer-social-label">Suivez-nous</span>
            <div className="footer-social">
              <a href="https://www.facebook.com/Owise.vtc" className="fs-link" title="Facebook" target="_blank" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z"/></svg></a>
              <a href="#" className="fs-link soon" title="Instagram" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" strokeWidth="0"/></svg></a>
              <a href="https://www.tiktok.com/@owise857" className="fs-link" title="TikTok" target="_blank" rel="noopener"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.79 1.53V6.77a4.85 4.85 0 01-1.02-.08z"/></svg></a>
              <a href="https://wa.me/33619106356" className="fs-link fs-wa" title="WhatsApp" target="_blank" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.126.556 4.118 1.524 5.847L.053 23.693a.5.5 0 00.612.67l5.988-1.568A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.6a9.6 9.6 0 01-4.975-1.381l-.354-.21-3.684.964.984-3.59-.23-.37A9.6 9.6 0 1112 21.6z"/></svg></a>
            </div>
          </div>
          <div>
            <div className="footer-col-title">Services</div>
            <div className="footer-links">
              <button className="footer-link" style={{background:'none',border:'none',padding:0,cursor:'pointer',fontFamily:'inherit',textAlign:'left'}} onClick={()=>scrollTo('#devis')}>Réservation immédiate</button>
              <button className="footer-link" style={{background:'none',border:'none',padding:0,cursor:'pointer',fontFamily:'inherit',textAlign:'left'}} onClick={()=>scrollTo('#vehicules')}>Transferts aéroport</button>
              {/* Un VRAI lien, pas un bouton qui fait defiler : la mise a
                  disposition est une page a elle, et le pied de page est rendu
                  sur ~170 pages publiques. C'est le chemin le plus sur pour
                  qu'elle cesse d'etre orpheline. */}
              <Link href="/mise-a-disposition" className="footer-link footer-link-phare">Mise à disposition à l’heure</Link>
              {/* Même raison : une page à elle, rendue orpheline sans ce lien (2026-11-23). */}
              <Link href="/vtc-longue-distance" className="footer-link footer-link-phare">Longue distance</Link>
              {/* Le pied de page est rendu sur ~170 pages publiques : c'est lui qui
                  empêche une page de rester orpheline. Libellé long ici, parce que
                  c'est la requête réelle (« location autocar avec chauffeur »). */}
              <Link href="/autocar" className="footer-link footer-link-phare">Location d’autocar avec chauffeur</Link>
              {/* Familles, à mettre en avant l'été (2026-11-29). */}
              <Link href="/vtc-parc-asterix" className="footer-link">Parc Astérix</Link>
              <Link href="/vtc-disneyland-paris" className="footer-link">Disneyland Paris</Link>
              <button className="footer-link" style={{background:'none',border:'none',padding:0,cursor:'pointer',fontFamily:'inherit',textAlign:'left'}} onClick={()=>scrollTo('#devis')}>Comptes entreprises</button>
              <button className="footer-link" style={{background:'none',border:'none',padding:0,cursor:'pointer',fontFamily:'inherit',textAlign:'left'}} onClick={()=>scrollTo('#devis')}>Événements & soirées</button>
            </div>
          </div>
          <div>
            <div className="footer-col-title">Informations</div>
            <div className="footer-links">
              <Link href="/blog" className="footer-link">Blog & guides</Link>
              {/* /faq etait ORPHELINE elle aussi, et depuis bien plus
                  longtemps : le menu porte une ancre #faq qui fait defiler
                  l'accueil, mais la page autonome n'etait citee par aucun
                  lien du site. Trouvee le 2026-11-13 par
                  `audit-pages-orphelines.mjs`, en cherchant la mienne. */}
              <Link href="/faq" className="footer-link">Questions fréquentes</Link>
              <Link href="/mentions-legales" className="footer-link">Conditions générales</Link>
              <Link href="/mentions-legales" className="footer-link">Politique de confidentialité</Link>
              <Link href="/mentions-legales" className="footer-link">Mentions légales</Link>
              {/* Plus de lien vers /admin ici (2026-09-21). Ce pied de page est
                  rendu sur ~170 pages publiques ; robots.txt interdisant /admin,
                  Google decouvrait l'adresse sans pouvoir la lire et la listait a
                  vide — c'est l'avertissement « Indexee malgre le blocage par le
                  fichier robots.txt » recu le 2026-09-20. L'acces se fait
                  desormais en tapant owise.fr/admin. */}
            </div>
          </div>
          <div>
            <div className="footer-col-title">Contact</div>
            <div className="footer-contact">
              <div className="fc-item">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
                +33 6 19 10 63 56
              </div>
              <div className="fc-item">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                owise.entreprise@gmail.com
              </div>
              <div className="fc-item" style={{alignItems:'flex-start'}}>
                <svg style={{marginTop:2,flexShrink:0}} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/></svg>
                Paris · IDF · Oise · Aéroports<br/>Disponible 24h/24, 7j/7
              </div>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Owise — Tous droits réservés</span>
          {/* Revenir sur son choix. Avant l'étape 88, la réponse donnée à la
              bannière était définitive : rien ne rouvrait le panneau. */}
          <button
            type="button"
            className="lien-cookies"
            onClick={demanderPanneauConsentement}
          >
            Gérer mes cookies
          </button>
          <span>SIRET : 477 534 135 00041</span>
        </div>
      </footer>

      {/* Le bandeau de consentement et son panneau de preferences etaient
          ici. Ils vivent dans `Consentement.tsx`, monte dans le layout, donc
          sur TOUTES les pages — y compris celles qui n'en recevaient aucun. */}
    </div>
  )
}
