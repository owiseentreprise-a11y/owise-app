-- Module AUTOCAR — accès des autocaristes par LIEN PRIVÉ (pas de mot de passe), et dépôt de leurs pièces.
-- Seule l'empreinte SHA-256 du jeton est gardée : une fuite de la base ne donne accès à aucun espace.
alter table public.autocar_transporteurs
  add column jeton_hash text unique,
  add column jeton_cree_le timestamptz;
comment on column public.autocar_transporteurs.jeton_hash is 'Empreinte SHA-256 (hex) du jeton du lien privé de l''autocariste. Le jeton lui-même n''est jamais stocké.';

-- Pièces des autocaristes et conditions jointes aux offres : bucket PRIVÉ, lu seulement par le serveur.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('autocar-documents', 'autocar-documents', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;
