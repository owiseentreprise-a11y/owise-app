/**
 * Branchement : téléchargement du registre national des transporteurs de personnes (fichier
 * ZIP de l'État contenant un seul CSV) et application aux autocaristes inscrits.
 *
 * Aucune bibliothèque : le ZIP est lu avec le module zlib de Node (méthode « deflate » ou
 * « stocké »), à partir du répertoire central, qui donne les tailles exactes.
 */
import { inflateRawSync } from 'node:zlib'
import { lireRegistre, decisionsRegistre, type Registre, type MiseAJourRegistre, type TransporteurRegistre } from '../registre'

export const URL_REGISTRE_VOYAGEURS = 'http://www2.transports.equipement.gouv.fr/registres/voyageurs/SITR_Liste_des_entreprises_Voyageurs_sortie_CSV.zip'

/** Le premier fichier .csv d'une archive ZIP, en texte UTF-8. */
export function csvDuZip(zip: Uint8Array): string {
  const b = Buffer.from(zip)
  /* Fin du répertoire central : signature 0x06054b50, cherchée depuis la fin. */
  let fin = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (b.readUInt32LE(i) === 0x06054b50) { fin = i; break }
  if (fin < 0) throw new Error('archive ZIP illisible (fin du répertoire central introuvable)')
  const nb = b.readUInt16LE(fin + 10)
  let p = b.readUInt32LE(fin + 16)
  for (let k = 0; k < nb; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('archive ZIP illisible (répertoire central)')
    const methode = b.readUInt16LE(p + 10)
    const taille = b.readUInt32LE(p + 20)
    const lNom = b.readUInt16LE(p + 28), lExtra = b.readUInt16LE(p + 30), lCom = b.readUInt16LE(p + 32)
    const local = b.readUInt32LE(p + 42)
    const nom = b.subarray(p + 46, p + 46 + lNom).toString('utf8')
    p += 46 + lNom + lExtra + lCom
    if (!nom.toLowerCase().endsWith('.csv')) continue
    if (b.readUInt32LE(local) !== 0x04034b50) throw new Error('archive ZIP illisible (en-tête local)')
    const debut = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28)
    const donnees = b.subarray(debut, debut + taille)
    if (methode === 0) return donnees.toString('utf8')
    if (methode === 8) return inflateRawSync(donnees).toString('utf8')
    throw new Error(`archive ZIP : méthode de compression ${methode} non prise en charge`)
  }
  throw new Error('aucun fichier CSV dans l\'archive du registre')
}

/** Télécharge et lit le registre. Lève une erreur plutôt que de rendre un registre douteux. */
export async function telechargerRegistre(url = URL_REGISTRE_VOYAGEURS): Promise<Registre> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`registre : HTTP ${r.status}`)
  return lireRegistre(csvDuZip(new Uint8Array(await r.arrayBuffer())))
}

type ClientEcriture = {
  from: (table: string) => {
    select: (c: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>
    update: (v: Record<string, unknown>) => { eq: (c: string, v: unknown) => PromiseLike<{ error: { message: string } | null }> }
  }
}

/**
 * Applique le registre aux autocaristes inscrits. `ecrire: false` = simulation : rien n'est
 * modifié, on rend seulement ce qui changerait.
 */
export async function appliquerRegistre(client: ClientEcriture, reg: Registre, jour: string, ecrire: boolean): Promise<MiseAJourRegistre[]> {
  const { data, error } = await client.from('autocar_transporteurs').select('id, siren, statut, motif_statut')
  if (error) throw new Error(`lecture autocar_transporteurs : ${error.message}`)
  const decisions = decisionsRegistre(reg, data as TransporteurRegistre[], jour)
  if (ecrire) {
    for (const d of decisions) {
      const { id, ...valeurs } = d
      const r = await client.from('autocar_transporteurs').update(valeurs).eq('id', id)
      if (r.error) throw new Error(`mise à jour de ${id} : ${r.error.message}`)
    }
  }
  return decisions
}
