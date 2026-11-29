'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { calculerPrix, calculerPrixKm, calculerPrixEtapes, partRetour, allerRetourMemeJour, COLONNES_GRILLE } from '@/lib/calcPrix'
import { detourKm } from '@/lib/geo'
import { capiLead } from '@/lib/capi'
import { nettoyerCleEnv } from '@/lib/stripe'
import { instantDepuisSaisieParis } from '@/lib/heure'
import { vehiculePourBase } from '@/lib/vehicule'
import { verifierReservation } from '@/lib/validationReservation'
import { chargerParametres } from '@/lib/tarification'
import { NOM_PAR_CLE } from '@/lib/gamme'
import { prixDeControle, ecartAcceptable, signalerPrixRefuse } from '@/lib/controle-prix-reservation'
import { IDENTITE_OWISE } from '@/lib/identite-owise'
import { telephoneLisible } from '@/lib/devis-et-tarifs'

/* Derive de `gamme.ts`. Cette table n'avait AUCUNE entree pour le grand van :
   un client qui en aurait reserve un aurait lu « grand_van » sur sa page de
   paiement Stripe. Non atteignable aujourd'hui (/reserver s'arrete a
   7 passagers), mais le defaut etait la. */
const VEHICULE_LABEL: Record<string, string> = NOM_PAR_CLE

async function calculerPrixServeur(
  zoneDepId: string,
  zoneArrId: string,
  vehicule: string,
  dateHeure: string,
): Promise<number | null> {
  const admin = createAdminClient()
  const [grilleRes, tarifsRes, zonesRes, paramsRes] = await Promise.all([
    admin.from('grilles_tarifaires').select(COLONNES_GRILLE),
    admin.from('tarifs').select('*')   /* '*' et pas une liste : voir la note dans tarification.ts */,
    admin.from('zones').select('id,code,type,prefixes_postaux').neq('code','HORS').eq('active', true),
    chargerParametres(admin).then(d => ({ data: d })),
  ])
  return calculerPrix(
    zoneDepId,
    zoneArrId,
    vehicule,
    dateHeure,
    grilleRes.data ?? [],
    tarifsRes.data ?? [],
    zonesRes.data ?? [],
    paramsRes.data,
  )
}

/**
 * Ajoute au prix ce que coûtent les arrêts demandés : les kilomètres que le
 * détour ajoute vraiment, plus les frais par étape.
 *
 * Les distances sont mesurées ici, côté serveur, à partir des adresses — jamais
 * reprises du navigateur, au même titre que le prix lui-même. Si une distance
 * manque, seuls les frais fixes s'appliquent : une étape ne peut jamais sortir
 * gratuite d'un incident de géocodage.
 */
async function appliquerEtapes(
  prix: number, depart: string, etapes: string[], arrivee: string,
  vehicule: string, dateHeure: string,
): Promise<number> {
  if (etapes.length === 0) return prix
  const admin = createAdminClient()
  const [{ data: tarifs }, { data: params }] = await Promise.all([
    admin.from('tarifs').select('*')   /* '*' et pas une liste : voir la note dans tarification.ts */,
    chargerParametres(admin).then(d => ({ data: d })),
  ])
  const mesure = await detourKm(depart, etapes, arrivee)
  return calculerPrixEtapes(
    prix,
    mesure ? mesure.directe : 0,
    mesure ? mesure.troncons : etapes.map(() => 0).concat(0),
    vehicule, dateHeure, tarifs ?? [], params,
  )
}

