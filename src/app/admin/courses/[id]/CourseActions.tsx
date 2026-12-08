'use client'

import { useState, useTransition, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { assignerChauffeur, changerStatut, setPrixFinal, modifierNotes, assignerSousTraitant, supprimerCourse, modifierCourseDetails, rembourserCourseAction, togglePaiementABord, setPrixChauffeur, genererLienPaiementAction, envoyerLienPaiementEmailAction, envoyerInfosCourseEmailAction, estimerSurcoutEtapesAction, validerReservationAction, refuserReservationAction, prevenirApresModificationAction, type ResultatModification } from './actions'
import { STATUT_COURSE_LABEL, STATUT_TRANSITIONS, TYPE_VEHICULE_LABEL, type StatutCourse, type TypeVehicule } from '@/lib/types'
import { pourChampSaisie } from '@/lib/heure'
import { formaterMontant } from '@/lib/montant'
/* La gamme et la traduction vers l'enum de la base. Aucun des deux modules ne
   touche au serveur : ils peuvent vivre dans un composant client. */
import { GAMME } from '@/lib/gamme'
import { vehiculePourBase } from '@/lib/vehicule'

/**
 * La valeur à montrer dans le menu « Véhicule ».
 *
 * `vehiculePourBase` LÈVE sur une valeur inconnue — c'est voulu de sa part :
 * mieux vaut une erreur qu'une réservation de van enregistrée en berline.
 * Mais dans un composant d'affichage, lever ferait écran blanc sur toute la
 * fiche pour une colonne mal remplie. On retombe donc sur la valeur brute :
 * le menu n'aura pas de correspondance, ce qui se voit, au lieu de tout casser.
 */
function vehiculeAffichable(valeur: string | null | undefined): string {
  try { return vehiculePourBase(valeur) } catch { return String(valeur ?? '') }
}

/** Style commun aux champs du panneau « Modifier la course ». */
const champStyle: React.CSSProperties = {
  width: '100%', padding: '9px 12px', boxSizing: 'border-box',
  background: 'var(--elevated)', border: '1px solid var(--t3)',
  borderRadius: 8, color: 'var(--t1)', fontSize: 12, outline: 'none',
  fontFamily: 'var(--font-dm-sans), sans-serif',
}

const STATUT_STYLE: Record<StatutCourse, { color: string; bg: string; border: string }> = {
  en_attente:      { color: 'var(--amb)', bg: 'rgba(232,160,48,.12)', border: 'rgba(232,160,48,.25)' },
  acceptee:        { color: 'var(--blu)', bg: 'rgba(74,142,208,.12)', border: 'rgba(74,142,208,.25)' },
  en_route:        { color: 'var(--blu)', bg: 'rgba(74,142,208,.12)', border: 'rgba(74,142,208,.25)' },
  prise_en_charge: { color: 'var(--grn)', bg: 'rgba(60,196,124,.12)', border: 'rgba(60,196,124,.25)' },
  terminee:        { color: 'var(--t2)',  bg: 'var(--elevated)',     border: 'var(--t3)' },
  annulee:         { color: 'var(--red-txt)', bg: 'rgba(217,80,80,.12)', border: 'rgba(217,80,80,.25)' },
}

const STATUT_ORDER: StatutCourse[] = ['en_attente', 'acceptee', 'en_route', 'prise_en_charge', 'terminee']

export default function CourseActions({
  course,
  chauffeurs,
  sousTraitants,
  infosCourseTexte,
  className,
  limiteValidation,
}: {
  /** Terme d'encaissement lu chez Stripe, quand la carte est bloquee. */
  limiteValidation?: string | null
  course: {
    id: string
    statut: StatutCourse
    chauffeur_id: string | null
    prix_estime: number | null
    prix_final: number | null
    notes: string | null
    type_vehicule: TypeVehicule
    nb_passagers: number
    date_prevue: string
    date_debut: string | null
    date_fin: string | null
    created_at: string
    adresse_depart: string
    adresse_arrivee: string
    // Déclarés explicitement, et non lus via `(course as any)` : c'est ce
    // raccourci qui avait masqué leur absence et fait effacer les valeurs
    // existantes à l'enregistrement (2026-09-21).
    etapes: string[] | null
    num_vol_train: string | null
    terminal: string | null
    heure_arrivee_vol: string | null
    passager_prenom: string | null
    passager_nom: string | null
    passager_tel: string | null
    /** Ajouté le 2026-12-07 : affiché depuis toujours, modifiable depuis ce jour. */
    passager_email: string | null
    /** L'adresse vit dans un compte client : lecture seule ici. */
    email_dans_le_compte: boolean
    /** Pour mener d'un clic à la fiche où cette adresse se corrige. */
    client_id: string | null
    client: { nom: string; prenom: string; telephone: string | null; entreprise: string | null } | null
    chauffeur: { nom: string; prenom: string; telephone: string | null; vehicule: string } | null
    prix_sous_traitant: number | null
    sous_traitant_nom: string | null
    sous_traitant_id: string | null
    mode_paiement: string | null
    paiement_statut: string | null
    stripe_payment_intent_id: string | null
    paiement_a_bord: boolean
    prix_chauffeur: number | null
    stripe_payment_link: string | null
    contactTel: string | null
    contactEmail: string | null
  }
  chauffeurs: Array<{ id: string; nom: string; prenom: string; vehicule: string; statut: string; sous_traitant_id: string | null; sous_traitant_nom: string | null }>
  sousTraitants: Array<{ id: string; nom: string; telephone: string | null; email: string | null }>
  infosCourseTexte: string
  /* Posée par la fiche de course : sous 900 px, cette colonne d'actions passe
     avant le reste. Voir `admin/mobile.css`. */
  className?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [selectedChauffeur, setSelectedChauffeur] = useState(course.chauffeur_id ?? '')
  const [selectedST, setSelectedST] = useState(course.sous_traitant_id ?? '')
  const [prixSTInput, setPrixSTInput] = useState(course.prix_sous_traitant?.toString() ?? '')
  // ST verrouillé = auto-provient du chauffeur sélectionné (ne pas permettre override manuel)
  const [stLockedFromChauffeur, setStLockedFromChauffeur] = useState<{ id: string; nom: string } | null>(() => {
    if (!course.chauffeur_id) return null
    const c = chauffeurs.find(ch => ch.id === course.chauffeur_id)
    return c?.sous_traitant_id ? { id: c.sous_traitant_id, nom: c.sous_traitant_nom ?? '' } : null
  })

  // Quand on change de chauffeur → auto-lier son ST
  useEffect(() => {
    const c = chauffeurs.find(ch => ch.id === selectedChauffeur)
    if (c?.sous_traitant_id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedST(c.sous_traitant_id)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStLockedFromChauffeur({ id: c.sous_traitant_id, nom: c.sous_traitant_nom ?? '' })
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStLockedFromChauffeur(null)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (selectedChauffeur) setSelectedST('')
    }
  }, [selectedChauffeur])
  const [prixInput, setPrixInput] = useState(course.prix_final?.toString() ?? course.prix_estime?.toString() ?? '')
  const [prixChauffeurInput, setPrixChauffeurInput] = useState(course.prix_chauffeur?.toString() ?? '')
  const [notesInput, setNotesInput] = useState(course.notes ?? '')
  const [notesSaved, setNotesSaved] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [refundOpen, setRefundOpen] = useState(false)

  /* ── Grand Van : valider ou refuser une reservation bloquee ───────────── */
  const [refusOuvert, setRefusOuvert]           = useState(false)
  const [motifRefus, setMotifRefus]             = useState('')
  const [messageValidation, setMessageValidation] = useState<string | null>(null)

  /* Le montant REELLEMENT bloque : le prix final s'il existe, sinon
     l'estimation. C'est celui qui sera encaisse, donc celui qu'on annonce. */
  const montantBloque = course.prix_final ?? course.prix_estime ?? null

  /* Jours restants avant que Stripe libere la somme tout seul. Arrondi vers
     le BAS : annoncer « 2 jours » quand il en reste 1,8 ferait rater le
     terme. */
  const joursRestants = limiteValidation
    ? Math.floor((new Date(limiteValidation).getTime() - Date.now()) / 86400000)
    : null

  function handleValiderReservation() {
    startTransition(async () => {
      const r = await validerReservationAction(course.id)
      if (r.error) { setMessageValidation(`⚠ ${r.error}`); return }
      setMessageValidation(r.courrielEnvoye
        ? `✓ Encaisse${r.montant != null ? ` ${formaterMontant(r.montant)}` : ''} — le client a recu sa confirmation.`
        : `✓ Encaisse${r.montant != null ? ` ${formaterMontant(r.montant)}` : ''}, mais ⚠ LE CLIENT N'A PAS ETE PREVENU : contactez-le.`)
    })
  }

  function handleRefuserReservation() {
    startTransition(async () => {
      const r = await refuserReservationAction(course.id, motifRefus)
      if (r.error) { setMessageValidation(`⚠ ${r.error}`); return }
      setRefusOuvert(false)
      setMotifRefus('')
      setMessageValidation(r.courrielEnvoye
        ? '✓ Somme liberee — le client a ete prevenu, il ne sera pas debite.'
        : '✓ Somme liberee, mais ⚠ LE CLIENT N’A PAS ETE PREVENU : contactez-le.')
    })
  }
  const [refundError, setRefundError] = useState<string | null>(null)
  const [refundDone, setRefundDone] = useState<number | null>(null)
  const [payLink, setPayLink] = useState<string | null>(course.stripe_payment_link)
  const [payLinkError, setPayLinkError] = useState<string | null>(null)
  const [payLinkPending, setPayLinkPending] = useState(false)
  const [payLinkCopied, setPayLinkCopied] = useState(false)
  const [emailSent, setEmailSent] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [emailError, setEmailError] = useState<string | null>(null)

  // Envoi manuel des infos course à un chauffeur externe (sous-traitant ou contact ponctuel)
  const [sendMode, setSendMode] = useState<'sous_traitant' | 'ponctuel'>(sousTraitants.length > 0 ? 'sous_traitant' : 'ponctuel')
  const [sendSTId, setSendSTId] = useState('')
  const [adhocNom, setAdhocNom] = useState('')
  const [adhocTel, setAdhocTel] = useState('')
  const [adhocEmail, setAdhocEmail] = useState('')
  const [sendEmailStatus, setSendEmailStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [sendEmailError, setSendEmailError] = useState<string | null>(null)

  const selectedSTForSend = sousTraitants.find(st => st.id === sendSTId) ?? null
  const sendNom = sendMode === 'sous_traitant' ? (selectedSTForSend?.nom ?? null) : (adhocNom || null)
  const sendTel = sendMode === 'sous_traitant' ? selectedSTForSend?.telephone : adhocTel
  const sendEmail = sendMode === 'sous_traitant' ? selectedSTForSend?.email : adhocEmail

  const [editOpen, setEditOpen] = useState(false)
  // Le champ montre l'heure de Paris, pas la chaine brute de la base : sinon
  // l'exploitant voit une heure decalee, la corrige, et sa correction decale
  // la course pour de bon (retour de Mme Bouchard, 14:00 devenu 16:00).
  const [editDate, setEditDate] = useState(pourChampSaisie(course.date_prevue))
  const [editVehicule, setEditVehicule] = useState(course.type_vehicule as string)
  const [editPassagers, setEditPassagers] = useState(String(course.nb_passagers))
  const [editDepart, setEditDepart] = useState(course.adresse_depart)
  const [editArrivee, setEditArrivee] = useState(course.adresse_arrivee)
  // Ajoutés le 2026-09-21 : ces trois blocs se modifiaient nulle part une fois
  // la course créée, alors que ce sont les demandes les plus courantes au
  // téléphone — et que le chauffeur s'en sert sur le terrain (il appelle le
  // passager, suit le vol, passe par l'étape).
  const [editEtapes, setEditEtapes] = useState<string[]>(course.etapes ?? [])

  // Ce que coûteraient les arrêts saisis — affiché pendant l'appel, jamais
  // appliqué tout seul : le prix de la course reste la décision de l'exploitant.
  const [surcoutEtapes, setSurcoutEtapes] =
    useState<{ surcout: number; detourKm: number } | { error: string } | null>(null)
  useEffect(() => {
    const saisies = editEtapes.map(e => e.trim()).filter(Boolean)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saisies.length === 0) { setSurcoutEtapes(null); return }
    let vivant = true
    const t = setTimeout(async () => {
      const r = await estimerSurcoutEtapesAction(course.id, saisies).catch(() => ({ error: 'indisponible' }))
      if (vivant) setSurcoutEtapes(r)
    }, 900)
    return () => { vivant = false; clearTimeout(t) }
  }, [editEtapes, course.id])
  const [editVol, setEditVol] = useState(course.num_vol_train ?? '')
  const [editTerminal, setEditTerminal] = useState(course.terminal ?? '')
  const [editHeureVol, setEditHeureVol] = useState(course.heure_arrivee_vol ?? '')
  const [editPassPrenom, setEditPassPrenom] = useState(course.passager_prenom ?? '')
  const [editPassNom, setEditPassNom] = useState(course.passager_nom ?? '')
  const [editPassTel, setEditPassTel] = useState(course.passager_tel ?? '')
  const [editPassEmail, setEditPassEmail] = useState(course.passager_email ?? '')

  /* ── APRÈS UNE SAUVEGARDE : CE QUI A CHANGÉ, ET QUI PRÉVENIR ──────────────
     Rien ne part tout seul. Une modification se fait souvent par petites
     touches — on corrige l'adresse, on relit, on ajuste l'heure, on
     réenregistre — et un envoi à chaque sauvegarde inonderait un vrai client
     de messages contradictoires. L'exploitant voit donc le résumé, et
     décide. Mais il ne peut plus NE PAS voir la question : jusqu'au
     2026-12-07, une modification ne proposait rien du tout, et le chauffeur
     gardait une date périmée dans son planning. */
  const [suite, setSuite] = useState<ResultatModification | null>(null)
  const [prevenirClient, setPrevenirClient] = useState(false)
  const [prevenirChauffeur, setPrevenirChauffeur] = useState(false)
  const [envoiEtat, setEnvoiEtat] = useState<'idle' | 'envoi' | 'fait'>('idle')
  const [envoiBilan, setEnvoiBilan] = useState<string[] | null>(null)
  const [editError, setEditError] = useState<string | null>(null)
  const [editSaved, setEditSaved] = useState(false)

  const s = STATUT_STYLE[course.statut]
  const transitions = STATUT_TRANSITIONS[course.statut]
  const isTerminal = transitions.length === 0

  function run(fn: () => Promise<void>) {
    startTransition(async () => {
      await fn()
      router.refresh()
    })
  }

  const NEXT_LABEL: Partial<Record<StatutCourse, string>> = {
    acceptee:        'Marquer acceptée',
    en_route:        'Chauffeur en route',
    prise_en_charge: 'Client à bord',
    terminee:        'Terminer la course',
    en_attente:      'Remettre en attente',
    annulee:         'Annuler la course',
  }

  // Bouton principal = premier statut dans les transitions (hors annulée)
  const mainNext = transitions.find(t => t !== 'annulee') ?? null
  const canCancel = transitions.includes('annulee')
  const canReset = transitions.includes('en_attente') && course.statut !== 'en_attente'

  return (
    <div className={className} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* === STATUT === */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--gb)',
        borderRadius: 12, padding: '18px 20px',
      }}>
        <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 14 }}>
          Statut de la course
        </div>

        {/* Timeline */}
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 18, gap: 0 }}>
          {STATUT_ORDER.map((s_step, i) => {
            const idx = STATUT_ORDER.indexOf(course.statut)
            const done = course.statut === 'annulee' ? false : i < idx
            const active = course.statut === 'annulee' ? false : i === idx
            return (
              <div key={s_step} style={{ display: 'flex', alignItems: 'center', flex: i < 4 ? 1 : 'none' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <div style={{
                    width: 22, height: 22, borderRadius: '50%',
                    background: done ? 'var(--grn)' : active ? STATUT_STYLE[s_step].color : 'var(--elevated)',
                    border: `2px solid ${done ? 'var(--grn)' : active ? STATUT_STYLE[s_step].color : 'var(--t3)'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 9, fontWeight: 700, color: done || active ? 'var(--base)' : 'var(--t3)',
                  }}>
                    {done ? '✓' : i + 1}
                  </div>
                  <div style={{ fontSize: 8, color: done || active ? 'var(--t1)' : 'var(--t3)', textAlign: 'center', letterSpacing: '.02em' }}>
                    {['Attente', 'Acceptée', 'En route', 'À bord', 'Terminée'][i]}
                  </div>
                </div>
                {i < 4 && (
                  <div style={{
                    flex: 1, height: 2, margin: '0 4px', marginBottom: 16,
                    background: done ? 'var(--grn)' : 'var(--elevated)',
                  }} />
                )}
              </div>
            )
          })}
        </div>

        {course.statut === 'annulee' && (
          <div style={{
            padding: '10px 14px', borderRadius: 8,
            background: 'rgba(217,80,80,.1)', border: '1px solid rgba(217,80,80,.2)',
            color: 'var(--red-txt)', fontSize: 12, fontWeight: 500,
            marginBottom: 14,
          }}>
            Course annulée
          </div>
        )}

        {/* Bouton avancement principal */}
        {mainNext && (
          <button
            onClick={() => run(() => changerStatut(course.id, mainNext, course.chauffeur_id))}
            disabled={pending}
            style={{
              width: '100%', padding: '12px',
              borderRadius: 8, border: 'none',
              background: STATUT_STYLE[mainNext].color,
              color: 'var(--base)',
              fontSize: 12, fontWeight: 600, cursor: pending ? 'wait' : 'pointer',
              opacity: pending ? .6 : 1,
              fontFamily: 'var(--font-dm-sans), sans-serif',
              marginBottom: canCancel || canReset ? 8 : 0,
            }}
          >
            {NEXT_LABEL[mainNext] ?? `→ ${STATUT_COURSE_LABEL[mainNext]}`}
          </button>
        )}

        {/* Remettre en attente */}
        {canReset && course.statut === 'acceptee' && (
          <button
            onClick={() => run(() => changerStatut(course.id, 'en_attente', course.chauffeur_id))}
            disabled={pending}
            style={{
              width: '100%', padding: '9px', borderRadius: 8, marginBottom: 8,
              background: 'var(--elevated)', border: '1px solid var(--t3)',
              color: 'var(--t2)', fontSize: 11, cursor: pending ? 'wait' : 'pointer',
              fontFamily: 'var(--font-dm-sans), sans-serif',
            }}
          >
            Remettre en attente
          </button>
        )}

        {/* Annuler */}
        {canCancel && (
          <button
            onClick={() => {
              if (!confirm('Annuler cette course ? Cette action est définitive.')) return
              run(() => changerStatut(course.id, 'annulee', course.chauffeur_id))
            }}
            disabled={pending}
            style={{
              width: '100%', padding: '9px', borderRadius: 8,
              background: 'rgba(217,80,80,.08)', border: '1px solid rgba(217,80,80,.2)',
              color: 'var(--red-txt)', fontSize: 11, cursor: pending ? 'wait' : 'pointer',
              fontFamily: 'var(--font-dm-sans), sans-serif',
            }}
          >
            Annuler la course
          </button>
        )}

        {/* RACCOURCI VERS LA MODIFICATION.
            Le bloc « Modifier la course » est à 39 % de la hauteur de la fiche,
            mesuré le 2026-12-08 : il faut défiler pour le voir. Quand un client
            appelle pour changer son horaire, on n'a pas le temps de chercher.
            Ce raccourci ouvre le panneau ET y amène l'écran. */}
        {!isTerminal && (
          <button
            onClick={() => {
              setEditOpen(true); setEditError(null); setEditSaved(false)
              /* Le panneau s'ouvre au rendu suivant : on attend celui-ci avant
                 de défiler, sinon on viserait sa hauteur d'avant. */
              setTimeout(() => {
                document.getElementById('modifier-la-course')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }, 80)
            }}
            style={{
              width: '100%', padding: '9px', borderRadius: 8, marginTop: 8,
              background: 'transparent', border: '1px dashed rgba(201,168,76,.4)',
              color: 'var(--gold)', fontSize: 11, cursor: 'pointer',
              fontFamily: 'var(--font-dm-sans), sans-serif',
            }}
          >
            Modifier le trajet, la date ou le passager ↓
          </button>
        )}
      </div>

      {/* === CHAUFFEUR === */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--gb)',
        borderRadius: 12, padding: '18px 20px',
      }}>
        <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 12 }}>
          {course.chauffeur ? 'Chauffeur assigné' : 'Assigner un chauffeur'}
        </div>

        {course.chauffeur && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '10px 12px', borderRadius: 8,
            background: 'var(--elevated)', marginBottom: 10,
          }}>
            <div style={{
              width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
              background: 'linear-gradient(135deg,rgba(201,168,76,.2),rgba(201,168,76,.06))',
              border: '1px solid rgba(201,168,76,.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'var(--font-cormorant), serif',
              fontSize: 14, color: 'var(--gold)',
            }}>
              {course.chauffeur.prenom[0]}{course.chauffeur.nom[0]}
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--t1)' }}>
                {course.chauffeur.prenom} {course.chauffeur.nom}
              </div>
              <div style={{ fontSize: 10, color: 'var(--t2)' }}>{course.chauffeur.vehicule}</div>
              {course.chauffeur.telephone && (
                <a href={`tel:${course.chauffeur.telephone}`} style={{
                  fontSize: 10, color: 'var(--gold)', textDecoration: 'none',
                }}>
                  {course.chauffeur.telephone}
                </a>
              )}
            </div>
          </div>
        )}

        {!isTerminal && (
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              value={selectedChauffeur}
              onChange={e => setSelectedChauffeur(e.target.value)}
              style={{
                flex: 1, minWidth: 0, padding: '9px 12px',
                background: 'var(--elevated)', border: '1px solid var(--t3)',
                borderRadius: 8, color: selectedChauffeur ? 'var(--t1)' : 'var(--t3)',
                fontSize: 12, outline: 'none',
                fontFamily: 'var(--font-dm-sans), sans-serif',
              }}
            >
              <option value="">— Non assigné —</option>
              {chauffeurs.map(c => (
                <option key={c.id} value={c.id}>
                  {c.prenom} {c.nom} — {c.vehicule}
                  {c.sous_traitant_nom ? ` · ${c.sous_traitant_nom}` : ' · Owise'}
                  {c.statut === 'disponible' ? ' ✓' : c.statut === 'en_course' ? ' (en course)' : ' (hors ligne)'}
                </option>
              ))}
            </select>
            <button
              onClick={() => run(() => assignerChauffeur(course.id, selectedChauffeur || null))}
              disabled={pending || selectedChauffeur === (course.chauffeur_id ?? '')}
              style={{
                padding: '9px 14px', borderRadius: 8,
                background: 'var(--gold)', border: 'none',
                color: 'var(--base)', fontSize: 12, fontWeight: 600,
                cursor: pending ? 'wait' : 'pointer',
                opacity: (pending || selectedChauffeur === (course.chauffeur_id ?? '')) ? .4 : 1,
                fontFamily: 'var(--font-dm-sans), sans-serif',
                whiteSpace: 'nowrap',
              }}
            >
              {course.chauffeur ? 'Réassigner' : 'Assigner'}
            </button>
          </div>
        )}
      </div>

      {/* === SOUS-TRAITANT === */}
      {!isTerminal && (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--gb)', borderRadius: 12, padding: '18px 20px' }}>
          <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 12 }}>
            Sous-traitant
          </div>

          {/* Chauffeur Owise direct (salarié, pas de ST) — section verrouillée */}
          {selectedChauffeur && !stLockedFromChauffeur ? (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 12px', borderRadius: 8,
              background: 'var(--elevated)', border: '1px solid var(--t3)',
              opacity: 0.7,
            }}>
              <div style={{
                width: 28, height: 28, borderRadius: 7, flexShrink: 0,
                background: 'var(--floating)', border: '1px solid var(--t3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, color: 'var(--t3)',
              }}>
                O
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--t2)' }}>Chauffeur Owise direct</div>
                <div style={{ fontSize: 9, color: 'var(--t3)', letterSpacing: '.08em', textTransform: 'uppercase', marginTop: 1 }}>
                  Pas de sous-traitant
                </div>
              </div>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--t3)" strokeWidth={2.5}>
                <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>
              </svg>
            </div>
          ) : stLockedFromChauffeur ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '10px 12px', borderRadius: 8,
                background: 'rgba(201,168,76,.06)', border: '1px solid rgba(201,168,76,.2)',
              }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 7, flexShrink: 0,
                  background: 'rgba(201,168,76,.15)', border: '1px solid rgba(201,168,76,.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 12, color: 'var(--gold)',
                }}>
                  {stLockedFromChauffeur.nom.charAt(0).toUpperCase()}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--t1)' }}>{stLockedFromChauffeur.nom}</div>
                  <div style={{ fontSize: 9, color: 'var(--gold)', letterSpacing: '.08em', textTransform: 'uppercase', marginTop: 1 }}>
                    Lié au chauffeur assigné
                  </div>
                </div>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" strokeWidth={2.5}>
                  <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>
                </svg>
              </div>
              {/* Prix ST */}
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    type="number" min={0} step={0.5}
                    value={prixSTInput}
                    onChange={e => setPrixSTInput(e.target.value)}
                    placeholder="Prix ST (€)"
                    style={{
                      width: '100%', padding: '9px 30px 9px 12px',
                      background: 'var(--elevated)', border: '1px solid var(--t3)',
                      borderRadius: 8, color: 'var(--t1)', fontSize: 13,
                      fontFamily: 'var(--font-jetbrains), monospace',
                      outline: 'none', boxSizing: 'border-box',
                    }}
                  />
                  <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: 'var(--t3)' }}>€</span>
                </div>
                <button
                  onClick={() => run(() => assignerSousTraitant(course.id, stLockedFromChauffeur.id, prixSTInput ? parseFloat(prixSTInput) : null))}
                  disabled={pending}
                  style={{
                    padding: '9px 14px', borderRadius: 8, background: 'var(--gold)', border: 'none',
                    color: 'var(--base)', fontSize: 12, fontWeight: 600,
                    cursor: pending ? 'wait' : 'pointer', fontFamily: 'var(--font-dm-sans), sans-serif', whiteSpace: 'nowrap',
                  }}
                >
                  Sauver
                </button>
              </div>
            </div>
          ) : (
            /* ST manuel — aucun chauffeur ST assigné */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {sousTraitants.length > 0 ? (
                <>
                  <select
                    value={selectedST}
                    onChange={e => setSelectedST(e.target.value)}
                    style={{
                      width: '100%', padding: '9px 12px', minWidth: 0,
                      background: 'var(--elevated)', border: '1px solid var(--t3)',
                      borderRadius: 8, color: selectedST ? 'var(--t1)' : 'var(--t3)',
                      fontSize: 12, outline: 'none', fontFamily: 'var(--font-dm-sans), sans-serif',
                    }}
                  >
                    <option value="">— Aucun sous-traitant —</option>
                    {sousTraitants.map(st => (
                      <option key={st.id} value={st.id}>{st.nom}</option>
                    ))}
                  </select>
                  {selectedST && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <div style={{ position: 'relative', flex: 1 }}>
                        <input
                          type="number" min={0} step={0.5}
                          value={prixSTInput}
                          onChange={e => setPrixSTInput(e.target.value)}
                          placeholder="Prix ST (€)"
                          style={{
                            width: '100%', padding: '9px 30px 9px 12px',
                            background: 'var(--elevated)', border: '1px solid var(--t3)',
                            borderRadius: 8, color: 'var(--t1)', fontSize: 13,
                            fontFamily: 'var(--font-jetbrains), monospace',
                            outline: 'none', boxSizing: 'border-box',
                          }}
                        />
                        <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: 'var(--t3)' }}>€</span>
                      </div>
                      <button
                        onClick={() => run(() => assignerSousTraitant(course.id, selectedST || null, prixSTInput ? parseFloat(prixSTInput) : null))}
                        disabled={pending}
                        style={{
                          padding: '9px 14px', borderRadius: 8, background: 'var(--gold)', border: 'none',
                          color: 'var(--base)', fontSize: 12, fontWeight: 600,
                          cursor: pending ? 'wait' : 'pointer', fontFamily: 'var(--font-dm-sans), sans-serif', whiteSpace: 'nowrap',
                        }}
                      >
                        Assigner
                      </button>
                    </div>
                  )}
                  {!selectedST && course.sous_traitant_nom && (
                    <button
                      onClick={() => run(() => assignerSousTraitant(course.id, null, null))}
                      disabled={pending}
                      style={{
                        padding: '7px', borderRadius: 8, width: '100%',
                        background: 'transparent', border: '1px solid rgba(217,80,80,.25)',
                        color: 'var(--red-txt)', fontSize: 11, cursor: 'pointer',
                        fontFamily: 'var(--font-dm-sans), sans-serif',
                      }}
                    >
                      Retirer {course.sous_traitant_nom}
                    </button>
                  )}
                </>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--t3)', fontStyle: 'italic' }}>Aucun sous-traitant actif</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* === TARIFICATION === */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--gb)',
        borderRadius: 12, padding: '18px 20px',
      }}>
        <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 12 }}>
          Tarification
        </div>

        {course.prix_estime !== null && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 3 }}>Prix estimé</div>
            <div style={{
              fontFamily: 'var(--font-jetbrains), monospace',
              fontSize: 20, color: 'var(--t2)',
            }}>
              {formaterMontant(course.prix_estime)}
            </div>
          </div>
        )}

        <div>
          <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 6 }}>Prix final</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <input
                type="number"
                min={0}
                step={0.5}
                value={prixInput}
                onChange={e => setPrixInput(e.target.value)}
                placeholder="0.00"
                style={{
                  width: '100%', padding: '9px 30px 9px 12px',
                  background: 'var(--elevated)', border: '1px solid var(--t3)',
                  borderRadius: 8, color: 'var(--t1)', fontSize: 14,
                  fontFamily: 'var(--font-jetbrains), monospace',
                  outline: 'none', boxSizing: 'border-box',
                }}
              />
              <span style={{
                position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                fontSize: 12, color: 'var(--t3)',
              }}>€</span>
            </div>
            <button
              onClick={() => run(() => setPrixFinal(course.id, prixInput ? parseFloat(prixInput) : null))}
              disabled={pending}
              style={{
                padding: '9px 14px', borderRadius: 8,
                background: 'var(--elevated)', border: '1px solid var(--t3)',
                color: 'var(--t2)', fontSize: 12, cursor: pending ? 'wait' : 'pointer',
                fontFamily: 'var(--font-dm-sans), sans-serif',
                whiteSpace: 'nowrap',
              }}
            >
              Sauver
            </button>
          </div>
          {course.prix_final !== null && (
            <div style={{
              fontFamily: 'var(--font-jetbrains), monospace',
              fontSize: 22, color: 'var(--gold)', marginTop: 8, fontWeight: 500,
            }}>
              {formaterMontant(course.prix_final)}
            </div>
          )}
        </div>

        {/* Rémunération chauffeur */}
        {course.chauffeur_id && (
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(201,168,76,.08)' }}>
            <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 6, letterSpacing: '.1em', textTransform: 'uppercase' }}>
              Rémunération chauffeur
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={prixChauffeurInput}
                  onChange={e => setPrixChauffeurInput(e.target.value)}
                  placeholder="0.00"
                  style={{
                    width: '100%', padding: '9px 28px 9px 10px', borderRadius: 8,
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                    color: 'var(--t1)', fontSize: 13, outline: 'none',
                    fontFamily: 'var(--font-jetbrains), monospace',
                  }}
                />
                <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--t3)' }}>€</span>
              </div>
              <button
                onClick={() => run(() => setPrixChauffeur(course.id, prixChauffeurInput ? parseFloat(prixChauffeurInput) : null))}
                disabled={pending}
                style={{
                  padding: '9px 14px', borderRadius: 8,
                  background: 'var(--elevated)', border: '1px solid var(--t3)',
                  color: 'var(--t2)', fontSize: 12, cursor: pending ? 'wait' : 'pointer',
                  fontFamily: 'var(--font-dm-sans), sans-serif',
                  whiteSpace: 'nowrap',
                }}
              >
                Sauver
              </button>
            </div>
          </div>
        )}

        {/* Bloc sous-traitant : coût + marge */}
        {course.sous_traitant_nom && (
          <div style={{
            marginTop: 16, paddingTop: 14,
            borderTop: '1px solid rgba(201,168,76,.08)',
          }}>
            <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 10, letterSpacing: '.1em', textTransform: 'uppercase' }}>
              Sous-traitant · {course.sous_traitant_nom}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ background: 'var(--elevated)', borderRadius: 8, padding: '10px 12px' }}>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4 }}>Coût ST</div>
                <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 16, fontWeight: 600, color: 'var(--red-txt)' }}>
                  {course.prix_sous_traitant != null ? `${formaterMontant(course.prix_sous_traitant)}` : '—'}
                </div>
              </div>
              <div style={{ background: 'var(--elevated)', borderRadius: 8, padding: '10px 12px' }}>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4 }}>Marge Owise</div>
                {(() => {
                  const prixClient = course.prix_final ?? course.prix_estime
                  const marge = prixClient != null && course.prix_sous_traitant != null
                    ? prixClient - course.prix_sous_traitant : null
                  return (
                    <div style={{
                      fontFamily: 'var(--font-jetbrains), monospace', fontSize: 16, fontWeight: 600,
                      color: marge == null ? 'var(--t3)' : marge >= 0 ? 'var(--grn)' : 'var(--red)',
                    }}>
                      {marge != null ? `${formaterMontant(marge)}` : '—'}
                    </div>
                  )
                })()}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* === MODIFIER LA COURSE ===
          LE BLOC EST TOUJOURS LÀ, et c'est une correction du 2026-12-08.

          Avant, il était enveloppé dans `{!isTerminal && …}` : sur une course
          terminée ou annulée, il disparaissait SANS UN MOT. L'exploitant a
          cherché le bouton sur plusieurs fiches sans le trouver et a conclu
          que la fonction n'existait pas.

          Et ce n'était pas un cas rare : mesuré le même jour sur les 40
          dernières courses, 36 étaient « terminée ». Il tombait presque
          toujours sur le cas muet.

          On ne devine pas une absence. Le bloc reste, et il DIT pourquoi il
          est fermé. */}
      <div id="modifier-la-course" style={{ background: 'var(--surface)', border: '1px solid var(--gb)', borderRadius: 12, padding: '18px 20px', scrollMarginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: editOpen ? 14 : 0 }}>
            <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)' }}>
              Modifier la course
            </div>
            {isTerminal ? (
              <span style={{
                fontSize: 11, padding: '5px 12px', borderRadius: 6,
                border: '1px solid var(--gb)', color: 'var(--t3)',
                fontFamily: 'var(--font-dm-sans), sans-serif',
              }}>
                {course.statut === 'annulee' ? 'Course annulée' : 'Course terminée'}
              </span>
            ) : (
              <button
                onClick={() => { setEditOpen(!editOpen); setEditError(null); setEditSaved(false) }}
                style={{
                  /* Plus grand et plein, et non un filet discret : il était à
                     39 % de la hauteur de la fiche et se confondait avec le
                     décor. Mesuré à l'écran le 2026-12-08. */
                  fontSize: 12.5, fontWeight: 600, padding: '8px 18px', borderRadius: 8, cursor: 'pointer',
                  background: editOpen ? 'var(--elevated)' : 'var(--gold)',
                  border: `1px solid ${editOpen ? 'var(--t3)' : 'var(--gold)'}`,
                  color: editOpen ? 'var(--t2)' : 'var(--base)',
                  fontFamily: 'var(--font-dm-sans), sans-serif',
                }}
              >
                {editOpen ? 'Fermer' : 'Modifier'}
              </button>
            )}
          </div>

          {isTerminal && (
            <div style={{ fontSize: 11.5, color: 'var(--t2)', lineHeight: 1.6, marginTop: 10 }}>
              {course.statut === 'annulee'
                ? 'Cette course est annulée : elle ne se modifie plus. Une course annulée reste telle quelle, pour que l’historique dise ce qui s’est réellement passé.'
                : 'Cette course est terminée : elle ne se modifie plus. Pour changer une course, ouvrez-la tant qu’elle est en attente, acceptée, en route ou en prise en charge.'}
            </div>
          )}

          {editOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Date & heure */}
              <div>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>Date & heure</div>
                <input
                  type="datetime-local"
                  value={editDate}
                  onChange={e => setEditDate(e.target.value)}
                  style={{
                    width: '100%', padding: '9px 12px', boxSizing: 'border-box',
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                    borderRadius: 8, color: 'var(--t1)', fontSize: 12, outline: 'none',
                    fontFamily: 'var(--font-dm-sans), sans-serif',
                    colorScheme: 'dark',
                  }}
                />
              </div>

              {/* Véhicule + Passagers */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>Véhicule</div>
                  {/* LES OPTIONS VIENNENT DE LA GAMME, et portent les valeurs
                      que la BASE emploie.

                      DÉFAUT MESURÉ EN PRODUCTION LE 2026-12-08. Les trois
                      options étaient écrites à la main : « berline »,
                      « berline_premium », « van ». Or la base stocke `van_7`
                      et `grand_van_8` (voir src/lib/vehicule.ts), et le Grand
                      Van n'était pas proposé du tout.

                      Conséquence : une course en van ou en grand van ouvrait
                      ce menu sur « Berline » — aucune option ne correspondait.
                      L'exploitant venu changer une heure enregistrait, et
                      RÉTROGRADAIT le véhicule sans le voir. Le client payait
                      un van et voyait arriver une berline.

                      Dériver de `GAMME` règle les deux : les quatre véhicules
                      sont là, et leurs valeurs sont celles de la base. */}
                  <select
                    value={vehiculeAffichable(editVehicule)}
                    onChange={e => setEditVehicule(e.target.value)}
                    style={{
                      width: '100%', padding: '9px 12px',
                      background: 'var(--elevated)', border: '1px solid var(--t3)',
                      borderRadius: 8, color: 'var(--t1)', fontSize: 12, outline: 'none',
                      fontFamily: 'var(--font-dm-sans), sans-serif',
                    }}
                  >
                    {GAMME.map(v => (
                      <option key={v.valeurBase} value={v.valeurBase}>{v.nom}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>Passagers</div>
                  <input
                    type="number" min={1} max={7}
                    value={editPassagers}
                    onChange={e => setEditPassagers(e.target.value)}
                    style={{
                      width: '100%', padding: '9px 12px', boxSizing: 'border-box',
                      background: 'var(--elevated)', border: '1px solid var(--t3)',
                      borderRadius: 8, color: 'var(--t1)', fontSize: 12, outline: 'none',
                      fontFamily: 'var(--font-dm-sans), sans-serif',
                    }}
                  />
                </div>
              </div>

              {/* Départ */}
              <div>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>Adresse de départ</div>
                <input
                  type="text"
                  value={editDepart}
                  onChange={e => setEditDepart(e.target.value)}
                  style={{
                    width: '100%', padding: '9px 12px', boxSizing: 'border-box',
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                    borderRadius: 8, color: 'var(--t1)', fontSize: 12, outline: 'none',
                    fontFamily: 'var(--font-dm-sans), sans-serif',
                  }}
                />
              </div>

              {/* Arrivée */}
              <div>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>Adresse d&apos;arrivée</div>
                <input
                  type="text"
                  value={editArrivee}
                  onChange={e => setEditArrivee(e.target.value)}
                  style={{
                    width: '100%', padding: '9px 12px', boxSizing: 'border-box',
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                    borderRadius: 8, color: 'var(--t1)', fontSize: 12, outline: 'none',
                    fontFamily: 'var(--font-dm-sans), sans-serif',
                  }}
                />
              </div>

              {/* Étapes intermédiaires */}
              <div>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>
                  Étapes en chemin
                </div>
                {editEtapes.map((etape, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                    <input
                      type="text"
                      value={etape}
                      placeholder={`Adresse de l'étape ${i + 1}`}
                      onChange={e => setEditEtapes(editEtapes.map((v, j) => j === i ? e.target.value : v))}
                      style={champStyle}
                    />
                    <button
                      onClick={() => setEditEtapes(editEtapes.filter((_, j) => j !== i))}
                      title="Retirer cette étape"
                      style={{
                        padding: '0 12px', borderRadius: 8, cursor: 'pointer', flexShrink: 0,
                        background: 'rgba(217,84,84,.08)', border: '1px solid rgba(217,84,84,.2)',
                        color: 'var(--red-txt)', fontSize: 14, lineHeight: 1,
                      }}
                    >×</button>
                  </div>
                ))}
                {surcoutEtapes && (
                  <div style={{
                    fontSize: 11, lineHeight: 1.5, padding: '7px 10px', marginBottom: 6, borderRadius: 8,
                    background: 'rgba(201,168,76,.06)', border: '1px solid var(--gb)', color: 'var(--t2)',
                  }}>
                    {'error' in surcoutEtapes
                      ? `Surcoût non calculable (${surcoutEtapes.error}).`
                      : <>Ces arrêts valent <strong style={{ color: 'var(--gold)' }}>+{surcoutEtapes.surcout} €</strong>{' '}
                          ({surcoutEtapes.detourKm} km de détour + frais). Le prix de la course ne change pas tout seul :
                          reportez-le dans « Prix final » si vous l&apos;appliquez.</>}
                  </div>
                )}
                {editEtapes.length < 2 && (
                  <button
                    onClick={() => setEditEtapes([...editEtapes, ''])}
                    style={{
                      width: '100%', padding: '8px', borderRadius: 8, cursor: 'pointer',
                      background: 'rgba(201,168,76,.06)', border: '1px dashed rgba(201,168,76,.3)',
                      color: 'var(--gold)', fontSize: 11,
                      fontFamily: 'var(--font-dm-sans), sans-serif',
                    }}
                  >+ Ajouter une étape</button>
                )}
              </div>

              {/* Vol / train */}
              <div style={{ borderTop: '1px solid var(--gb)', paddingTop: 10 }}>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>
                  Vol / train
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 6 }}>
                  <input type="text" value={editVol} placeholder="N° (AF1077)"
                    onChange={e => setEditVol(e.target.value)} style={champStyle} />
                  <input type="text" value={editHeureVol} placeholder="Arrivée (18:25)"
                    onChange={e => setEditHeureVol(e.target.value)} style={champStyle} />
                </div>
                <input type="text" value={editTerminal} placeholder="Terminal / voie (T2F Marrakech)"
                  onChange={e => setEditTerminal(e.target.value)} style={champStyle} />
              </div>

              {/* Passager transporté — ce n'est pas toujours celui qui réserve,
                  et c'est ce numéro que le chauffeur appelle en arrivant. */}
              <div style={{ borderTop: '1px solid var(--gb)', paddingTop: 10 }}>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>
                  Passager transporté
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 6 }}>
                  <input type="text" value={editPassPrenom} placeholder="Prénom"
                    onChange={e => setEditPassPrenom(e.target.value)} style={champStyle} />
                  <input type="text" value={editPassNom} placeholder="Nom"
                    onChange={e => setEditPassNom(e.target.value)} style={champStyle} />
                </div>
                <input type="tel" value={editPassTel} placeholder="Téléphone du passager"
                  onChange={e => setEditPassTel(e.target.value)} style={champStyle} />
              </div>

              {/* ── ADRESSE E-MAIL DU CLIENT ────────────────────────────────
                  Le champ qui manquait. Un client n'a jamais reçu aucune de
                  ses confirmations parce que son adresse portait une faute de
                  frappe, visible à l'écran et impossible à corriger : il a
                  fallu intervenir à la main dans la base de production.
                  C'est aussi le seul champ dont la correction justifie à elle
                  seule un envoi — jusque-là, le client n'avait RIEN reçu. */}
              <div style={{ borderTop: '1px solid var(--gb)', paddingTop: 10 }}>
                <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 4, letterSpacing: '.1em', textTransform: 'uppercase' }}>
                  Adresse e-mail du client
                </div>
                {course.email_dans_le_compte ? (
                  <div style={{
                    fontSize: 11, lineHeight: 1.5, padding: '8px 10px', borderRadius: 8,
                    background: 'var(--elevated)', border: '1px solid var(--t3)', color: 'var(--t2)',
                  }}>
                    {course.contactEmail ?? '—'}
                    <div style={{ marginTop: 4, color: 'var(--t3)' }}>
                      Cette course est rattachée à un compte client : l&apos;adresse se corrige
                      sur la fiche du client, pas ici — sinon la même personne aurait deux adresses.
                      {' '}
                      {/* L'adresse affichée ci-dessus vient du COMPTE, pas de la
                          course. Le 2026-12-07, les deux différaient : la course
                          portait la bonne, le compte gardait la faute de frappe,
                          et c'est le compte que servent les reçus de fin de
                          course et les réinitialisations de mot de passe. Ce lien
                          est là pour qu'on aille la corriger au bon endroit. */}
                      {course.client_id && (
                        <Link
                          href={`/admin/clients/${course.client_id}`}
                          style={{ color: 'var(--gold)', textDecoration: 'underline' }}
                        >
                          Ouvrir la fiche du client
                        </Link>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <input
                      type="email" value={editPassEmail} placeholder="prenom.nom@exemple.fr"
                      onChange={e => setEditPassEmail(e.target.value)} style={champStyle}
                    />
                    <div style={{ fontSize: 10, color: 'var(--t3)', marginTop: 4, lineHeight: 1.5 }}>
                      C&apos;est à cette adresse que partent les confirmations. Une faute de frappe
                      ici, et le client ne reçoit rien — sans que personne ne le sache.
                    </div>
                  </>
                )}
              </div>

              {editError && (
                <div style={{ fontSize: 11, color: 'var(--red-txt)', padding: '6px 10px', borderRadius: 6, background: 'rgba(217,84,84,.1)' }}>
                  {editError}
                </div>
              )}

              <button
                onClick={() => {
                  setEditError(null); setEditSaved(false)
                  setSuite(null); setEnvoiBilan(null); setEnvoiEtat('idle')
                  startTransition(async () => {
                    const res = await modifierCourseDetails(course.id, {
                      date_prevue:    editDate,
                      type_vehicule:  editVehicule,
                      nb_passagers:   parseInt(editPassagers) || 1,
                      adresse_depart: editDepart,
                      adresse_arrivee: editArrivee,
                      etapes:            editEtapes,
                      num_vol_train:     editVol,
                      terminal:          editTerminal,
                      heure_arrivee_vol: editHeureVol,
                      passager_prenom:   editPassPrenom,
                      passager_nom:      editPassNom,
                      passager_tel:      editPassTel,
                      passager_email:    editPassEmail,
                    })
                    if (res?.error) { setEditError(res.error); return }
                    setEditSaved(true)
                    setEditOpen(false)
                    /* Les cases sont pré-cochées sur ce que le changement
                       concerne vraiment, et seulement si le destinataire est
                       joignable. Pré-cocher un envoi impossible ferait croire
                       qu'il est parti. */
                    setSuite(res)
                    setPrevenirClient(!!res.client?.concerne && !!res.client?.possible)
                    setPrevenirChauffeur(!!res.chauffeur?.concerne && !!res.chauffeur?.possible)
                    router.refresh()
                  })
                }}
                disabled={pending}
                style={{
                  width: '100%', padding: '10px', borderRadius: 8, border: 'none', cursor: pending ? 'wait' : 'pointer',
                  background: editSaved ? 'rgba(61,184,122,.15)' : 'var(--gold)',
                  color: editSaved ? 'var(--grn)' : 'var(--base)',
                  fontSize: 12, fontWeight: 600,
                  fontFamily: 'var(--font-dm-sans), sans-serif',
                  opacity: pending ? .6 : 1,
                }}
              >
                {pending ? 'Sauvegarde…' : 'Sauvegarder les modifications'}
              </button>
            </div>
          )}

          {/* ══ APRÈS LA SAUVEGARDE : PRÉVENIR LE CLIENT ET LE CHAUFFEUR ════
              Ce panneau est la réponse au dossier du 2026-12-07. Deux courses
              réelles y ont été modifiées trois fois de suite ; à aucun moment
              le logiciel n'a proposé d'en avertir qui que ce soit. Le client
              gardait une confirmation fausse, le chauffeur une date périmée.

              Les textes envoyés viennent des fonctions du projet, jamais
              d'une phrase écrite ici : règle du projet, née d'un numéro de
              téléphone inventé parti à une vraie cliente. */}
          {suite && (
            <div style={{
              marginTop: 14, padding: '12px 14px', borderRadius: 10,
              background: 'rgba(201,168,76,.05)', border: '1px solid var(--gb)',
            }}>
              {suite.changements && suite.changements.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--t2)', lineHeight: 1.6 }}>
                  Enregistré — mais <strong>rien n&apos;a changé</strong>. Aucun avis à envoyer :
                  inutile de déranger le client ou le chauffeur pour une course identique.
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 8 }}>
                    Ce qui a changé
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                    {suite.changements?.map(c => (
                      <div key={c.champ} style={{ fontSize: 11.5, lineHeight: 1.5 }}>
                        <div style={{ color: 'var(--t3)', fontSize: 10 }}>{c.libelle}</div>
                        <div style={{ color: 'var(--t2)' }}>
                          <span style={{ textDecoration: 'line-through', opacity: .6 }}>
                            {c.avant || '(vide)'}
                          </span>
                          {' → '}
                          <strong style={{ color: 'var(--gold)' }}>{c.apres || '(vide)'}</strong>
                        </div>
                      </div>
                    ))}
                  </div>

                  {envoiBilan ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {envoiBilan.map((l, i) => (
                        <div key={i} style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--t2)' }}>{l}</div>
                      ))}
                    </div>
                  ) : (
                    <>
                      <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 8 }}>
                        Qui prévenir
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                        <label style={{
                          display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 11.5, lineHeight: 1.5,
                          color: suite.client?.possible ? 'var(--t1)' : 'var(--t3)',
                          cursor: suite.client?.possible ? 'pointer' : 'not-allowed',
                        }}>
                          <input
                            type="checkbox"
                            checked={prevenirClient}
                            disabled={!suite.client?.possible}
                            onChange={e => setPrevenirClient(e.target.checked)}
                            style={{ marginTop: 2, accentColor: 'var(--gold)' }}
                          />
                          <span>
                            Le client — il reçoit une confirmation à jour
                            <div style={{ color: 'var(--t3)', fontSize: 10.5 }}>
                              {suite.client?.possible
                                ? suite.client.email
                                : 'Aucune adresse e-mail connue : renseignez-la ci-dessus pour pouvoir le prévenir.'}
                            </div>
                            {/* L'ALLER-RETOUR, ANNONCÉ AVANT L'ENVOI.
                                Un aller-retour est deux courses que rien ne
                                relie en base. Sans ce rappel, l'exploitant
                                croit n'envoyer qu'un trajet — ou, pire, croit
                                en envoyer deux quand le retour n'a pas été
                                reconnu. Il doit voir la date trouvée pour la
                                vérifier lui-même. */}
                            {suite.client?.possible && (
                              <div style={{ color: 'var(--gold)', fontSize: 10.5, marginTop: 2 }}>
                                {suite.client.retourLe
                                  ? `Le retour du ${new Date(suite.client.retourLe).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} sera joint au même message.`
                                  : 'Aucun trajet retour apparié : le message ne parlera que de cette course.'}
                              </div>
                            )}
                          </span>
                        </label>

                        <label style={{
                          display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 11.5, lineHeight: 1.5,
                          color: suite.chauffeur?.possible ? 'var(--t1)' : 'var(--t3)',
                          cursor: suite.chauffeur?.possible ? 'pointer' : 'not-allowed',
                        }}>
                          <input
                            type="checkbox"
                            checked={prevenirChauffeur}
                            disabled={!suite.chauffeur?.possible}
                            onChange={e => setPrevenirChauffeur(e.target.checked)}
                            style={{ marginTop: 2, accentColor: 'var(--gold)' }}
                          />
                          <span>
                            Le chauffeur affecté — sujet « MODIFIÉ », qu&apos;il repère dans sa liste
                            <div style={{ color: 'var(--t3)', fontSize: 10.5 }}>
                              {suite.chauffeur?.possible
                                ? `${suite.chauffeur.nom ?? 'Chauffeur'} · ${suite.chauffeur.email}`
                                : course.chauffeur_id
                                  ? 'Ce chauffeur n’a pas d’adresse e-mail enregistrée.'
                                  : 'Aucun chauffeur affecté à cette course.'}
                            </div>
                          </span>
                        </label>
                      </div>

                      <button
                        onClick={() => {
                          setEnvoiEtat('envoi')
                          startTransition(async () => {
                            const r = await prevenirApresModificationAction(
                              course.id,
                              suite.modificationId ?? null,
                              (suite.changements ?? []).map(c => c.champ),
                              { client: prevenirClient, chauffeur: prevenirChauffeur },
                            )
                            const lignes: string[] = []
                            if (r.error) lignes.push(`Échec : ${r.error}`)
                            /* Le bilan dit ce que l'ENVOI a répondu, jamais ce
                               que le clic a demandé. Un bouton pressé ne prouve
                               pas qu'un message est parti. */
                            if (prevenirClient) {
                              lignes.push(r.clientEnvoye
                                ? `Client prévenu à ${r.clientEmail}${r.retourInclus ? ', aller et retour dans le même message' : ''}.`
                                : `Client NON prévenu${r.clientEmail ? ` (${r.clientEmail} a été refusée)` : ' : aucune adresse connue'}.`)
                            }
                            if (prevenirChauffeur) {
                              lignes.push(r.chauffeurEnvoye
                                ? `Chauffeur prévenu à ${r.chauffeurEmail}.`
                                : `Chauffeur NON prévenu${r.chauffeurEmail ? ` (${r.chauffeurEmail} a été refusée)` : ' : aucune adresse connue'}.`)
                            }
                            setEnvoiBilan(lignes)
                            setEnvoiEtat('fait')
                            router.refresh()
                          })
                        }}
                        disabled={pending || envoiEtat === 'envoi' || (!prevenirClient && !prevenirChauffeur)}
                        style={{
                          width: '100%', padding: '10px', borderRadius: 8, border: 'none',
                          cursor: (!prevenirClient && !prevenirChauffeur) ? 'not-allowed' : pending ? 'wait' : 'pointer',
                          background: (!prevenirClient && !prevenirChauffeur) ? 'var(--elevated)' : 'var(--gold)',
                          color: (!prevenirClient && !prevenirChauffeur) ? 'var(--t3)' : 'var(--base)',
                          fontSize: 12, fontWeight: 600,
                          fontFamily: 'var(--font-dm-sans), sans-serif',
                          opacity: pending ? .6 : 1,
                        }}
                      >
                        {envoiEtat === 'envoi'
                          ? 'Envoi…'
                          : (!prevenirClient && !prevenirChauffeur)
                            ? 'Personne à prévenir'
                            : 'Envoyer l’avis de modification'}
                      </button>
                      <div style={{ fontSize: 10, color: 'var(--t3)', marginTop: 6, lineHeight: 1.5 }}>
                        Rien ne part sans ce bouton. La course est déjà enregistrée.
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
      </div>

      {/* === NOTES === */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--gb)',
        borderRadius: 12, padding: '18px 20px',
      }}>
        <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 10 }}>
          Notes internes
        </div>
        <textarea
          value={notesInput}
          onChange={e => { setNotesInput(e.target.value); setNotesSaved(false) }}
          rows={4}
          placeholder="Instructions, références, consignes chauffeur..."
          style={{
            width: '100%', padding: '10px 12px',
            background: 'var(--elevated)', border: '1px solid var(--t3)',
            borderRadius: 8, color: 'var(--t1)', fontSize: 12,
            resize: 'vertical', outline: 'none',
            fontFamily: 'var(--font-dm-sans), sans-serif',
            boxSizing: 'border-box',
          }}
        />
        <button
          onClick={() => run(async () => {
            await modifierNotes(course.id, notesInput)
            setNotesSaved(true)
          })}
          disabled={pending}
          style={{
            marginTop: 8, padding: '8px 16px', borderRadius: 7,
            background: notesSaved ? 'rgba(60,196,124,.15)' : 'var(--elevated)',
            border: `1px solid ${notesSaved ? 'rgba(60,196,124,.3)' : 'var(--t3)'}`,
            color: notesSaved ? 'var(--grn)' : 'var(--t2)',
            fontSize: 11, cursor: pending ? 'wait' : 'pointer',
            fontFamily: 'var(--font-dm-sans), sans-serif',
          }}
        >
          {notesSaved ? '✓ Sauvegardé' : 'Sauvegarder les notes'}
        </button>
      </div>

      {/* Paiement à bord */}
      <div style={{
        background: 'var(--surface)', border: '1px solid rgba(201,168,76,.15)',
        borderRadius: 12, padding: '14px 20px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--t1)', marginBottom: 2 }}>
            Paiement à bord
          </div>
          <div style={{ fontSize: 10, color: 'var(--t3)' }}>
            {course.paiement_a_bord
              ? 'Le chauffeur voit le montant et encaisse en cours de route'
              : 'Le montant est masqué au chauffeur'}
          </div>
        </div>
        <button
          onClick={() => startTransition(async () => {
            await togglePaiementABord(course.id, !course.paiement_a_bord)
            router.refresh()
          })}
          disabled={pending}
          style={{
            position: 'relative', width: 40, height: 22, borderRadius: 11,
            background: course.paiement_a_bord ? 'var(--gold)' : 'var(--t3)',
            border: 'none', cursor: pending ? 'default' : 'pointer',
            transition: 'background .2s', flexShrink: 0,
            opacity: pending ? 0.6 : 1,
          }}
        >
          <span style={{
            position: 'absolute', top: 3, left: course.paiement_a_bord ? 21 : 3,
            width: 16, height: 16, borderRadius: '50%', background: 'var(--surface)',
            transition: 'left .2s', display: 'block',
          }} />
        </button>
      </div>

      {!(course.mode_paiement === 'stripe' && course.stripe_payment_intent_id) && (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--gb)',
          borderRadius: 12, padding: '18px 20px',
        }}>
          <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 12, opacity: .7 }}>
            Lien de paiement (téléphone / WhatsApp)
          </div>

          {!payLink ? (
            <>
              <p style={{ fontSize: 12, color: 'var(--t2)', lineHeight: 1.5, marginBottom: 12 }}>
                Génère un lien Stripe pour le montant de cette course, à envoyer par email ou WhatsApp à un client qui a réservé par téléphone.
              </p>
              {payLinkError && (
                <div style={{ fontSize: 11, color: 'var(--red-txt)', padding: '6px 10px', borderRadius: 6, background: 'rgba(217,84,84,.1)', marginBottom: 10 }}>
                  {payLinkError}
                </div>
              )}
              <button
                onClick={() => {
                  setPayLinkPending(true)
                  setPayLinkError(null)
                  startTransition(async () => {
                    const res = await genererLienPaiementAction(course.id)
                    setPayLinkPending(false)
                    if (res?.error) { setPayLinkError(res.error); return }
                    if (res?.url) setPayLink(res.url)
                  })
                }}
                disabled={payLinkPending}
                style={{
                  width: '100%', padding: '9px 16px', borderRadius: 8, cursor: payLinkPending ? 'wait' : 'pointer',
                  background: 'rgba(201,168,76,.08)', border: '1px solid rgba(201,168,76,.3)',
                  color: 'var(--gold)', fontSize: 12, fontWeight: 500,
                  fontFamily: 'var(--font-dm-sans), sans-serif',
                }}
              >
                {payLinkPending ? 'Génération…' : 'Générer le lien de paiement'}
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{
                fontSize: 11, color: 'var(--t2)', wordBreak: 'break-all',
                background: 'var(--elevated)', border: '1px solid var(--t3)', borderRadius: 8, padding: '8px 10px',
                fontFamily: 'var(--font-jetbrains), monospace',
              }}>
                {payLink}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(payLink)
                    setPayLinkCopied(true)
                    setTimeout(() => setPayLinkCopied(false), 2000)
                  }}
                  style={{
                    flex: 1, minWidth: 90, padding: '9px', borderRadius: 7, cursor: 'pointer',
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                    color: 'var(--t1)', fontSize: 12, fontFamily: 'var(--font-dm-sans), sans-serif',
                  }}
                >
                  {payLinkCopied ? '✓ Copié' : 'Copier'}
                </button>

                {course.contactTel && (
                  <a
                    href={`https://wa.me/${course.contactTel.replace(/[^\d]/g, '').replace(/^0/, '33')}?text=${encodeURIComponent(
                      `Bonjour, voici le lien pour régler votre course OWISE (réf #${course.id.slice(-6).toUpperCase()}) : ${payLink}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      flex: 1, minWidth: 90, padding: '9px', borderRadius: 7, textAlign: 'center',
                      background: 'rgba(61,184,122,.1)', border: '1px solid rgba(61,184,122,.3)',
                      color: 'var(--grn)', fontSize: 12, fontWeight: 500, textDecoration: 'none',
                      fontFamily: 'var(--font-dm-sans), sans-serif',
                    }}
                  >
                    WhatsApp
                  </a>
                )}

                {course.contactEmail && (
                  <button
                    onClick={() => {
                      setEmailSent('sending')
                      setEmailError(null)
                      startTransition(async () => {
                        const res = await envoyerLienPaiementEmailAction(course.id)
                        if (res?.error) { setEmailSent('error'); setEmailError(res.error); return }
                        setEmailSent('sent')
                      })
                    }}
                    disabled={emailSent === 'sending'}
                    style={{
                      flex: 1, minWidth: 90, padding: '9px', borderRadius: 7, cursor: emailSent === 'sending' ? 'wait' : 'pointer',
                      background: 'rgba(74,142,208,.1)', border: '1px solid rgba(74,142,208,.3)',
                      color: 'var(--blu)', fontSize: 12, fontWeight: 500,
                      fontFamily: 'var(--font-dm-sans), sans-serif',
                    }}
                  >
                    {emailSent === 'sending' ? 'Envoi…' : emailSent === 'sent' ? '✓ Envoyé' : 'Email'}
                  </button>
                )}
              </div>
              {!course.contactTel && !course.contactEmail && (
                <div style={{ fontSize: 11, color: 'var(--t3)' }}>
                  Aucun téléphone ni email connu pour cette course — copiez le lien manuellement.
                </div>
              )}
              {emailError && (
                <div style={{ fontSize: 11, color: 'var(--red-txt)' }}>{emailError}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Envoyer les infos course à un chauffeur externe (aucun chauffeur interne dispo) */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--gb)',
        borderRadius: 12, padding: '18px 20px',
      }}>
        <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 12, opacity: .7 }}>
          Infos course pour un chauffeur externe
        </div>
        <p style={{ fontSize: 12, color: 'var(--t2)', lineHeight: 1.5, marginBottom: 12 }}>
          Aucun chauffeur interne disponible ? Envoyez le trajet, l'horaire et les infos passager à un sous-traitant ou un chauffeur ponctuel — {course.paiement_a_bord ? 'le prix est inclus (paiement à bord activé)' : 'le prix n\'est pas inclus (paiement à bord désactivé)'}.
        </p>

        {sousTraitants.length > 0 && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            {(['sous_traitant', 'ponctuel'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setSendMode(mode)}
                style={{
                  padding: '6px 14px', borderRadius: 7, cursor: 'pointer',
                  fontFamily: 'var(--font-dm-sans), sans-serif', fontSize: 12, fontWeight: sendMode === mode ? 600 : 400,
                  border: `1px solid ${sendMode === mode ? 'rgba(201,168,76,.5)' : 'var(--t3)'}`,
                  background: sendMode === mode ? 'rgba(201,168,76,.1)' : 'var(--elevated)',
                  color: sendMode === mode ? 'var(--gold)' : 'var(--t2)',
                }}
              >
                {mode === 'sous_traitant' ? 'Sous-traitant' : 'Contact ponctuel'}
              </button>
            ))}
          </div>
        )}

        {sendMode === 'sous_traitant' ? (
          <div style={{ marginBottom: 12 }}>
            <select
              value={sendSTId}
              onChange={e => setSendSTId(e.target.value)}
              style={{
                width: '100%', padding: '9px 12px', borderRadius: 8,
                background: 'var(--elevated)', border: '1px solid var(--t3)',
                color: 'var(--t1)', fontSize: 12, fontFamily: 'var(--font-dm-sans), sans-serif',
              }}
            >
              <option value="">— Choisir un sous-traitant —</option>
              {sousTraitants.map(st => (
                <option key={st.id} value={st.id}>{st.nom}</option>
              ))}
            </select>
            {selectedSTForSend && (
              <div style={{ fontSize: 10.5, color: 'var(--t3)', marginTop: 6 }}>
                {selectedSTForSend.telephone ?? 'Pas de téléphone'} · {selectedSTForSend.email ?? 'Pas d\'email'}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            <input
              value={adhocNom} onChange={e => setAdhocNom(e.target.value)}
              placeholder="Nom du chauffeur (optionnel)"
              style={{
                padding: '9px 12px', borderRadius: 8,
                background: 'var(--elevated)', border: '1px solid var(--t3)',
                color: 'var(--t1)', fontSize: 12, fontFamily: 'var(--font-dm-sans), sans-serif',
              }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                value={adhocTel} onChange={e => setAdhocTel(e.target.value)}
                placeholder="06 XX XX XX XX" type="tel"
                style={{
                  padding: '9px 12px', borderRadius: 8,
                  background: 'var(--elevated)', border: '1px solid var(--t3)',
                  color: 'var(--t1)', fontSize: 12, fontFamily: 'var(--font-jetbrains), monospace',
                }}
              />
              <input
                value={adhocEmail} onChange={e => setAdhocEmail(e.target.value)}
                placeholder="email@exemple.com" type="email"
                style={{
                  padding: '9px 12px', borderRadius: 8,
                  background: 'var(--elevated)', border: '1px solid var(--t3)',
                  color: 'var(--t1)', fontSize: 12, fontFamily: 'var(--font-dm-sans), sans-serif',
                }}
              />
            </div>
          </div>
        )}

        <div style={{
          background: 'var(--elevated)', border: '1px solid var(--t3)', borderRadius: 8,
          padding: '10px 12px', marginBottom: 12,
          fontSize: 11, color: 'var(--t2)', lineHeight: 1.6, whiteSpace: 'pre-line',
          fontFamily: 'var(--font-jetbrains), monospace',
        }}>
          {infosCourseTexte}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {sendTel ? (
            <a
              href={`https://wa.me/${sendTel.replace(/[^\d]/g, '').replace(/^0/, '33')}?text=${encodeURIComponent(infosCourseTexte)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                flex: 1, minWidth: 90, padding: '9px', borderRadius: 7, textAlign: 'center',
                background: 'rgba(61,184,122,.1)', border: '1px solid rgba(61,184,122,.3)',
                color: 'var(--grn)', fontSize: 12, fontWeight: 500, textDecoration: 'none',
                fontFamily: 'var(--font-dm-sans), sans-serif',
              }}
            >
              WhatsApp
            </a>
          ) : (
            <span style={{ flex: 1, minWidth: 90, padding: '9px', borderRadius: 7, textAlign: 'center', background: 'var(--elevated)', border: '1px solid var(--t3)', color: 'var(--t3)', fontSize: 12 }}>
              WhatsApp
            </span>
          )}

          {sendEmail ? (
            <button
              onClick={() => {
                setSendEmailStatus('sending')
                setSendEmailError(null)
                startTransition(async () => {
                  const res = await envoyerInfosCourseEmailAction(course.id, sendEmail, sendNom)
                  if (res?.error) { setSendEmailStatus('error'); setSendEmailError(res.error); return }
                  setSendEmailStatus('sent')
                })
              }}
              disabled={sendEmailStatus === 'sending'}
              style={{
                flex: 1, minWidth: 90, padding: '9px', borderRadius: 7, cursor: sendEmailStatus === 'sending' ? 'wait' : 'pointer',
                background: 'rgba(74,142,208,.1)', border: '1px solid rgba(74,142,208,.3)',
                color: 'var(--blu)', fontSize: 12, fontWeight: 500,
                fontFamily: 'var(--font-dm-sans), sans-serif',
              }}
            >
              {sendEmailStatus === 'sending' ? 'Envoi…' : sendEmailStatus === 'sent' ? '✓ Envoyé' : 'Email'}
            </button>
          ) : (
            <span style={{ flex: 1, minWidth: 90, padding: '9px', borderRadius: 7, textAlign: 'center', background: 'var(--elevated)', border: '1px solid var(--t3)', color: 'var(--t3)', fontSize: 12 }}>
              Email
            </span>
          )}
        </div>
        {sendEmailError && (
          <div style={{ fontSize: 11, color: 'var(--red-txt)', marginTop: 8 }}>{sendEmailError}</div>
        )}
      </div>

      {/* ── GRAND VAN : carte bloquee, en attente de votre decision ──────
          Ce bloc ne s'affiche QUE sur une course dont la carte est retenue
          sans avoir ete debitee. Il porte la date limite lue chez Stripe :
          passe ce terme, la somme est liberee toute seule et la reservation
          est perdue sans que personne n'en soit averti. */}
      {course.paiement_statut === 'autorise' && (
        <div style={{
          background: 'rgba(232,160,48,.07)', border: '1px solid rgba(232,160,48,.45)',
          borderRadius: 12, padding: '18px 20px',
        }}>
          <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--amb)', marginBottom: 10, fontWeight: 700 }}>
            A valider — disponibilite a verifier
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--t1)', lineHeight: 1.65, marginBottom: 12 }}>
            La carte du client est <strong>bloquee, pas debitee</strong>
            {montantBloque != null ? <> — {formaterMontant(montantBloque)}</> : null}.
            Verifiez qu'un vehicule est disponible, puis tranchez.
          </div>
          {limiteValidation && (
            <div style={{
              fontSize: 12, fontWeight: 600, marginBottom: 14, padding: '8px 12px', borderRadius: 8,
              background: joursRestants != null && joursRestants <= 2 ? 'rgba(217,84,84,.12)' : 'rgba(201,168,76,.12)',
              color: joursRestants != null && joursRestants <= 2 ? 'var(--red)' : 'var(--t2)',
            }}>
              {joursRestants != null && joursRestants <= 0
                ? 'La retenue a expire : la somme est deja liberee.'
                : <>A decider avant le <strong>{new Date(limiteValidation).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</strong>
                   {joursRestants != null && <> — {joursRestants <= 1 ? 'moins d’un jour' : `${joursRestants} jours`} restants</>}.
                   Passe ce terme, la somme est liberee et la reservation perdue.</>}
            </div>
          )}
          {messageValidation ? (
            <div style={{ fontSize: 12.5, color: 'var(--t1)', lineHeight: 1.6 }}>{messageValidation}</div>
          ) : refusOuvert ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <input
                value={motifRefus}
                onChange={e => setMotifRefus(e.target.value)}
                placeholder="motif communique au client (facultatif)"
                style={{ padding: '8px 11px', borderRadius: 8, border: '1px solid rgba(201,168,76,.12)', fontSize: 12, fontFamily: 'inherit' }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={handleRefuserReservation} disabled={pending}
                  style={{ flex: 1, padding: '9px 14px', borderRadius: 8, cursor: 'pointer', background: 'var(--red-txt)', color: 'var(--base)', border: 'none', fontSize: 12, fontWeight: 600, fontFamily: 'inherit' }}>
                  Liberer et prevenir le client
                </button>
                <button onClick={() => { setRefusOuvert(false); setMotifRefus('') }}
                  style={{ padding: '9px 14px', borderRadius: 8, cursor: 'pointer', background: 'rgba(201,168,76,.12)', color: 'var(--t2)', border: 'none', fontSize: 12, fontFamily: 'inherit' }}>
                  Annuler
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={handleValiderReservation} disabled={pending}
                style={{ flex: 1, minWidth: 150, padding: '10px 16px', borderRadius: 8, cursor: 'pointer', background: 'var(--gold)', color: '#09091A', border: 'none', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit' }}>
                Valider — encaisser{montantBloque != null ? ` ${formaterMontant(montantBloque)}` : ''}
              </button>
              <button onClick={() => setRefusOuvert(true)} disabled={pending}
                style={{ flex: 1, minWidth: 150, padding: '10px 16px', borderRadius: 8, cursor: 'pointer', background: 'transparent', color: 'var(--red-txt)', border: '1px solid rgba(217,84,84,.4)', fontSize: 12.5, fontWeight: 600, fontFamily: 'inherit' }}>
                Refuser — liberer la somme
              </button>
            </div>
          )}
        </div>
      )}

      {course.mode_paiement === 'stripe' && course.stripe_payment_intent_id && (
        <div style={{
          background: 'var(--surface)', border: '1px solid rgba(232,160,48,.2)',
          borderRadius: 12, padding: '18px 20px',
        }}>
          <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--amb)', marginBottom: 12, opacity: .7 }}>
            Paiement Stripe
          </div>
          {course.paiement_statut === 'remboursee' || refundDone !== null ? (
            <div style={{ fontSize: 12, color: 'var(--t2)' }}>
              ✓ Remboursé{refundDone !== null ? ` (${formaterMontant(refundDone)})` : ''}
            </div>
          ) : !refundOpen ? (
            <button
              onClick={() => setRefundOpen(true)}
              style={{
                width: '100%', padding: '9px 16px', borderRadius: 8, cursor: 'pointer',
                background: 'rgba(232,160,48,.06)', border: '1px solid rgba(232,160,48,.25)',
                color: 'var(--amb)', fontSize: 12, fontWeight: 500,
                fontFamily: 'var(--font-dm-sans), sans-serif',
              }}
            >
              Rembourser ce client
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--t1)', lineHeight: 1.5 }}>
                Ceci déclenche un <strong style={{ color: 'var(--amb)' }}>vrai remboursement Stripe</strong>, irréversible.
              </div>
              {refundError && (
                <div style={{ fontSize: 11, color: 'var(--red-txt)', padding: '6px 10px', borderRadius: 6, background: 'rgba(217,84,84,.1)' }}>
                  {refundError}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => {
                    startTransition(async () => {
                      const res = await rembourserCourseAction(course.id)
                      if (res?.error) { setRefundError(res.error); return }
                      setRefundDone(res.montant ?? 0)
                      setRefundOpen(false)
                    })
                  }}
                  disabled={pending}
                  style={{
                    flex: 1, padding: '9px', borderRadius: 7, cursor: pending ? 'wait' : 'pointer',
                    background: 'var(--amb)', border: 'none',
                    color: '#fff', fontSize: 12, fontWeight: 600,
                    fontFamily: 'var(--font-dm-sans), sans-serif',
                  }}
                >
                  {pending ? 'Remboursement…' : 'Confirmer le remboursement'}
                </button>
                <button
                  onClick={() => { setRefundOpen(false); setRefundError(null) }}
                  style={{
                    padding: '9px 14px', borderRadius: 7, cursor: 'pointer',
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                    color: 'var(--t2)', fontSize: 12,
                    fontFamily: 'var(--font-dm-sans), sans-serif',
                  }}
                >
                  Annuler
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* === ZONE DANGEREUSE === */}
      <div style={{
        background: 'var(--surface)', border: '1px solid rgba(217,84,84,.2)',
        borderRadius: 12, padding: '18px 20px',
      }}>
        <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--red-txt)', marginBottom: 12, opacity: .7 }}>
          Zone dangereuse
        </div>
        {!deleteOpen ? (
          <button
            onClick={() => setDeleteOpen(true)}
            style={{
              width: '100%', padding: '9px 16px', borderRadius: 8, cursor: 'pointer',
              background: 'rgba(217,84,84,.06)', border: '1px solid rgba(217,84,84,.2)',
              color: 'var(--red-txt)', fontSize: 12, fontWeight: 500,
              fontFamily: 'var(--font-dm-sans), sans-serif',
            }}
          >
            Supprimer cette course
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12, color: 'var(--t1)', lineHeight: 1.5 }}>
              Cette action est <strong style={{ color: 'var(--red-txt)' }}>irréversible</strong>. La course sera définitivement supprimée de la base de données.
            </div>
            {deleteError && (
              <div style={{ fontSize: 11, color: 'var(--red-txt)', padding: '6px 10px', borderRadius: 6, background: 'rgba(217,84,84,.1)' }}>
                {deleteError}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => {
                  startTransition(async () => {
                    const res = await supprimerCourse(course.id)
                    if (res?.error) { setDeleteError(res.error); return }
                    router.push('/admin/courses')
                  })
                }}
                disabled={pending}
                style={{
                  flex: 1, padding: '9px', borderRadius: 7, cursor: pending ? 'wait' : 'pointer',
                  background: 'var(--red)', border: 'none',
                  color: '#fff', fontSize: 12, fontWeight: 600,
                  fontFamily: 'var(--font-dm-sans), sans-serif',
                }}
              >
                {pending ? 'Suppression…' : 'Confirmer la suppression'}
              </button>
              <button
                onClick={() => { setDeleteOpen(false); setDeleteError(null) }}
                style={{
                  padding: '9px 14px', borderRadius: 7, cursor: 'pointer',
                  background: 'var(--elevated)', border: '1px solid var(--t3)',
                  color: 'var(--t2)', fontSize: 12,
                  fontFamily: 'var(--font-dm-sans), sans-serif',
                }}
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
