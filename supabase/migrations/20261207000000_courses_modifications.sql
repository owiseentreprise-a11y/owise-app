-- Journal des modifications d'une course, et de qui en a été averti.
--
-- POURQUOI. Le 2026-12-07, deux courses réelles ont été modifiées trois fois
-- de suite : une adresse e-mail fausse, puis une adresse de départ, puis des
-- dates, puis des dates à nouveau. Rien, nulle part, ne disait si le client
-- avait été prévenu, ni le chauffeur déjà affecté. L'exploitant a dû poser la
-- question, et la réponse a dû être cherchée dans les journaux d'envoi.
--
-- Sans trace, une modification silencieuse ne se voit jamais — c'est ce qui a
-- laissé un chauffeur avec une date fausse dans son planning.
--
-- Table AJOUTÉE, aucune colonne existante touchée. L'application sait
-- fonctionner avant comme après cette migration : `journaliserModification`
-- ignore l'absence de la table (voir src/lib/journal-modifications.ts).

create table if not exists public.courses_modifications (
  id                   uuid primary key default gen_random_uuid(),
  course_id            uuid not null references public.courses(id) on delete cascade,
  modifiee_le          timestamptz not null default now(),

  -- L'administrateur auteur du changement. `set null` et non `cascade` : la
  -- trace ne doit pas disparaître parce qu'un compte a été supprimé — c'est la
  -- modification qui compte, plus que son auteur.
  par                  uuid references auth.users(id) on delete set null,

  -- [{ champ, libelle, avant, apres }], déjà rédigé, tel qu'affiché et envoyé.
  -- Rédigé et non brut : une relecture dans six mois doit montrer ce que les
  -- gens ont réellement lu, même si le formatage de l'application a changé.
  changements          jsonb not null default '[]'::jsonb,

  client_prevenu_le    timestamptz,
  -- L'adresse RÉELLEMENT servie, et pas seulement « oui, envoyé » : dans le
  -- dossier fondateur, les envois partaient vers une adresse erronée et le
  -- système les comptait comme réussis.
  client_prevenu_a     text,

  chauffeur_prevenu_le timestamptz,
  chauffeur_prevenu_a  text
);

create index if not exists courses_modifications_course_idx
  on public.courses_modifications (course_id, modifiee_le desc);

alter table public.courses_modifications enable row level security;

-- Seuls les administrateurs lisent ce journal : il contient l'avant/après de
-- coordonnées de passagers.
--
-- AUCUNE politique d'écriture, volontairement : les écritures passent par la
-- clé de service depuis les server actions, qui contourne RLS. Un client du
-- navigateur ne peut donc rien insérer ici, ni falsifier un « client prévenu ».
drop policy if exists "admins lisent le journal des modifications"
  on public.courses_modifications;

create policy "admins lisent le journal des modifications"
  on public.courses_modifications
  for select
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

comment on table public.courses_modifications is
  'Journal des modifications d''une course et des avis envoyés au client et au chauffeur. Créé le 2026-12-07, après un dossier où trois modifications successives n''ont prévenu personne.';
