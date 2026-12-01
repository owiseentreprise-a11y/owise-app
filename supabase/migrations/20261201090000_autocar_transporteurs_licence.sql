-- Module AUTOCAR — ce que le registre national dit de la licence communautaire de chaque autocariste.
-- copies_lc = nombre de copies conformes valides = nombre de cars qu'il peut faire rouler en même temps.
alter table public.autocar_transporteurs
  add column copies_lc int not null default 0 check (copies_lc >= 0),
  add column fin_lc date;
comment on column public.autocar_transporteurs.copies_lc is 'Copies conformes valides de la licence communautaire, lues dans le registre national (lundi et jeudi).';
