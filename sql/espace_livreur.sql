-- ============================================================
--  Espace livreur — décembre 2026
--  À exécuter UNE fois dans Supabase → SQL Editor (tout coller, « Run »).
--
--  Un compte lié à un livreur (table comptes_livreurs) ne peut plus, même
--  en appelant la base directement :
--    • lire / modifier que les commandes de SON livreur (recipient.delivery) ;
--    • créer ou supprimer une commande ;
--    • lire les réglages des autres comptes (clés API Ozon, factures, etc.) ;
--    • toucher aux bons de ramassage / retour.
--  Ses factures lui sont servies, filtrées, par la fonction factures_du_livreur().
--
--  Les comptes de l'équipe qui ne sont PAS dans comptes_livreurs ne changent pas :
--  les règles ajoutées ici sont « restrictive » et ne s'appliquent qu'aux livreurs.
-- ============================================================
begin;

-- 1) Quel compte est un livreur, et lequel.
create table if not exists comptes_livreurs (
  email      text primary key,           -- en minuscules
  livreur    text not null,              -- nom exact du livreur (ex : YOUNES)
  actif      boolean not null default true,
  created_at timestamptz not null default now()
);
alter table comptes_livreurs enable row level security;

drop policy if exists "lecture de son compte" on comptes_livreurs;
create policy "lecture de son compte" on comptes_livreurs
  for select to authenticated
  using (email = lower(auth.jwt() ->> 'email') or is_shop_admin());

drop policy if exists "gestion par un admin" on comptes_livreurs;
create policy "gestion par un admin" on comptes_livreurs
  for all to authenticated
  using (is_shop_admin()) with check (is_shop_admin());

-- 2) Le livreur du compte connecté (NULL si ce n'est pas un livreur).
create or replace function livreur_du_compte()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select livreur from comptes_livreurs
  where email = lower(auth.jwt() ->> 'email') and actif
  limit 1;
$$;
revoke execute on function livreur_du_compte() from anon, public;
grant execute on function livreur_du_compte() to authenticated;

-- 3) Commandes : un livreur ne voit et ne modifie que les siennes,
--    ne crée rien, ne supprime rien.
drop policy if exists "livreur : ses commandes" on orders;
create policy "livreur : ses commandes" on orders
  as restrictive for all to authenticated
  using (
    livreur_du_compte() is null
    or lower(trim(recipient ->> 'delivery')) = lower(trim(livreur_du_compte()))
  )
  with check (
    livreur_du_compte() is null
    or lower(trim(recipient ->> 'delivery')) = lower(trim(livreur_du_compte()))
  );

drop policy if exists "livreur : pas de creation" on orders;
create policy "livreur : pas de creation" on orders
  as restrictive for insert to authenticated
  with check (livreur_du_compte() is null);

drop policy if exists "livreur : pas de suppression" on orders;
create policy "livreur : pas de suppression" on orders
  as restrictive for delete to authenticated
  using (livreur_du_compte() is null);

-- 4) Réglages : un livreur ne lit / n'écrit que SES propres lignes.
drop policy if exists "livreur : ses reglages" on settings;
create policy "livreur : ses reglages" on settings
  as restrictive for all to authenticated
  using (livreur_du_compte() is null or user_id = auth.uid())
  with check (livreur_du_compte() is null or user_id = auth.uid());

-- 5) Tables internes interdites à un livreur (seulement si elles existent).
do $$
declare t text;
begin
  foreach t in array array['bons_ramassage', 'bons_retour', 'boutique', 'shop_settings'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "livreur : interdit" on %I', t);
      execute format('create policy "livreur : interdit" on %I as restrictive for all to authenticated
                      using (livreur_du_compte() is null) with check (livreur_du_compte() is null)', t);
    end if;
  end loop;
  -- Historique : seulement celui de ses commandes.
  if to_regclass('public.order_history') is not null then
    execute 'drop policy if exists "livreur : son historique" on order_history';
    execute 'create policy "livreur : son historique" on order_history as restrictive for all to authenticated
             using (livreur_du_compte() is null or exists (select 1 from orders o where o.id = order_history.order_id))
             with check (livreur_du_compte() is null or exists (select 1 from orders o where o.id = order_history.order_id))';
  end if;
end $$;

-- 6) Ses factures, et seulement les siennes, lues dans les réglages de l'équipe.
create or replace function factures_du_livreur()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(f), '[]'::jsonb)
  from (
    select value::jsonb as value from settings
    where key = 'victoury_factures' and jsonb_typeof(value::jsonb) = 'array'
    order by updated_at desc nulls last
    limit 1
  ) s,
  jsonb_array_elements(s.value) f
  where livreur_du_compte() is not null
    and lower(trim(f ->> 'livreur')) = lower(trim(livreur_du_compte()));
$$;
revoke execute on function factures_du_livreur() from anon, public;
grant execute on function factures_du_livreur() to authenticated;

commit;

-- ── Contrôle : les règles « livreur » posées
select tablename, policyname, permissive, cmd from pg_policies
where schemaname = 'public' and policyname like 'livreur%'
order by tablename;
