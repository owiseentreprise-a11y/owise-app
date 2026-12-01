-- Module AUTOCAR — PHASE DE LANCEMENT (décision de l'exploitant du 2026-12-01).
-- Peu d'autocaristes au départ et pas de réactivité immédiate : l'exploitant les sollicite lui-même
-- (e-mail, téléphone). Offres fermes annoncées sous 24 h, 48 h pour un voyage de plusieurs jours.
-- Commission facturée après le voyage, payable par virement à 30 jours (carte non exigée).
-- Assurance vérifiée AVANT que le client puisse signer.
-- Une offre saisie par l'exploitant n'est montrée au client qu'une fois CONFIRMÉE par l'autocariste
-- (c'est son prix, pas celui de la plateforme : voir reports/Prix instantané plateforme autocar.md).
alter table public.autocar_plateforme
  add column mode text not null default 'lancement' check (mode in ('lancement','automatique')),
  add column delai_reponse_circuit_heures int not null default 48 check (delai_reponse_circuit_heures >= 1),
  add column carte_obligatoire boolean not null default false,
  add column pieces_avant_signature text[] not null default array['assurance_rc'] check ('assurance_rc' = any(pieces_avant_signature)),
  add column commission_delai_paiement_jours int not null default 30 check (commission_delai_paiement_jours between 1 and 60);
alter table public.autocar_plateforme add constraint autocar_plateforme_delais check (delai_reponse_circuit_heures >= delai_reponse_heures);

alter table public.autocar_transporteurs
  add column origine text not null default 'inscription' check (origine in ('inscription','invitation')),
  add column note_interne text;
comment on column public.autocar_transporteurs.origine is 'inscription = s''est inscrit lui-même ; invitation = sollicité par l''exploitant depuis le registre.';

alter table public.autocar_offres
  add column origine text not null default 'transporteur' check (origine in ('transporteur','saisie_exploitant')),
  add column confirmee_le timestamptz,
  add column confirmation_ip text,
  add column jeton_confirmation_hash text unique,
  add column preuve text,
  add constraint autocar_offres_saisie_confirmee check (origine = 'transporteur' or etat in ('envoyee','retiree','expiree') or confirmee_le is not null);
comment on column public.autocar_offres.origine is 'saisie_exploitant = prix reçu par téléphone ou e-mail, saisi par l''exploitant : invisible du client tant que l''autocariste ne l''a pas confirmé (confirmee_le).';

/* Demandes envoyées à la main : qui a été sollicité, quand, comment. */
create table public.autocar_sollicitations (
  id uuid primary key default gen_random_uuid(),
  demande_id uuid not null references public.autocar_demandes(id) on delete restrict,
  transporteur_id uuid not null references public.autocar_transporteurs(id) on delete restrict,
  canal text not null check (canal in ('email','telephone')),
  envoyee_le timestamptz not null default now(),
  jeton_hash text unique,
  reponse text check (reponse in ('offre','refus','sans_reponse')),
  note text,
  unique (demande_id, transporteur_id)
);
alter table public.autocar_sollicitations enable row level security;

alter table public.autocar_commissions
  add column moyen text not null default 'virement' check (moyen in ('virement','carte')),
  add column facturee_le date,
  add column echeance date;
