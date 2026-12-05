-- Module AUTOCAR — séparer le nom de la PERSONNE du nom de sa STRUCTURE.
--
-- POURQUOI. Le formulaire ne demandait qu'un champ, « Nom ou structure ». Au moment de
-- rappeler, impossible de savoir si on demande Martin Dupont ou le club de handball de
-- Creil — et un club, une entreprise ou une école a un nom distinct de celui de la
-- personne qui écrit. Deux champs valent mieux qu'un ambigu, et le second n'apparaît
-- que s'il a un sens : un particulier n'en voit qu'un, donc aucune demande perdue.
alter table public.autocar_demandes add column if not exists client_structure text;
comment on column public.autocar_demandes.client_structure is
  'Nom de l''association, de l''entreprise ou de l''établissement. Null pour un particulier. Le nom de la personne reste dans client_nom.';
