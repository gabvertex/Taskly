-- Taskly | Solo lettura. Eseguire nel SQL Editor del progetto di produzione.
-- Controlla la configurazione delle 19 tabelle attese senza leggere dati utente.
-- Le policy vanno anche esaminate per ruolo e provate con account distinti.
with expected(name) as (
  values ('profiles'), ('tasks'), ('workspaces'), ('workspace_members'),
    ('documents'), ('doc_versions'), ('pages'), ('ideas'), ('goals'),
    ('templates'), ('notifications'), ('workspace_comments'),
    ('workspace_document_mentions'), ('activity'), ('analytics'),
    ('meetings'), ('integrations'), ('analytics_events'), ('support_requests')
), inspected as (
  select e.name, c.oid, c.relrowsecurity,
    (select count(*) from pg_catalog.pg_policy p where p.polrelid = c.oid) as policies,
    case when e.name = 'profiles' and c.oid is not null then
      case when exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = c.oid
                         and a.attname = 'subscription' and not a.attisdropped)
      then has_column_privilege('authenticated', c.oid, 'subscription', 'UPDATE')
        or has_column_privilege('anon', c.oid, 'subscription', 'UPDATE')
      end
    end as client_subscription_update
  from expected e
  left join pg_catalog.pg_class c on c.relname = e.name
    and c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
)
select name as tabella, relrowsecurity as rls, policies as numero_policy,
  client_subscription_update as permesso_update_abbonamento,
  case when oid is null then 'Tabella mancante'
       when not relrowsecurity then 'RLS disattivata'
       when name = 'profiles' and client_subscription_update is null then 'Colonna subscription mancante'
       when client_subscription_update then 'Rivedere i permessi di scrittura su subscription'
       when name = 'support_requests' and (has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE')
         or has_table_privilege('authenticated', oid, 'SELECT,INSERT,UPDATE,DELETE')
         or not has_table_privilege('service_role', oid, 'INSERT')) then 'Rivedere accesso al supporto'
       when policies = 0 and name in ('workspace_document_mentions', 'support_requests') then 'Solo server previsto'
       when policies = 0 then 'Nessuna policy, controllare accesso previsto'
       else 'RLS attiva' end as esito
from inspected order by name;
