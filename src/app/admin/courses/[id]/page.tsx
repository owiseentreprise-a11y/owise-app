import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient, getUserEmail } from '@/lib/supabase/admin'
import { STATUT_COURSE_LABEL, TYPE_VEHICULE_LABEL, type StatutCourse } from '@/lib/types'
import { buildInfosCourseTexte } from '@/lib/courseMessage'
import { formaterAParis } from '@/lib/heure'
import CourseActions from './CourseActions'
import { stripe } from '@/lib/stripe'
import { lireHistoriqueModifications } from '@/lib/journal-modifications'

export const dynamic = 'force-dynamic'

const STATUT_STYLE: Record<StatutCourse, { color: string; bg: string; border: string }> = {
  en_attente:      { color: 'var(--amb)', bg: 'rgba(232,160,48,.12)', border: 'rgba(232,160,48,.25)' },
  acceptee:        { color: 'var(--blu)', bg: 'rgba(74,142,208,.12)', border: 'rgba(74,142,208,.25)' },
  en_route:        { color: 'var(--blu)', bg: 'rgba(74,142,208,.12)', border: 'rgba(74,142,208,.25)' },
  prise_en_charge: { color: 'var(--grn)', bg: 'rgba(60,196,124,.12)', border: 'rgba(60,196,124,.25)' },
  terminee:        { color: 'var(--t2)',  bg: 'var(--elevated)',      border: 'var(--t3)' },
  annulee:         { color: 'var(--red-txt)', bg: 'rgba(217,80,80,.12)',  border: 'rgba(217,80,80,.25)' },
}

// Toujours l'heure de Paris : sans fuseau explicite, cette page affichait
// l'heure universelle du serveur, soit deux heures de moins en été que les
// listes Tableau de bord et Courses, qui, elles, passent par `lireHeureCourse`.
function fmt(iso: string | null, opts: Intl.DateTimeFormatOptions) {
  return formaterAParis(iso, opts)
}

