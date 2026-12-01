-- Plateforme autocar : preuves d'acceptation des conditions, adresse du siege
-- (facture de commission), et journal des relances automatiques.

-- Le client accepte les conditions en deposant sa demande : on garde la
-- version, l'instant et l'adresse IP (preuve, art. 1367 C. civ.). Meme chose
-- pour le clic qui forme le contrat de transport.
alter table public.autocar_demandes
  add column if not exists cgu_version text,
  add column if not exists cgu_acceptees_le timestamptz,
  add column if not exists cgu_ip text,
  add column if not exists acceptee_ip text;

-- L'adresse du siege figure obligatoirement sur la facture de commission
-- (art. L441-9 C. com.). Le registre ne la donne pas.
alter table public.autocar_transporteurs
  add column if not exists adresse_siege text;

-- Une relance ne part qu'une fois : la cle (« soll:<id>:rappel »,
-- « com:<id>:r1 »...) est la preuve qu'elle est partie.
create table if not exists public.autocar_relances_envoyees (
  cle text primary key,
  destinataire text not null check (destinataire in ('client', 'autocariste', 'exploitant')),
  envoyee_le timestamptz not null default now()
);
alter table public.autocar_relances_envoyees enable row level security;

-- Fin de participation notifiee AVEC preavis de 30 jours (reglement P2B art. 4.2,
-- conditions des autocaristes art. 12) : le cron des relances passe le statut a
-- « exclu » ce jour-la. Applique separement (migration autocar_fin_participation).
alter table public.autocar_transporteurs add column if not exists fin_participation_le date;