export async function createReservationCheckout(data: {
  adresse_depart: string
  adresse_arrivee: string
  date_prevue: string
  type_vehicule: string
  nb_passagers: number
  prix: number
  nom: string
  prenom: string
  email: string
  telephone: string
  zone_depart_id: string
  zone_arrivee_id: string
  aller_retour?: boolean
  date_retour?: string
  /** Arrivée du retour quand elle diffère du point de départ de l'aller. */
  adresse_arrivee_retour?: string
  num_vol_train?: string
  terminal?: string
  heure_arrivee_vol?: string
  code_parrainage?: string
  distance_km?: number
  /** Coordonnées du lieu choisi (suggestion Google) — reprises par le garde-fou
      seulement si elles sont fidèles à l'adresse (controle-prix-reservation.ts). */
  depart_lat?: number; depart_lng?: number; arrivee_lat?: number; arrivee_lng?: number
  /**
   * La langue dans laquelle le client a réservé — `en` depuis /en/book.
   *
   * Elle ne sert qu'à choisir la langue de la confirmation. Elle n'entre dans
   * AUCUN calcul : le prix, la validation et l'enregistrement sont les mêmes
   * dans les deux langues, et c'est ce qui garantit qu'un étranger paie le
   * même tarif qu'un francophone sur le même trajet.
   */
  langue?: 'fr' | 'en'
  /** Arrêts intermédiaires demandés par le client (2 au plus). */
  etapes?: string[]
  gclid?: string
  ads_consent?: 'accepted' | 'refused' | 'unknown'
  /**
   * Reponse a « Comment nous avez-vous connus ? ».
   *
   * Le 2026-10-16, quatre reservations etrangeres en dix jours (Etats-Unis,
   * Irlande, Portugal, 431 EUR) sans qu'aucun outil ne sache dire par ou ces
   * clients etaient arrives : PostHog les classait tous en « direct », aucun
   * referent. Une question au client est la seule source qui capte le
   * bouche-a-oreille, la recommandation d'un hotel et les assistants qui ne
   * transmettent rien. Facultative : elle ne doit jamais bloquer un paiement.
   */
  origine?: string
}): Promise<{ error?: string; checkoutUrl?: string }> {
  const key = nettoyerCleEnv(process.env.STRIPE_SECRET_KEY)
  if (!key) return { error: 'Clé Stripe manquante' }

  /* La verification arrive AVANT la session de paiement : une fois l'argent
   * encaisse, il est trop tard pour decouvrir qu'on n'a pas de telephone.
   * Jusqu'au 2026-10-08 le serveur ne verifiait que le prix — le formulaire
   * seul faisait barrage, et il ne demandait meme pas le telephone. */
  /* Le type de la zone de depart est lu EN BASE, pas recu du client : c'est lui
   * qui decide si le numero de vol devient obligatoire, et un champ envoye par
   * le navigateur se modifie. */
  let typeZoneDepart: string | null = null
  if (/^[0-9a-f-]{36}$/i.test(String(data.zone_depart_id ?? ''))) {
    const { data: zone } = await createAdminClient()
      .from('zones').select('type').eq('id', data.zone_depart_id).maybeSingle()
    typeZoneDepart = zone?.type ?? null
  }

  const verdict = verifierReservation({ ...data, type_zone_depart: typeZoneDepart })
  if (!verdict.ok) return { error: verdict.erreur }
  const telephoneNormalise = verdict.telephone

  /* Aller-retour le même jour : pas de retour à vide, donc pas de règle
     longue distance (calcPrix.ts, 2026-11-23). Même règle que la page. */
  const sansRetourAVide = !!(data.aller_retour && data.date_retour && allerRetourMemeJour(data.date_prevue, data.date_retour))

  // Recalculer le prix côté serveur — ne jamais faire confiance au prix client
  let prixServeur = await calculerPrixServeur(
    data.zone_depart_id,
    data.zone_arrivee_id,
    data.type_vehicule,
    data.date_prevue,
  )
  // Fallback km-based si pas de grille (ex : Creil → Gare de Lyon)
  if ((!prixServeur || prixServeur <= 0) && data.distance_km && data.distance_km > 0) {
    const admin = createAdminClient()
    const [{ data: tarifs }, { data: params }] = await Promise.all([
      admin.from('tarifs').select('*')   /* '*' et pas une liste : voir la note dans tarification.ts */,
      chargerParametres(admin).then(d => ({ data: d })),
    ])
    /* Borne relevée de 600 à 1 500 km le 2026-11-29 : à 600, Paris → Marseille
       (775 km) était encaissé ~300 € sous le prix affiché. La vraie protection
       est le contrôle plus bas, qui mesure la distance lui-même. */
    const dist = Math.min(Math.max(data.distance_km, 1), 1500)
    prixServeur = calculerPrixKm(dist, data.type_vehicule, data.date_prevue, tarifs ?? [], params, { sansRetourAVide })
  }
  if (!prixServeur || prixServeur <= 0) {
    console.error('[createReservation] prix serveur introuvable', {
      zone_depart_id: data.zone_depart_id,
      zone_arrivee_id: data.zone_arrivee_id,
      type_vehicule: data.type_vehicule,
    })
    return { error: 'Tarif introuvable pour ce trajet. Veuillez contacter le support.' }
  }

  /* ── GARDE-FOU (2026-11-29) ─────────────────────────────────────────────
     Ce prix vient des ZONES et de la DISTANCE envoyées par le navigateur.
     On le refait ici depuis les seules adresses (controle-prix-reservation.ts) :
     un écart au-delà de la tolérance (5 € ou 5 %) signale une distance ou des
     zones fausses — trafiquées, ou un plafond dépassé. Le paiement est alors
     refusé et l'exploitant prévenu. Un contrôle impossible ne bloque personne.
     Mesuré sur 31 trajets réellement tapés par des visiteurs : 0 bloqué ;
     3 fraudes simulées : 3 refusées (scripts/test-controle-prix-reservation.mts). */
  {
    const admin = createAdminClient()
    const controle = await prixDeControle(admin, {
      adresseDepart: data.adresse_depart, adresseArrivee: data.adresse_arrivee,
      vehicule: data.type_vehicule, dateHeure: data.date_prevue, sansRetourAVide,
      pointDepart: data.depart_lat != null && data.depart_lng != null ? { lat: Number(data.depart_lat), lng: Number(data.depart_lng) } : null,
      pointArrivee: data.arrivee_lat != null && data.arrivee_lng != null ? { lat: Number(data.arrivee_lat), lng: Number(data.arrivee_lng) } : null,
    })
    const detail = {
      depart: data.adresse_depart, arrivee: data.adresse_arrivee, vehicule: data.type_vehicule,
      date: data.date_prevue, prix_page: prixServeur, distance_page: data.distance_km ?? null,
      prix_serveur: 'erreur' in controle ? null : controle.prix,
      distance_serveur: 'erreur' in controle ? null : controle.distanceKm,
      mode_serveur: 'erreur' in controle ? controle.erreur : controle.mode,
    }
    if ('erreur' in controle) {
      await signalerPrixRefuse(admin, detail, 'controle_prix_impossible')
    } else if (!ecartAcceptable(prixServeur, controle.prix)) {
      console.error('[createReservation] prix refusé par le contrôle', detail)
      await signalerPrixRefuse(admin, detail, 'prix_reservation_refuse')
      const tel = telephoneLisible(IDENTITE_OWISE.telephone)
      return {
        error: data.langue === 'en'
          ? `We could not confirm the price of this journey online. Please call us on ${tel} (or WhatsApp) and we will give you the exact fare.`
          : `Le prix de ce trajet n’a pas pu être confirmé en ligne. Appelez-nous au ${tel} (ou sur WhatsApp) : nous vous donnons le prix exact.`,
      }
    }
  }

  // Aller-retour : ×2
  if (data.aller_retour && data.date_retour) {
    prixServeur = Math.round(prixServeur * 2 * 100) / 100
  }

  // Arrêts en chemin — comptés une seule fois, même sur un aller-retour :
  // l'arrêt a lieu à l'aller. On retient le surcoût à part, pour ne pas en
  // reverser la moitié sur la course retour créée plus bas.
  const etapes = (data.etapes ?? []).map(e => e.trim()).filter(Boolean).slice(0, 2)
  let surcoutEtapes = 0
  if (etapes.length > 0) {
    const avec = await appliquerEtapes(
      prixServeur, data.adresse_depart, etapes, data.adresse_arrivee,
      data.type_vehicule, data.date_prevue,
    )
    surcoutEtapes = Math.round((avec - prixServeur) * 100) / 100
    prixServeur = avec
  }

  // Code parrainage : -10% si code actif en base
  if (data.code_parrainage) {
    const admin = createAdminClient()
    const { data: codeRow } = await admin
      .from('codes_parrainage')
      .select('id')
      .eq('code', data.code_parrainage.toUpperCase().trim())
      .eq('actif', true)
      .single()
    if (codeRow) {
      prixServeur = Math.round(prixServeur * 0.9 * 100) / 100
    }
  }

  // Crédits de parrainage disponibles (client connecté uniquement) — appliqués
  // par unités entières de 10€, jamais en dessous d'un plancher de 5€ payés.
  // Consommés définitivement seulement après paiement confirmé (webhook).
  let creditRowsAppliquees: string[] = []
  let creditMontantApplique = 0
  {
    const supabaseUser = await createClient()
    const { data: { user } } = await supabaseUser.auth.getUser()
    if (user) {
      const admin = createAdminClient()
      const { data: credits } = await admin
        .from('credits_parrainage')
        .select('id, montant')
        .eq('client_id', user.id)
        .eq('statut', 'disponible')
        .order('created_at', { ascending: true })
        .limit(5)

      const plancher = 5
      for (const c of credits ?? []) {
        const montant = Number(c.montant)
        if (prixServeur - (creditMontantApplique + montant) < plancher) break
        creditRowsAppliquees.push(c.id)
        creditMontantApplique += montant
      }
      if (creditMontantApplique > 0) {
        prixServeur = Math.round((prixServeur - creditMontantApplique) * 100) / 100
      }
    }
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'
  const label = VEHICULE_LABEL[data.type_vehicule] ?? data.type_vehicule

  /* ── Le Grand Van 8 places se BLOQUE, il ne s'encaisse pas ──────────────
     Sa disponibilité dépend d'un partenaire, et l'exploitant ne peut pas la
     vérifier automatiquement : elle dépend des enchaînements de la journée.
     On autorise donc la carte sans la débiter, l'exploitant valide sous 24 à
     48 h, et c'est seulement alors que la somme est encaissée. S'il ne peut
     pas assurer, il libère : le client n'est jamais débité.

     MESURÉ chez Stripe le 2026-11-07, en mode test, parce que la
     documentation ne le disait pas : une session ainsi bloquée rend
     `status: complete` mais `payment_status: UNPAID`, et son PaymentIntent
     est en `requires_capture`. Le webhook écartait jusqu'ici toute session
     non « paid » — il aurait donc ignoré celle-ci en silence, laissant la
     carte du client bloquée SANS créer de course. C'est mot pour mot
     l'incident des réservations perdues du 2026-10-07. Le webhook a été
     adapté dans le même lot ; les deux ne se séparent pas.

     Le délai mesuré est de 7,0 jours. L'exploitant annonce 24 à 48 h : il
     est large, mais passé 7 jours Stripe libère tout seul et la réservation
     est perdue sans que personne ne s'en aperçoive. D'où la date limite
     affichée dans l'administration. */
  const aValider = data.type_vehicule === 'grand_van'

  const params = new URLSearchParams()
  params.set('mode', 'payment')
  if (aValider) {
    params.set('payment_intent_data[capture_method]', 'manual')
    /* Lu par le webhook : c'est ce drapeau qui lui dit qu'une session
       « unpaid » est légitime, et non une session à écarter. */
    params.set('metadata[a_valider]', '1')
  }
  params.set('payment_method_types[]', 'card')
  params.set('customer_email', data.email)
  params.set('line_items[0][price_data][currency]', 'eur')
  const prixEntier = Math.round(prixServeur)
  params.set('line_items[0][price_data][unit_amount]', String(prixEntier * 100))
  const prixFinal = prixEntier
  params.set('line_items[0][price_data][product_data][name]', `Course VTC — ${label}`)
  params.set('line_items[0][price_data][product_data][description]', `${data.adresse_depart} → ${data.adresse_arrivee}`)
  params.set('line_items[0][quantity]', '1')
  params.set('success_url', `${siteUrl}/paiement/merci?session_id={CHECKOUT_SESSION_ID}&reservation=1`)
  params.set('cancel_url', `${siteUrl}/reserver`)
  params.set('metadata[type]', 'reservation')
  params.set('metadata[langue]', data.langue ?? 'fr')
  params.set('metadata[adresse_depart]', data.adresse_depart.slice(0, 499))
  params.set('metadata[adresse_arrivee]', data.adresse_arrivee.slice(0, 499))
  params.set('metadata[date_prevue]', data.date_prevue)
  params.set('metadata[type_vehicule]', data.type_vehicule)
  params.set('metadata[nb_passagers]', String(data.nb_passagers))
  params.set('metadata[prix]', String(prixFinal))
  params.set('metadata[nom]', data.nom)
  params.set('metadata[prenom]', data.prenom)
  params.set('metadata[email]', data.email)
  params.set('metadata[telephone]', telephoneNormalise)
  /* Vol ou train d'arrivee.
   *
   * Le formulaire les demande depuis le debut, l'action les recoit (voir le
   * type ci-dessus) — mais ils ne partaient pas dans les metadonnees, et le
   * webhook ne construit la course QUE depuis les metadonnees. Resultat :
   * l'information etait saisie par le client puis jetee au paiement.
   * Constate le 2026-10-08 sur la course de M. Galligan, dont le vol a du
   * etre redemande par WhatsApp. Sans numero de vol, un retard d'avion n'est
   * pas vu et l'accueil a l'aeroport rate. */
  if (data.num_vol_train)     params.set('metadata[num_vol_train]', data.num_vol_train.slice(0, 99))
  if (data.origine)           params.set('metadata[origine]', data.origine.slice(0, 99))
  if (data.terminal)          params.set('metadata[terminal]', data.terminal.slice(0, 99))
  if (data.heure_arrivee_vol) params.set('metadata[heure_arrivee_vol]', data.heure_arrivee_vol.slice(0, 19))
  params.set('metadata[zone_depart_id]', data.zone_depart_id)
  params.set('metadata[zone_arrivee_id]', data.zone_arrivee_id)
  if (etapes.length > 0) {
    // Repris par le webhook pour écrire `courses.etapes` : sans cela le
    // chauffeur ne saurait jamais qu'un arrêt est prévu.
    params.set('metadata[etapes]', JSON.stringify(etapes).slice(0, 499))
  }
  if (data.aller_retour && data.date_retour) {
    params.set('metadata[aller_retour]', 'true')
    params.set('metadata[date_retour]', data.date_retour)
    /* L'adresse d'arrivee du retour, quand le client en veut une autre que son
       point de depart. Elle manquait a Stripe : le webhook ne pouvait donc pas
       creer le retour lui-meme. */
    params.set('metadata[adresse_arrivee_retour]',
      (data.adresse_arrivee_retour?.trim() || data.adresse_depart).slice(0, 499))
    /* Le partage du montant entre les deux trajets est decide ICI, une fois,
       et transmis. Le webhook se contente de soustraire : les deux courses
       font alors EXACTEMENT la somme encaissee.

       Avant le 2026-11-04, personne ne decidait ce partage. Le formulaire
       donnait la moitie au retour, et le webhook donnait le TOTAL a l'aller.
       Course de M. Soter Ranguin, 2026-11-02 : 283 EUR encaisses, 283 + 142 =
       425 EUR enregistres. 142 EUR de chiffre d'affaires qui n'existaient pas.

       Le surcout des arrets est retire avant de partager : il porte sur
       l'aller, pas sur le retour. */
    params.set('metadata[prix_retour]', String(partRetour(prixServeur, surcoutEtapes)))
  }
  if (data.code_parrainage) {
    params.set('metadata[code_parrainage]', data.code_parrainage)
  }
  if (creditRowsAppliquees.length > 0) {
    params.set('metadata[credit_parrainage_ids]', creditRowsAppliquees.join(','))
  }
  if (data.gclid) {
    // Identifiant de clic Google Ads — permet de remonter la conversion côté
    // serveur après paiement confirmé, indépendamment du consentement cookie.
    params.set('metadata[gclid]', data.gclid.slice(0, 499))
    params.set('metadata[ads_consent]', data.ads_consent ?? 'unknown')
  }

  /* Le retour n'est plus cree ici.
   *
   * Il l'etait avant d'ouvrir Stripe, donc avant tout paiement : un client qui
   * renoncait a la page de paiement laissait une course fantome dans le
   * planning, et la regle du projet — aucune ecriture en base avant paiement
   * confirme — etait enfreinte a cet endroit precis. Il naissait en outre
   * « paiement en attente » alors que le client venait de le payer, sans
   * client_id et sans facture.
   *
   * Il est desormais cree par le webhook, apres encaissement, a partir de
   * `metadata[date_retour]`, `metadata[adresse_arrivee_retour]` et
   * `metadata[prix_retour]` ci-dessus. */

  try {
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    })

    const json = await res.json() as { url: string; error?: { message?: string } }

    if (!res.ok) {
      console.error('[Stripe] API error:', json?.error?.message)
      return { error: json?.error?.message ?? `HTTP ${res.status}` }
    }

    // Événement Lead CAPI server-side — indépendant du consentement cookie
    capiLead({
      eventId:   `lead-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      email:     data.email     || undefined,
      phone:     data.telephone || undefined,
      firstName: data.prenom    || undefined,
      lastName:  data.nom       || undefined,
      value:     prixFinal,
      currency:  'EUR',
    }).catch(() => {})

    return { checkoutUrl: json.url }
  } catch (err: unknown) {
    const e = err as { message?: string }
    console.error('[Stripe] fetch error:', e?.message)
    return { error: `Connexion: ${e?.message}` }
  }
  return { error: 'Erreur inattendue' }
}
