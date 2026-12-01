-- Module AUTOCAR — PLATEFORME DE MISE EN RELATION (décision de l'exploitant du 2026-12-01, AUTOCAR.md § 9).
-- Le client demande, les autocaristes répondent avec leur prix et leurs conditions, le client signe et paie
-- l'autocariste directement. La plateforme touche une commission payée par l'autocariste, seulement si le
-- voyage a eu lieu. Règles : src/modules/autocar/plateforme.ts ; contrôle : scripts/test-autocar-plateforme.mts.
-- Accès fermé (RLS sans politique) : seul le serveur, avec la clé de service, lit et écrit.
-- Aucune suppression destructrice : les clés étrangères sont en RESTRICT, on change un statut.

/* ───── Réglages (une seule ligne) ───── */
create table public.autocar_plateforme (
  id int primary key default 1 check (id = 1),
  commission_taux_defaut numeric(5,2) not null check (commission_taux_defaut > 0 and commission_taux_defaut <= 50),
  offres_max int not null check (offres_max >= 1),
  delai_reponse_heures int not null check (delai_reponse_heures >= 1),
  confirmation_tacite_jours int not null check (confirmation_tacite_jours >= 1),
  exclusion_note_min numeric(3,2) not null check (exclusion_note_min > 1 and exclusion_note_min <= 5),
  exclusion_avis_min int not null check (exclusion_avis_min >= 1),
  registre_age_max_jours int not null check (registre_age_max_jours >= 1),
  cgu_transporteur_version text not null check (length(trim(cgu_transporteur_version)) > 0),
  documents_obligatoires text[] not null check ('registre' = any(documents_obligatoires) and 'assurance_rc' = any(documents_obligatoires)),
  estimation_ecart_bas_pourcent numeric(5,2) not null check (estimation_ecart_bas_pourcent >= 0 and estimation_ecart_bas_pourcent < 100),
  anti_contournement_mois int not null check (anti_contournement_mois >= 1)
);
alter table public.autocar_plateforme enable row level security;
comment on table public.autocar_plateforme is 'Réglages de la plateforme de mise en relation autocar : commission, délais, seuils. Une seule ligne.';
insert into public.autocar_plateforme values
  (1, 15, 6, 24, 7, 4, 3, 7, '2026-12-01', array['registre','licence','assurance_rc','urssaf','kbis'], 20, 12);

/* ───── Taux de commission particuliers (par prestation et/ou département) ───── */
create table public.autocar_commission_taux (
  id bigint generated always as identity primary key,
  type_prestation text check (type_prestation in ('aller_simple','aller_retour','circuit','transfert','mise_a_disposition')),
  departement text,
  taux numeric(5,2) not null check (taux > 0 and taux <= 50),
  check (type_prestation is not null or departement is not null),
  unique nulls not distinct (type_prestation, departement)
);
alter table public.autocar_commission_taux enable row level security;
comment on table public.autocar_commission_taux is 'Exceptions au taux de commission par défaut. Le cas le plus précis gagne (prestation + département, puis département, puis prestation).';

/* ───── Autocaristes ───── */
create table public.autocar_transporteurs (
  id uuid primary key default gen_random_uuid(),
  siren text not null unique check (siren ~ '^[0-9]{9}$'),
  raison_sociale text not null,
  email text not null,
  telephone text,
  statut text not null default 'en_attente' check (statut in ('en_attente','verifie','suspendu','exclu')),
  motif_statut text,
  au_registre boolean not null default false,
  numero_registre text,
  registre_lu_le date,
  cgu_version text,
  cgu_acceptees_le timestamptz,
  cgu_ip text,
  departements text[] not null default '{}',
  places_max int check (places_max > 0),
  nb_vehicules int check (nb_vehicules > 0),
  stripe_customer_id text,
  moyen_paiement_ok boolean not null default false,
  auth_user_id uuid unique,
  cree_le timestamptz not null default now()
);
alter table public.autocar_transporteurs enable row level security;
comment on table public.autocar_transporteurs is 'Autocaristes inscrits sur la plateforme. Jamais supprimés : statut suspendu ou exclu.';

create table public.autocar_transporteur_documents (
  id uuid primary key default gen_random_uuid(),
  transporteur_id uuid not null references public.autocar_transporteurs(id) on delete restrict,
  type text not null check (type in ('registre','licence','assurance_rc','urssaf','kbis')),
  fichier text,
  expire_le date,
  valide boolean not null default false,
  verifie_le timestamptz,
  note text,
  depose_le timestamptz not null default now()
);
alter table public.autocar_transporteur_documents enable row level security;
create index on public.autocar_transporteur_documents (transporteur_id, type);

/* ───── Demandes des clients ───── */
create table public.autocar_demandes (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  jeton_acces text not null unique,
  type_prestation text not null check (type_prestation in ('aller_simple','aller_retour','circuit','transfert','mise_a_disposition')),
  departement_depart text not null,
  passagers int not null check (passagers > 0),
  jour_depart date not null,
  jour_retour date not null check (jour_retour >= jour_depart),
  programme jsonb not null,
  estimation_ttc_centimes int check (estimation_ttc_centimes >= 0),
  client_type text not null check (client_type in ('particulier','professionnel','association','public')),
  client_nom text not null,
  client_email text not null,
  client_telephone text,
  etat text not null default 'ouverte' check (etat in ('ouverte','offre_acceptee','close_sans_suite','annulee')),
  cree_le timestamptz not null default now(),
  acceptee_le timestamptz
);
alter table public.autocar_demandes enable row level security;
comment on table public.autocar_demandes is 'Demandes de transport en autocar. Le jeton_acces ouvre la page privée de comparaison des offres.';

/* ───── Offres des autocaristes ───── */
create table public.autocar_offres (
  id uuid primary key default gen_random_uuid(),
  demande_id uuid not null references public.autocar_demandes(id) on delete restrict,
  transporteur_id uuid not null references public.autocar_transporteurs(id) on delete restrict,
  prix_ttc_centimes int not null check (prix_ttc_centimes > 0),
  conditions_fichier text,
  message text,
  valable_jusqu_au date not null,
  etat text not null default 'envoyee' check (etat in ('envoyee','vue','acceptee','refusee','expiree','retiree')),
  recue_le timestamptz not null default now(),
  vue_le timestamptz,
  unique (demande_id, transporteur_id)
);
alter table public.autocar_offres enable row level security;
create unique index autocar_offres_une_acceptee on public.autocar_offres (demande_id) where etat = 'acceptee';

/* ───── Commissions ───── */
create table public.autocar_commissions (
  id uuid primary key default gen_random_uuid(),
  offre_id uuid not null unique references public.autocar_offres(id) on delete restrict,
  taux numeric(5,2) not null check (taux > 0 and taux <= 50),
  assiette_ttc_centimes int not null check (assiette_ttc_centimes > 0),
  montant_centimes int not null check (montant_centimes >= 0),
  transporteur_dit text check (transporteur_dit in ('realise','non_realise')),
  client_dit text check (client_dit in ('realise','non_realise')),
  etat text not null default 'attente_voyage' check (etat in ('attente_voyage','a_confirmer','due','facturee','payee','echec_paiement','sans_objet','litige')),
  facture_numero text unique,
  stripe_payment_intent text,
  payee_le timestamptz,
  cree_le timestamptz not null default now()
);
alter table public.autocar_commissions enable row level security;
comment on table public.autocar_commissions is 'Commission figée à l''acceptation de l''offre (taux et assiette copiés : un changement de réglage ne la modifie pas).';

/* ───── Avis des clients ───── */
create table public.autocar_avis (
  id uuid primary key default gen_random_uuid(),
  offre_id uuid not null unique references public.autocar_offres(id) on delete restrict,
  note int not null check (note between 1 and 5),
  texte text,
  voyage_realise boolean not null,
  cree_le timestamptz not null default now()
);
alter table public.autocar_avis enable row level security;
