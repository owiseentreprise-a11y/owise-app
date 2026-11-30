-- Module AUTOCAR — trajets d'autoroute courants, avec leurs péages RÉELS (2026-12-01).
-- Les montants ne sont PAS ici : ils viennent des grilles officielles Sanef et SAPN au 01/02/2026
-- (src/modules/autocar/donnees/peages-sanef-sapn-2026.json, lues dans les PDF fournis par l'exploitant,
-- copie dans le dépôt privé peages/2026/). Cette table dit seulement par quelles gares passe chaque trajet.
-- Classe 3 = autocar à 2 essieux, classe 4 = 3 essieux et plus (ASFA). Montant TTC repris comme HT.
create table public.autocar_liaisons_peage (
  code text primary key,
  nom text not null,
  passages jsonb not null check (jsonb_typeof(passages) = 'array' and jsonb_array_length(passages) > 0),
  actif boolean not null default true,
  note text
);
alter table public.autocar_liaisons_peage enable row level security;
comment on table public.autocar_liaisons_peage is
  'Trajets d''autoroute connus : passages (gare d''entrée → gare de sortie, ou barrière) dans les grilles Sanef/SAPN. Le prix se lit dans les grilles, jamais ici.';

insert into public.autocar_liaisons_peage (code, nom, passages) values
  ('senlis_paris', 'Senlis ↔ Paris (A1)', '[{"entree": "sanef-senlis-n8", "sortie": "sanef-paris-roissy-peage-de-chamant"}]'),
  ('senlis_lille', 'Senlis ↔ Lille (A1)', '[{"entree": "sanef-senlis-n8", "sortie": "sanef-lille-dourges-peage-de-fresnes"}]'),
  ('paris_lille', 'Paris ↔ Lille (A1)', '[{"entree": "sanef-paris-roissy-peage-de-chamant", "sortie": "sanef-lille-dourges-peage-de-fresnes"}]'),
  ('compiegne_paris', 'Compiègne ↔ Paris (A1)', '[{"entree": "sanef-compiegne-ouest-n10", "sortie": "sanef-paris-roissy-peage-de-chamant"}]'),
  ('compiegne_lille', 'Compiègne ↔ Lille (A1)', '[{"entree": "sanef-compiegne-ouest-n10", "sortie": "sanef-lille-dourges-peage-de-fresnes"}]'),
  ('senlis_calais', 'Senlis ↔ Calais (A1 puis A26)', '[{"entree": "sanef-senlis-n8", "sortie": "sanef-calais-peage-de-setques"}]'),
  ('beauvais_paris', 'Beauvais ↔ Paris (A16)', '[{"entree": "sanef-beauvais-centre-n14", "sortie": "sanef-l-isle-adam-peage-d-amblainville"}]'),
  ('beauvais_amiens', 'Beauvais ↔ Amiens (A16)', '[{"entree": "sanef-beauvais-centre-n14", "sortie": "sanef-amiens-sud-peage-de-dury"}]'),
  ('beauvais_boulogne', 'Beauvais ↔ Boulogne-sur-Mer (A16)', '[{"entree": "sanef-beauvais-centre-n14", "sortie": "sanef-boulogne-est-peage-d-herquelingue"}]'),
  ('paris_reims', 'Paris ↔ Reims (A4)', '[{"entree": "sanef-paris-noisy-le-grand-peage-de-coutevroult", "sortie": "sanef-reims-ouest-peage-de-thillois-n22"}]'),
  ('paris_metz', 'Paris ↔ Metz (A4)', '[{"entree": "sanef-paris-noisy-le-grand-peage-de-coutevroult", "sortie": "sanef-metz-a31"}]'),
  ('paris_strasbourg', 'Paris ↔ Strasbourg (A4)', '[{"entree": "sanef-paris-noisy-le-grand-peage-de-coutevroult", "sortie": "sanef-strasbourg-peage-de-schwindratzheim"}]'),
  ('paris_rouen', 'Paris ↔ Rouen (A13)', '[{"entree": "sapn-poissy-orgeval-n7-a-mantes-sud-n12", "sortie": "sapn-criquebeuf-n20-a-maison-brulee-n24-rouen-les-essarts-a139"}]'),
  ('paris_caen', 'Paris ↔ Caen, route du Mont-Saint-Michel (A13)', '[{"entree": "sapn-poissy-orgeval-n7-a-mantes-sud-n12", "sortie": "sapn-caen"}]'),
  ('paris_deauville', 'Paris ↔ Deauville (A13)', '[{"entree": "sapn-poissy-orgeval-n7-a-mantes-sud-n12", "sortie": "sapn-pont-l-eveque-deauville-a132"}]');