function duree(debut: string | null, fin: string | null) {
  if (!debut || !fin) return null
  const mins = Math.round((new Date(fin).getTime() - new Date(debut).getTime()) / 60000)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h${m.toString().padStart(2, '0')}` : `${m} min`
}

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = createAdminClient()

  const [courseRes, chauffeursRes, sousTraitantsRes] = await Promise.all([
    supabase
      .from('courses')
      .select('*, clients(*, profiles(*)), chauffeurs(*, profiles(*)), collaborateurs(poste, nom, prenom, tel), sous_traitants(*)')
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('chauffeurs')
      .select('id, statut, vehicule_marque, vehicule_modele, sous_traitant_id, sous_traitants(id, nom), profiles(prenom, nom, telephone)')
      .eq('actif', true)
      .order('statut'),
    supabase
      .from('sous_traitants')
      .select('id, nom, telephone, email')
      .eq('actif', true)
      .order('nom'),
  ])

  // PGRST116 = 0 rows — course vraiment inexistante
  if (!courseRes.data && courseRes.error?.code === 'PGRST116') notFound()

  // Erreur de join (FK manquante, relation ambiguë, etc.) → fallback requête simple
  let courseData = courseRes.data
  if (!courseData && courseRes.error) {
    const { data: simple, error: simpleErr } = await supabase
      .from('courses')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (!simple || simpleErr) notFound()
    courseData = simple
  }
  if (!courseData) notFound()

  const course = courseData
  const chauffeurs    = chauffeursRes.data ?? []
  const sousTraitants = sousTraitantsRes.data ?? []
  const statut = course.statut as StatutCourse
  const s = STATUT_STYLE[statut]

  const clientData = (course as any).clients
  const chauffeurData = (course as any).chauffeurs
  const collabData = (course as any).collaborateurs
  const sousTraitantData = (course as any).sous_traitants

  const clientNom = clientData?.type_compte === 'entreprise'
    ? (clientData.entreprise_nom ?? null)
    : clientData?.profiles
      ? `${clientData.profiles.prenom} ${clientData.profiles.nom}`.trim()
      : null
  const clientTel: string | null = clientData?.profiles?.telephone ?? null
  const clientType: string = clientData?.type_compte ?? 'particulier'

  const passagerLibrePrenom: string | null = (course as any).passager_prenom ?? null
  const passagerLibreNom: string | null    = (course as any).passager_nom    ?? null
  const passagerLibreTel: string | null    = (course as any).passager_tel    ?? null
  const passagerLibreEmail: string | null  = (course as any).passager_email  ?? null
  const passagerLibreNomComplet = [passagerLibrePrenom, passagerLibreNom].filter(Boolean).join(' ') || null
  const isPassagerLibre = !clientNom && !!passagerLibreNomComplet

  // Contact pour l'envoi du lien de paiement (email/WhatsApp) — compte client
  // en priorité, sinon les coordonnées saisies en libre.
  const contactTel: string | null = clientTel ?? passagerLibreTel
  const contactEmail: string | null = course.client_id
    ? await getUserEmail(course.client_id)
    : passagerLibreEmail

  const collabNom = collabData
    ? `${collabData.prenom ?? ''} ${collabData.nom ?? ''}`.trim() || null
    : null
  const collabPoste: string | null = collabData?.poste ?? null
  const collabTel: string | null = collabData?.tel ?? null

  const chauffeurNom = chauffeurData?.profiles
    ? `${chauffeurData.profiles.prenom} ${chauffeurData.profiles.nom}`.trim()
    : null
  const chauffeurTel: string | null = chauffeurData?.profiles?.telephone ?? null
  const chauffeurVehicule = [chauffeurData?.vehicule_marque, chauffeurData?.vehicule_modele]
    .filter(Boolean).join(' ') || '—'

  // Données normalisées pour le composant client
  /* La date limite d'encaissement, lue CHEZ STRIPE et non estimee.
   *
   * Quand la carte d'un client est bloquee sans etre debitee, Stripe fixe un
   * terme : passe ce terme, il libere la somme tout seul, la reservation est
   * perdue et personne n'est averti. Mesure le 2026-11-07 en mode test :
   * 7,0 jours. Mais ce n'est pas une constante — Visa descend a 5 jours sur
   * certaines transactions, et une autorisation etendue peut aller a 30.
   * Calculer « creation + 7 jours » afficherait donc une date fausse a
   * l'exploitant, sur la seule chose qui lui coute une reservation s'il la
   * rate. On interroge Stripe, qui porte la vraie valeur (`capture_before`).
   *
   * Un seul appel, sur une page qu'on ouvre rarement, et seulement quand une
   * carte est effectivement bloquee. Si Stripe ne repond pas, on n'affiche
   * pas de date plutot qu'une date inventee. */
  let limiteValidation: string | null = null
  if ((course as any).paiement_statut === 'autorise' && (course as any).stripe_payment_intent_id) {
    try {
      const pi = await stripe.paymentIntents.retrieve((course as any).stripe_payment_intent_id, {
        expand: ['latest_charge'],
      })
      const ch = pi.latest_charge as { payment_method_details?: { card?: { capture_before?: number } } } | null
      const terme = ch?.payment_method_details?.card?.capture_before
      if (terme) limiteValidation = new Date(terme * 1000).toISOString()
    } catch {
      /* Pas de date plutot qu'une date fausse. */
    }
  }

  /* Le journal des modifications. Rend un tableau vide si la table n'existe
     pas encore — la fiche s'affiche normalement dans les deux cas. */
  const historique = await lireHistoriqueModifications(supabase, course.id)

  const courseForActions = {
    id: course.id,
    statut,
    chauffeur_id: course.chauffeur_id,
    prix_estime: course.prix_estime,
    prix_final: course.prix_final,
    prix_sous_traitant: (course as any).prix_sous_traitant ?? null,
    sous_traitant_id: (course as any).sous_traitant_id ?? null,
    sous_traitant_nom: sousTraitantData?.nom ?? null,
    notes: course.notes,
    type_vehicule: course.type_vehicule,
    nb_passagers: course.nb_passagers,
    date_prevue: course.date_prevue,
    date_debut: course.date_debut,
    date_fin: course.date_fin,
    created_at: course.created_at,
    adresse_depart: course.adresse_depart,
    adresse_arrivee: course.adresse_arrivee,
    // Ces sept champs alimentent le panneau « Modifier la course ». Sans eux,
    // le panneau s'ouvrait vide et l'enregistrement EFFAÇAIT les valeurs déjà
    // saisies (vol, terminal, passager, étapes). Le défaut n'était pas visible
    // sur une course neuve — seulement sur une course déjà renseignée.
    etapes: Array.isArray((course as any).etapes) ? (course as any).etapes as string[] : null,
    num_vol_train: (course as any).num_vol_train ?? null,
    terminal: (course as any).terminal ?? null,
    heure_arrivee_vol: (course as any).heure_arrivee_vol ?? null,
    passager_prenom: (course as any).passager_prenom ?? null,
    passager_nom: (course as any).passager_nom ?? null,
    passager_tel: (course as any).passager_tel ?? null,
    /* L'adresse e-mail du passager libre, AJOUTÉE LE 2026-12-07.
       Elle était affichée sur cette page sans être modifiable : une faute de
       frappe (`manuboob1` au lieu de `manubood1`) a privé un vrai client de
       toutes ses confirmations, et il a fallu une requête à la main dans la
       base de production pour la corriger. */
    passager_email: passagerLibreEmail,
    /* `true` quand l'adresse appartient à un COMPTE client : elle vit alors
       dans la fiche du client, et la modifier ici créerait deux vérités pour
       une seule personne. L'écran l'affiche en lecture seule dans ce cas. */
    email_dans_le_compte: !!course.client_id,
    /* Pour mener d'un clic là où cette adresse se corrige. Sans ce lien,
       l'écran dit « corrigez-la sur la fiche du client » sans dire laquelle —
       et il faut repartir chercher le client dans la liste. */
    client_id: course.client_id ?? null,
    client: clientNom ? { nom: '', prenom: clientNom, telephone: clientTel, entreprise: clientData?.entreprise_nom } : null,
    chauffeur: chauffeurNom ? { nom: '', prenom: chauffeurNom, telephone: chauffeurTel, vehicule: chauffeurVehicule } : null,
    mode_paiement: (course as any).mode_paiement ?? null,
    paiement_statut: (course as any).paiement_statut ?? null,
    stripe_payment_intent_id: (course as any).stripe_payment_intent_id ?? null,
    paiement_a_bord: (course as any).paiement_a_bord ?? false,
    prix_chauffeur: (course as any).prix_chauffeur ?? null,
    stripe_payment_link: (course as any).stripe_payment_link ?? null,
    contactTel,
    contactEmail,
  }

  // Message pré-formaté pour l'envoi manuel des infos course à un chauffeur
  // externe (sous-traitant ou contact ponctuel) via WhatsApp.
  const infosCourseTexte = buildInfosCourseTexte({
    ref: course.id.slice(-6).toUpperCase(),
    adresseDepart: course.adresse_depart,
    adresseArrivee: course.adresse_arrivee,
    etapes: Array.isArray((course as any).etapes) ? (course as any).etapes as string[] : null,
    datePrevue: course.date_prevue,
    nbPassagers: course.nb_passagers,
    typeVehicule: course.type_vehicule,
    numVolTrain: (course as any).num_vol_train ?? null,
    terminal: (course as any).terminal ?? null,
    heureArriveeVol: (course as any).heure_arrivee_vol ?? null,
    passagerNom: clientNom ?? passagerLibreNomComplet,
    passagerTel: contactTel,
    notes: course.notes,
    paiementABord: (course as any).paiement_a_bord ?? false,
    prix: course.prix_final ?? course.prix_estime,
  })

  const chauffeursForActions = chauffeurs.map((c: any) => ({
    id: c.id,
    nom: c.profiles?.nom ?? '',
    prenom: c.profiles?.prenom ?? '',
    vehicule: [c.vehicule_marque, c.vehicule_modele].filter(Boolean).join(' ') || '—',
    statut: c.statut,
    sous_traitant_id:  c.sous_traitant_id ?? null,
    sous_traitant_nom: (c.sous_traitants as any)?.nom ?? null,
  }))

  const courseRef = course.id.slice(-8).toUpperCase()
  const dureeReelle = duree(course.date_debut, course.date_fin)

  return (
    <>
      {/* Topbar */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: 'var(--surface)', 
        borderBottom: '1px solid rgba(201,168,76,.08)',
        padding: '0 32px', height: 60,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Link href="/admin/courses" style={{
            display: 'flex', alignItems: 'center', gap: 5,
            fontSize: 11, color: 'var(--t2)', textDecoration: 'none',
          }}>
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/>
            </svg>
            Courses
          </Link>
          <div style={{ width: 1, height: 14, background: 'var(--t3)' }} />
          <div style={{
            fontSize: 11, color: 'var(--t2)',
            fontFamily: 'var(--font-jetbrains), monospace',
          }}>
            #{courseRef}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* ── LA FACTURE DE CETTE COURSE, À UN CLIC ──
              L'exploitant, le 2026-11-19 : une course terminée et payée de
              Mme Rivere, impossible à facturer « parce que je la trouve nulle
              part ». Rien sur cette page ne menait à la facturation : il
              fallait savoir aller dans Facturation → Nouvelle facture, choisir
              la cliente, retrouver la course, cocher « déjà réglée » et le
              moyen de paiement. Le lien ouvre ce même formulaire DÉJÀ REMPLI :
              il n'existe toujours qu'une seule façon de créer une facture. */}
          {course.facture_id ? (
            <Link href={`/admin/facturation/${course.facture_id}`} className="lien-facture-course" style={{
              fontSize: 11, fontWeight: 600, padding: '6px 12px', borderRadius: 8,
              color: 'var(--gold)', background: 'var(--gm)', border: '1px solid var(--gb)',
              textDecoration: 'none', whiteSpace: 'nowrap',
            }}>Voir la facture</Link>
          ) : statut === 'terminee' ? (
            <Link href={`/admin/facturation/nouvelle?course=${course.id}`} className="lien-facture-course" style={{
              fontSize: 11, fontWeight: 600, padding: '6px 12px', borderRadius: 8,
              color: 'var(--base)', background: 'var(--gold)', border: '1px solid var(--gold)',
              textDecoration: 'none', whiteSpace: 'nowrap',
            }}>Créer la facture</Link>
          ) : null}
          <span style={{
            fontSize: 10, padding: '4px 10px', borderRadius: 20, fontWeight: 600,
            color: s.color, background: s.bg,
            border: `1px solid ${s.border}`,
          }}>
            {STATUT_COURSE_LABEL[statut]}
          </span>
        </div>
      </div>

      {/* Body */}
      {/* `adm-fiche` : sous 900 px les deux colonnes s'empilent, et celle des
          actions passe EN PREMIER. Mesuré le 2026-11-05 : elle était
          entièrement hors de l'écran, donc permuter un chauffeur depuis un
          téléphone était impossible. L'en-tête de la page porte déjà la
          référence et le statut, on sait donc quelle course on regarde avant
          d'agir dessus. */}
      <div className="adm-fiche" style={{
        display: 'grid', gridTemplateColumns: '1fr 320px',
        gap: 20, padding: '24px 32px',
        alignItems: 'start',
      }}>

        {/* ── Colonne gauche ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Trajet */}
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--gb)',
            borderRadius: 12, padding: '20px',
          }}>
            <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 16 }}>
              Trajet
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{
                  width: 10, height: 10, borderRadius: '50%',
                  background: 'var(--grn)', marginTop: 4, flexShrink: 0,
                }} />
                <div>
                  <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 2 }}>Départ</div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--t1)' }}>{course.adresse_depart}</div>
                </div>
              </div>
              {/* Étapes intermédiaires */}
              {(() => {
                const etapes: string[] = Array.isArray((course as any).etapes) ? (course as any).etapes : []
                return etapes.map((etape, i) => (
                  <div key={i}>
                    <div style={{ marginLeft: 5, width: 1.5, height: 16, background: 'var(--t3)' }} />
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      <div style={{
                        width: 10, height: 10, borderRadius: '50%',
                        background: 'var(--amb)', marginTop: 4, flexShrink: 0,
                        boxShadow: '0 0 4px rgba(232,160,48,.4)',
                      }} />
                      <div>
                        <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 2 }}>Étape {i + 1}</div>
                        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--t1)' }}>{etape}</div>
                      </div>
                    </div>
                  </div>
                ))
              })()}

              <div style={{ marginLeft: 5, width: 1.5, height: 20, background: 'var(--t3)' }} />
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{
                  width: 10, height: 10, borderRadius: 2,
                  border: '2px solid var(--red)', marginTop: 4, flexShrink: 0,
                }} />
                <div>
                  <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 2 }}>Arrivée</div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--t1)' }}>{course.adresse_arrivee}</div>
                </div>
              </div>
            </div>

            {/* Méta trajet */}
            <div style={{
              display: 'flex', gap: 24, marginTop: 18, flexWrap: 'wrap',
              paddingTop: 16, borderTop: '1px solid rgba(201,168,76,.07)',
            }}>
              {[
                { label: 'Date prévue', value: fmt(course.date_prevue, { day: '2-digit', month: 'short', year: 'numeric' }) },
                { label: 'Heure', value: fmt(course.date_prevue, { hour: '2-digit', minute: '2-digit' }), mono: true },
                { label: 'Véhicule', value: TYPE_VEHICULE_LABEL[course.type_vehicule as keyof typeof TYPE_VEHICULE_LABEL] },
                { label: 'Passagers', value: `${course.nb_passagers}`, mono: true },
              ].map(item => (
                <div key={item.label}>
                  <div style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t3)', marginBottom: 4 }}>
                    {item.label}
                  </div>
                  <div style={{
                    fontSize: 13, color: 'var(--t1)',
                    fontFamily: item.mono ? 'var(--font-jetbrains), monospace' : undefined,
                  }}>
                    {item.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Infos vol / train */}
            {((course as any).num_vol_train || (course as any).heure_arrivee_vol) && (
              <div style={{
                marginTop: 16, padding: '12px 16px', borderRadius: 10,
                background: 'rgba(77,142,212,.07)', border: '1px solid rgba(77,142,212,.2)',
                display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center',
              }}>
                <div style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--blu)', fontWeight: 600, width: '100%' }}>
                  ✈ Infos vol / train
                </div>
                {(course as any).num_vol_train && (
                  <div>
                    <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 3 }}>N° VOL / TRAIN</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--blu)', fontFamily: 'var(--font-jetbrains), monospace', letterSpacing: '.08em' }}>
                      {(course as any).num_vol_train}
                    </div>
                  </div>
                )}
                {(course as any).terminal && (
                  <div>
                    <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 3 }}>TERMINAL / VOIE</div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--t1)', fontFamily: 'var(--font-jetbrains), monospace' }}>
                      {(course as any).terminal}
                    </div>
                  </div>
                )}
                {(course as any).heure_arrivee_vol && (
                  <div>
                    <div style={{ fontSize: 9, color: 'var(--t3)', marginBottom: 3 }}>HEURE D&apos;ARRIVÉE</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--t1)', fontFamily: 'var(--font-jetbrains), monospace' }}>
                      {(course as any).heure_arrivee_vol}
                    </div>
                  </div>
                )}
                {(course as any).num_vol_train && (() => {
                  const num = ((course as any).num_vol_train as string).trim()
                  const isVol = /^[A-Za-z]{2}\d{1,4}$/.test(num.replace(/\s/g, ''))
                  return (
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {isVol ? (
                        <>
                          <a href={`https://www.flightradar24.com/data/flights/${num.toLowerCase().replace(/\s/g, '')}`}
                            target="_blank" rel="noopener noreferrer"
                            style={{ padding: '5px 12px', borderRadius: 6, background: 'rgba(77,142,212,.15)', border: '1px solid rgba(77,142,212,.3)', color: 'var(--blu)', fontSize: 10, fontWeight: 600, textDecoration: 'none' }}>
                            FlightRadar24 →
                          </a>
                          <a href={`https://www.aeroport.fr/vols?type=arrivee`}
                            target="_blank" rel="noopener noreferrer"
                            style={{ padding: '5px 12px', borderRadius: 6, background: 'rgba(77,142,212,.08)', border: '1px solid rgba(77,142,212,.2)', color: 'var(--blu)', fontSize: 10, fontWeight: 500, textDecoration: 'none' }}>
                            ADP Arrivées →
                          </a>
                        </>
                      ) : (
                        <>
                          <a href={`https://www.sncf-connect.com/recherche/trains`}
                            target="_blank" rel="noopener noreferrer"
                            style={{ padding: '5px 12px', borderRadius: 6, background: 'rgba(61,184,122,.12)', border: '1px solid rgba(61,184,122,.3)', color: 'var(--grn)', fontSize: 10, fontWeight: 600, textDecoration: 'none' }}>
                            SNCF Connect →
                          </a>
                          <a href="https://www.infra.sncf.com/fr/ponctualite-transilien"
                            target="_blank" rel="noopener noreferrer"
                            style={{ padding: '5px 12px', borderRadius: 6, background: 'rgba(61,184,122,.06)', border: '1px solid rgba(61,184,122,.2)', color: 'var(--grn)', fontSize: 10, fontWeight: 500, textDecoration: 'none' }}>
                            Info trafic →
                          </a>
                        </>
                      )}
                    </div>
                  )
                })()}
              </div>
            )}
          </div>

          {/* Client / Passager */}
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--gb)',
            borderRadius: 12, padding: '20px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)' }}>
                Client
              </div>
              {isPassagerLibre && (
                <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 4, background: 'rgba(77,142,212,.12)', border: '1px solid rgba(77,142,212,.25)', color: 'var(--blue)', fontWeight: 600 }}>
                  PONCTUEL
                </span>
              )}
            </div>

            {clientNom ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Entité de facturation */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 40, height: 40, borderRadius: '50%',
                      background: 'var(--elevated)', border: '1px solid var(--t3)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontFamily: 'var(--font-cormorant), serif',
                      fontSize: 16, color: 'var(--t1)',
                    }}>
                      {clientNom.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--t1)', marginBottom: 2 }}>
                        {clientNom}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--t2)' }}>
                        {clientType === 'entreprise' ? 'Compte entreprise' : 'Client particulier'}
                      </div>
                      {clientTel && (
                        <a href={`tel:${clientTel}`} style={{
                          fontSize: 11, color: 'var(--gold)', textDecoration: 'none', display: 'block', marginTop: 2,
                        }}>
                          {clientTel}
                        </a>
                      )}
                    </div>
                  </div>
                  {clientTel && (
                    <a href={`tel:${clientTel}`} style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      padding: '8px 14px', borderRadius: 8,
                      background: 'rgba(201,168,76,.1)', border: '1px solid rgba(201,168,76,.2)',
                      color: 'var(--gold)', fontSize: 12, fontWeight: 500,
                      textDecoration: 'none',
                    }}>
                      <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                      </svg>
                      Appeler
                    </a>
                  )}
                </div>

                {/* Collaborateur voyageur */}
                {collabNom && (
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 14px', borderRadius: 8,
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                  }}>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--t3)', marginBottom: 3 }}>Voyageur</div>
                      <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--t1)' }}>{collabNom}</div>
                      {collabPoste && (
                        <div style={{ fontSize: 10, color: 'var(--t2)', marginTop: 1 }}>{collabPoste}</div>
                      )}
                      {collabTel && (
                        <a href={`tel:${collabTel}`} style={{
                          fontSize: 11, color: 'var(--gold)', textDecoration: 'none', display: 'block', marginTop: 2,
                        }}>
                          {collabTel}
                        </a>
                      )}
                    </div>
                    {collabTel && (
                      <a href={`tel:${collabTel}`} style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '8px 14px', borderRadius: 8,
                        background: 'rgba(201,168,76,.1)', border: '1px solid rgba(201,168,76,.2)',
                        color: 'var(--gold)', fontSize: 12, fontWeight: 500,
                        textDecoration: 'none',
                      }}>
                        <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                        </svg>
                        Appeler
                      </a>
                    )}
                  </div>
                )}
              </div>
            ) : isPassagerLibre ? (
              /* Passager libre — saisie manuelle */
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 40, height: 40, borderRadius: '50%',
                    background: 'rgba(77,142,212,.08)', border: '1px solid rgba(77,142,212,.25)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: 'var(--font-cormorant), serif',
                    fontSize: 16, color: 'var(--blue)',
                  }}>
                    {(passagerLibrePrenom || passagerLibreNom || '?').charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--t1)', marginBottom: 2 }}>
                      {passagerLibreNomComplet}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--blue)' }}>Client ponctuel — sans compte</div>
                    {passagerLibreTel && (
                      <a href={`tel:${passagerLibreTel}`} style={{
                        fontSize: 11, color: 'var(--gold)', textDecoration: 'none', display: 'block', marginTop: 2,
                        fontFamily: 'var(--font-jetbrains), monospace',
                      }}>
                        {passagerLibreTel}
                      </a>
                    )}
                  </div>
                </div>
                {passagerLibreTel && (
                  <a href={`tel:${passagerLibreTel}`} style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '8px 14px', borderRadius: 8,
                    background: 'rgba(201,168,76,.1)', border: '1px solid rgba(201,168,76,.2)',
                    color: 'var(--gold)', fontSize: 12, fontWeight: 500,
                    textDecoration: 'none',
                  }}>
                    <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                    </svg>
                    Appeler
                  </a>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--t3)' }}>Aucun client assigné</div>
            )}
          </div>

          {/* Sous-traitant */}
          {sousTraitantData && (
            <div style={{
              background: 'var(--surface)', border: '1px solid var(--gb)',
              borderRadius: 12, padding: '20px',
            }}>
              <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 14 }}>
                Sous-traitant
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 40, height: 40, borderRadius: 10,
                    background: 'rgba(201,168,76,.08)', border: '1px solid rgba(201,168,76,.2)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 16, color: 'var(--gold)',
                    fontFamily: 'var(--font-cormorant), serif',
                  }}>
                    {sousTraitantData.nom.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--t1)', marginBottom: 2 }}>
                      {sousTraitantData.nom}
                    </div>
                    {sousTraitantData.contact_nom && (
                      <div style={{ fontSize: 11, color: 'var(--t2)' }}>{sousTraitantData.contact_nom}</div>
                    )}
                    {sousTraitantData.telephone && (
                      <a href={`tel:${sousTraitantData.telephone}`} style={{ fontSize: 11, color: 'var(--gold)', textDecoration: 'none', display: 'block', marginTop: 2 }}>
                        {sousTraitantData.telephone}
                      </a>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {sousTraitantData.telephone && (
                    <a href={`tel:${sousTraitantData.telephone}`} style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      padding: '8px 14px', borderRadius: 8,
                      background: 'rgba(201,168,76,.1)', border: '1px solid rgba(201,168,76,.2)',
                      color: 'var(--gold)', fontSize: 12, fontWeight: 500, textDecoration: 'none',
                    }}>
                      <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                      </svg>
                      Appeler
                    </a>
                  )}
                  <a href={`/admin/sous-traitants/${sousTraitantData.id}`} style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '8px 14px', borderRadius: 8,
                    background: 'var(--elevated)', border: '1px solid var(--t3)',
                    color: 'var(--t2)', fontSize: 12, textDecoration: 'none',
                  }}>
                    Fiche →
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Timing */}
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--gb)',
            borderRadius: 12, padding: '20px',
          }}>
            <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 14 }}>
              Chronologie
            </div>
            {/* Quatre colonnes dans 390 px donnent « CRÉÉE LE » sur trois
                lignes. Deux par deux se lisent. */}
            <div className="adm-pile-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16 }}>
              {[
                { label: 'Créée le', value: fmt(course.created_at, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) },
                { label: 'Prévue', value: fmt(course.date_prevue, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) },
                { label: 'Début réel', value: fmt(course.date_debut, { hour: '2-digit', minute: '2-digit' }) },
                { label: 'Fin / Durée', value: course.date_fin ? `${fmt(course.date_fin, { hour: '2-digit', minute: '2-digit' })}${dureeReelle ? ` · ${dureeReelle}` : ''}` : '—' },
              ].map(item => (
                <div key={item.label}>
                  <div style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t3)', marginBottom: 5 }}>
                    {item.label}
                  </div>
                  <div style={{
                    fontSize: 12, color: 'var(--t1)',
                    fontFamily: 'var(--font-jetbrains), monospace',
                  }}>
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ══ HISTORIQUE DES MODIFICATIONS ═════════════════════════════════
              Répond à une question posée à voix haute le 2026-12-07 et à
              laquelle rien, dans le logiciel, ne pouvait répondre : « tu as
              envoyé le mail au client ? ». Il a fallu chercher dans les
              journaux d'envoi.

              Ce bloc ne s'affiche que s'il y a quelque chose à montrer :
              tant que la migration `20261207000000_courses_modifications.sql`
              n'est pas appliquée, la liste est vide et la section disparaît
              — pas d'erreur, pas de cadre creux. */}
          {historique.length > 0 && (
            <div style={{
              background: 'var(--surface)', border: '1px solid var(--gb)',
              borderRadius: 12, padding: '18px 20px', marginTop: 16,
            }}>
              <div style={{ fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--t2)', marginBottom: 12 }}>
                Modifications ({historique.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {historique.map(m => (
                  <div key={m.id} style={{ borderLeft: '2px solid var(--gb)', paddingLeft: 12 }}>
                    <div style={{
                      fontSize: 10.5, color: 'var(--t3)', marginBottom: 5,
                      fontFamily: 'var(--font-jetbrains), monospace',
                    }}>
                      {fmt(m.modifiee_le, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 6 }}>
                      {m.changements.map((c, i) => (
                        <div key={i} style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--t2)' }}>
                          <span style={{ color: 'var(--t3)' }}>{c.libelle} : </span>
                          <span style={{ textDecoration: 'line-through', opacity: .55 }}>{c.avant || '(vide)'}</span>
                          {' → '}
                          <strong style={{ color: 'var(--t1)' }}>{c.apres || '(vide)'}</strong>
                        </div>
                      ))}
                    </div>
                    {/* L'adresse SERVIE, et pas seulement « prévenu » : les
                        envois du dossier fondateur partaient vers une boîte
                        inexistante, et le système les comptait comme réussis. */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 10.5 }}>
                      <span style={{ color: m.client_prevenu_le ? 'var(--grn)' : 'var(--amb)' }}>
                        {m.client_prevenu_le
                          ? `Client prévenu · ${m.client_prevenu_a}`
                          : 'Client non prévenu'}
                      </span>
                      <span style={{ color: m.chauffeur_prevenu_le ? 'var(--grn)' : 'var(--amb)' }}>
                        {m.chauffeur_prevenu_le
                          ? `Chauffeur prévenu · ${m.chauffeur_prevenu_a}`
                          : 'Chauffeur non prévenu'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Colonne droite (actions) ── */}
        <CourseActions
          className="adm-fiche-actions"
          course={courseForActions}
          limiteValidation={limiteValidation}
          chauffeurs={chauffeursForActions}
          sousTraitants={sousTraitants as any}
          infosCourseTexte={infosCourseTexte}
        />
      </div>
    </>
  )
}
