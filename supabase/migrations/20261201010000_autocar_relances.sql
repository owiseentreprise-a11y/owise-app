-- Module AUTOCAR — calendrier des relances d'un dossier, du devis au dernier paiement (2026-12-01).
-- Validé par l'exploitant le 2026-12-01 ; alertes reçues sur WhatsApp ET dans l'administration.
-- Chaque ligne : quand (ancre + décalage en jours), à qui, dans quel état du dossier.
-- Dans une même famille, si plusieurs relances sont dues le même jour, seule la plus récente part.
create table public.autocar_relances (
  code            text primary key,
  nom             text not null,
  famille         text not null,
  ancre           text not null check (ancre in ('envoi', 'expiration', 'acceptation', 'echeance_solde', 'depart', 'retour', 'facture_supplements')),
  decalage_jours  integer not null,
  destinataire    text not null check (destinataire in ('client', 'exploitant')),
  etats           text[] not null,
  montant_min_ttc numeric(10,2),
  ouvertures_min  integer,
  clients         text not null default 'tous' check (clients in ('tous', 'prive', 'public')),
  actif           boolean not null default true,
  ordre           integer not null default 0,
  updated_at      timestamptz not null default now()
);
comment on table public.autocar_relances is
  'Module autocar : relances au client et alertes à l''exploitant, du devis envoyé au dernier paiement. Délais modifiables.';

insert into public.autocar_relances (code, nom, famille, ancre, decalage_jours, destinataire, etats, ouvertures_min, clients, ordre) values
  -- Devis envoyé, pas encore accepté
  ('devis_rappel',         'Des questions sur votre devis ?',                          'devis',              'envoi',               2, 'client',     '{devis_envoye}',             null, 'tous',   10),
  ('devis_ouvert',         'À appeler : devis ouvert 3 fois sans réponse',             'alerte_devis_ouvert','envoi',               0, 'exploitant', '{devis_envoye}',             3,    'tous',   20),
  ('devis_appel',          'À appeler : devis sans réponse depuis 5 jours',            'alerte_devis',       'envoi',               5, 'exploitant', '{devis_envoye}',             null, 'tous',   30),
  ('devis_expire_bientot', 'Votre devis expire dans 3 jours',                          'devis',              'expiration',         -3, 'client',     '{devis_envoye}',             null, 'tous',   40),
  ('devis_raison_perte',   'Pourquoi n''avez-vous pas réservé ? (un clic)',            'perte',              'expiration',          1, 'client',     '{expire}',                   null, 'tous',   50),
  -- Devis accepté, acompte attendu
  ('acompte_rappel',       'Rappel : acompte à régler pour confirmer la réservation',  'acompte',            'acceptation',         2, 'client',     '{accepte}',                  null, 'prive',  60),
  ('acompte_alerte',       'Acompte non payé 5 jours après l''acceptation',            'alerte_acompte',     'acceptation',         5, 'exploitant', '{accepte}',                  null, 'prive',  70),
  ('bon_commande_alerte',  'Client public : obtenir le bon de commande',               'alerte_public',      'acceptation',         0, 'exploitant', '{accepte}',                  null, 'public', 80),
  -- Réservé, solde attendu (échéance du solde = J-7 dans les réglages)
  ('solde_annonce',        'Votre solde est à régler avant l''échéance',               'solde',              'echeance_solde',     -7, 'client',     '{acompte_paye}',             null, 'prive',  90),
  ('solde_rappel',         'Rappel : solde à régler',                                  'solde',              'echeance_solde',     -3, 'client',     '{acompte_paye}',             null, 'prive', 100),
  ('solde_dernier',        'Dernier rappel : solde à régler aujourd''hui',             'solde',              'echeance_solde',      0, 'client',     '{acompte_paye}',             null, 'prive', 110),
  ('solde_alerte',         'ALERTE : solde impayé — le car ne part pas impayé',        'alerte_solde',       'echeance_solde',      1, 'exploitant', '{acompte_paye}',             null, 'prive', 120),
  -- Avant et après le voyage
  ('feuille_route',        'Feuille de route : rendez-vous, conducteur, téléphone',    'feuille_route',      'depart',             -2, 'client',     '{solde_paye}',               null, 'tous',  130),
  ('merci_avis',           'Merci, et votre avis sur Google',                          'apres',              'retour',              1, 'client',     '{realise,supplements_dus}',  null, 'tous',  140),
  ('supplements_rappel',   'Rappel : facture de suppléments à régler',                 'supplements',        'facture_supplements', 7, 'client',     '{supplements_dus}',          null, 'tous',  150),
  ('supplements_relance',  'Relance : facture de suppléments impayée',                 'supplements',        'facture_supplements',15, 'client',     '{supplements_dus}',          null, 'tous',  160),
  ('supplements_alerte',   'Suppléments impayés depuis 15 jours',                      'alerte_supplements', 'facture_supplements',15, 'exploitant', '{supplements_dus}',          null, 'tous',  170);

alter table public.autocar_relances enable row level security;
