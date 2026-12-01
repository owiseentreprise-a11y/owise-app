/**
 * Branchement du module autocar sur une base Supabase.
 *
 * Le module ne connaît pas le client du site principal : l'appelant lui passe un client
 * Supabase (clé de service, côté serveur). Le jour où l'activité devient un
 * site à part, seul ce fichier change de base.
 */
import { normaliserReglages, type Reglages } from '../reglages'
import { normaliserPlateforme, type ReglagesPlateforme } from '../plateforme'

/** Le strict nécessaire d'un client Supabase, pour ne dépendre d'aucune version précise. */
type ClientLecture = {
  from: (table: string) => {
    select: (colonnes: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> & {
      eq: (col: string, val: unknown) => { single: () => PromiseLike<{ data: unknown; error: { message: string } | null }> }
    }
  }
}

export async function lireReglagesAutocar(client: ClientLecture): Promise<Reglages> {
  const [cat, lieux, pays, saisons, annulation, options, stationnements, mentions, joursEnfants, liaisons, param] = await Promise.all([
    client.from('autocar_categories').select('*'),
    client.from('autocar_lieux').select('*'),
    client.from('autocar_pays').select('*'),
    client.from('autocar_saisons').select('*'),
    client.from('autocar_annulation').select('*'),
    client.from('autocar_options').select('*'),
    client.from('autocar_stationnements').select('*'),
    client.from('autocar_mentions').select('*'),
    client.from('autocar_jours_interdits_enfants').select('*'),
    client.from('autocar_liaisons_peage').select('*'),
    client.from('autocar_parametres').select('*').eq('id', 1).single(),
  ])
  for (const [nom, r] of [['autocar_categories', cat], ['autocar_lieux', lieux], ['autocar_pays', pays], ['autocar_saisons', saisons], ['autocar_annulation', annulation], ['autocar_options', options], ['autocar_stationnements', stationnements], ['autocar_mentions', mentions], ['autocar_jours_interdits_enfants', joursEnfants], ['autocar_liaisons_peage', liaisons], ['autocar_parametres', param]] as const) {
    if (r.error) throw new Error(`lecture ${nom} : ${r.error.message}`)
  }
  return normaliserReglages({
    categories: cat.data as Record<string, unknown>[],
    lieux: lieux.data as Record<string, unknown>[],
    pays: pays.data as Record<string, unknown>[],
    saisons: saisons.data as Record<string, unknown>[],
    annulation: annulation.data as Record<string, unknown>[],
    options: options.data as Record<string, unknown>[],
    stationnements: stationnements.data as Record<string, unknown>[],
    mentions: mentions.data as Record<string, unknown>[],
    joursInterditsEnfants: joursEnfants.data as Record<string, unknown>[],
    liaisonsPeage: liaisons.data as Record<string, unknown>[],
    parametres: param.data as Record<string, unknown>,
  })
}

/** Réglages de la plateforme de mise en relation (commission, délais, seuils). */
export async function lirePlateforme(client: ClientLecture): Promise<ReglagesPlateforme> {
  const [param, taux] = await Promise.all([
    client.from('autocar_plateforme').select('*').eq('id', 1).single(),
    client.from('autocar_commission_taux').select('*'),
  ])
  if (param.error) throw new Error(`lecture autocar_plateforme : ${param.error.message}`)
  if (taux.error) throw new Error(`lecture autocar_commission_taux : ${taux.error.message}`)
  return normaliserPlateforme({ parametres: param.data as Record<string, unknown>, taux: taux.data as Record<string, unknown>[] })
}
