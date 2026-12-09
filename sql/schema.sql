-- Der Deckel – Datenbank für Supabase (Postgres ≥ 15)
-- Idempotent: darf mehrfach ausgeführt werden.
-- Von außen geht alles nur über die Funktionen weiter unten (Supabase-RPC).
-- Die Tabellen selbst sind für anon/authenticated komplett gesperrt.

-- ===================== Tabellen =====================

create table if not exists eintraege (
  id          bigint generated always as identity primary key,
  event       text         not null check (char_length(event) between 1 and 40),
  name        text         not null check (char_length(name) between 1 and 24),
  getraenk    text         not null check (char_length(getraenk) between 1 and 20),
  gramm       numeric(5,1) not null check (gramm between 0 and 60),  -- Gramm Alkohol, beim Eintragen festgeschrieben
  cid         uuid         not null unique,   -- vom Handy erzeugt: doppelt gesendete Einträge zählen nur einmal
  geraet      uuid         not null,          -- Handy, das eingetragen hat (nur zum Löschen)
  erstellt    timestamptz  not null default now(),  -- wann getrunken (Handyzeit, begrenzt auf die letzten 48 h)
  eingetragen timestamptz  not null default now()   -- wann der Eintrag beim Server ankam
);
create index if not exists eintraege_event_idx on eintraege (event, erstellt);
create index if not exists eintraege_geraet_idx on eintraege (geraet, eingetragen);
create index if not exists eintraege_eingang_idx on eintraege (event, eingetragen);

-- Angemeldete Namen, optional mit Selfie (im Browser auf 320 × 320 zugeschnitten, ca. 20–50 KB)
create table if not exists teilnehmer (
  event        text        not null,
  name         text        not null check (char_length(name) between 1 and 24),
  bild         text        check (char_length(bild) < 150000 and bild ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'),
  geraet       uuid        not null,   -- Handy, das den Namen angemeldet bzw. das Bild hochgeladen hat
  aktualisiert timestamptz not null default now(),
  primary key (event, name)
);

-- Einstellungen je Anlass (z. B. ?e=jga-tom)
create table if not exists anlaesse (
  event      text primary key check (char_length(event) between 1 and 40),
  titel      text check (char_length(titel) <= 40),
  ehrengast  text check (char_length(ehrengast) <= 24),           -- z. B. der Bräutigam oder das Geburtstagskind
  rolle      text not null default 'braeutigam' check (rolle in ('braeutigam', 'geburtstag')),
  tagwechsel smallint not null default 6 check (tagwechsel between 0 and 12)  -- Uhrzeit, ab der ein neuer Abend zählt
);
-- Übergang von der ersten Fassung (Spalte hieß braeutigam, es gab keine Rolle)
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'anlaesse' and column_name = 'braeutigam') then
    alter table anlaesse rename column braeutigam to ehrengast;
  end if;
end $$;
alter table anlaesse add column if not exists rolle text not null default 'braeutigam' check (rolle in ('braeutigam', 'geburtstag'));
drop function if exists admin_anlass_setzen(text, text, text, text, integer);
alter table anlaesse add column if not exists angelegt timestamptz not null default now();
alter table teilnehmer alter column bild drop not null;   -- Namen gibt es jetzt auch ohne Bild

-- Umbenannte Namen: Handys, die noch den alten Namen nutzen, landen automatisch beim neuen
create table if not exists aliase (
  event text not null,
  alt   text not null,
  neu   text not null,
  primary key (event, alt)
);

-- Wann ein Anlass zuletzt gelöscht wurde. Handys mit älterem Stand dürfen danach nichts mehr hineinschreiben
-- und setzen sich selbst zurück (sonst würden sie gemerkte Namen wieder anmelden).
create table if not exists loeschungen (
  event text primary key,
  zeit  timestamptz not null default now()
);

create table if not exists einstellungen (
  schluessel text primary key,
  wert       text not null
);

create table if not exists admin_fehlversuche (
  zeit timestamptz not null default now()
);

alter table eintraege          enable row level security;
alter table teilnehmer         enable row level security;
alter table anlaesse           enable row level security;
alter table aliase             enable row level security;
alter table einstellungen      enable row level security;
alter table admin_fehlversuche enable row level security;
alter table loeschungen        enable row level security;
revoke all on eintraege, teilnehmer, anlaesse, aliase, einstellungen, admin_fehlversuche, loeschungen from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ===================== Hilfsfunktionen (nicht von außen aufrufbar) =====================

create or replace function name_norm(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))
$$;

create or replace function name_aufloesen(p_event text, p_name text) returns text
language sql stable set search_path = public as $$
  select coalesce((select neu from aliase where event = p_event and alt = p_name), p_name)
$$;

-- Prüft den Admin-Code. Nach 20 falschen Versuchen in 10 Minuten ist für 10 Minuten Schluss.
create or replace function admin_ok(p_code text) returns boolean
language plpgsql set search_path = public as $$
begin
  delete from admin_fehlversuche where zeit < now() - interval '1 day';
  if (select count(*) from admin_fehlversuche where zeit > now() - interval '10 minutes') >= 20 then
    raise exception 'Zu viele falsche Versuche. Bitte 10 Minuten warten.';
  end if;
  if exists (select 1 from einstellungen
             where schluessel = 'admin_code'
               and wert = encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex')) then
    return true;
  end if;
  insert into admin_fehlversuche default values;
  return false;
end $$;

-- Stand des Handys (g, in ms) älter als die letzte Löschung des Anlasses?
create or replace function veraltet(p_event text, p_gen bigint) returns boolean
language sql stable set search_path = public as $$
  select exists (select 1 from loeschungen l where l.event = p_event
                 and (p_gen is null or (extract(epoch from l.zeit) * 1000)::bigint > p_gen))
$$;

-- ===================== Lesen =====================

-- Alles außer den Bildern in einem Abruf. e: [id, cid, name, getraenk, gramm, zeit_ms]
create or replace function stand(p_event text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'e',  coalesce((select jsonb_agg(jsonb_build_array(id, cid, name, getraenk, gramm,
                                     (extract(epoch from erstellt) * 1000)::bigint) order by erstellt, id)
                    from eintraege where event = p_event), '[]'::jsonb),
    'a',  (select jsonb_build_object('titel', titel, 'ehrengast', ehrengast, 'rolle', rolle, 'tagwechsel', tagwechsel)
           from anlaesse where event = p_event),
    'al', coalesce((select jsonb_agg(jsonb_build_array(alt, neu)) from aliase where event = p_event), '[]'::jsonb),
    'b',  coalesce((select jsonb_agg(jsonb_build_array(name, (extract(epoch from aktualisiert) * 1000)::bigint))
                    from teilnehmer where event = p_event and bild is not null), '[]'::jsonb),
    'n',  coalesce((select jsonb_agg(name order by name) from teilnehmer where event = p_event), '[]'::jsonb),
    'g',  coalesce((select (extract(epoch from zeit) * 1000)::bigint from loeschungen where event = p_event), 0)
  )
$$;

create or replace function bilder(p_event text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(name, bild)), '[]'::jsonb) from teilnehmer where event = p_event and bild is not null
$$;

-- ===================== Schreiben =====================

-- Nimmt einen Stapel von Änderungen vom Handy an (auch nach langer Zeit ohne Netz).
-- p_ops: [{"t":"neu","cid":"…","name":"Tom","k":"bier_gross","g":19.7,"zeit":"2026-12-12T21:14:00Z"},
--         {"t":"weg","cid":"…"}, {"t":"name","cid":"…","name":"Klaus","ueber":false}]
--         name = Namen anmelden; ueber = true übernimmt einen Namen, den bisher ein anderes Handy hatte
-- Kaputte Einzelteile werden übersprungen, damit der Rest durchgeht. Doppelt gesendete zählen einmal.
-- p_gen = 'g' aus stand, den das Handy zuletzt kannte. Ist der Anlass seitdem gelöscht worden: Rückgabe -1, nichts gespeichert.
drop function if exists sync(text, uuid, jsonb);
create or replace function sync(p_event text, p_geraet uuid, p_ops jsonb, p_gen bigint default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
  op jsonb;
  n  integer := 0;
begin
  if p_event is null or char_length(p_event) not between 1 and 40 or p_geraet is null then
    raise exception 'Ungültiger Anlass';
  end if;
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops) > 100 then
    raise exception 'Ungültige Daten';
  end if;
  if (select count(*) from eintraege where geraet = p_geraet and eingetragen > now() - interval '1 minute') > 200
     or (select count(*) from eintraege where event = p_event and eingetragen > now() - interval '1 minute') > 600 then
    raise exception 'Zu viele Einträge in kurzer Zeit';
  end if;
  if veraltet(p_event, p_gen) then return -1; end if;

  for op in select value from jsonb_array_elements(p_ops) loop
    begin
      if op->>'t' = 'neu' then
        insert into eintraege (event, name, getraenk, gramm, cid, geraet, erstellt)
        values (p_event,
                name_aufloesen(p_event, name_norm(op->>'name')),
                op->>'k',
                (op->>'g')::numeric,
                (op->>'cid')::uuid,
                p_geraet,
                least(now(), greatest(now() - interval '48 hours', coalesce((op->>'zeit')::timestamptz, now()))))
        on conflict (cid) do nothing;
        n := n + 1;
      elsif op->>'t' = 'weg' then
        delete from eintraege where cid = (op->>'cid')::uuid and geraet = p_geraet;
        n := n + 1;
      elsif op->>'t' = 'name' then
        insert into teilnehmer (event, name, geraet)
        values (p_event, name_aufloesen(p_event, name_norm(op->>'name')), p_geraet)
        on conflict (event, name) do update set geraet = excluded.geraet
          where coalesce((op->>'ueber')::boolean, false);
        n := n + 1;
      end if;
    exception when others then
      null;
    end;
  end loop;
  return n;
end $$;

-- Bild setzen: neu anlegen oder ersetzen, aber nur vom selben Handy (oder wenn es noch kein Bild gibt)
drop function if exists bild_setzen(text, text, text, uuid);
create or replace function bild_setzen(p_event text, p_name text, p_bild text, p_geraet uuid, p_gen bigint default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_name text := name_aufloesen(p_event, name_norm(p_name));
begin
  if veraltet(p_event, p_gen) then raise exception 'Dieser Anlass wurde gelöscht. Bitte Seite neu laden.'; end if;
  insert into teilnehmer (event, name, bild, geraet)
  values (p_event, v_name, p_bild, p_geraet)
  on conflict (event, name) do update
    set bild = excluded.bild, geraet = excluded.geraet, aktualisiert = now()
    where teilnehmer.geraet = excluded.geraet or teilnehmer.bild is null;
  return found;
end $$;

-- Ist der Name schon auf einem anderen Handy angemeldet? Verrät keine Geräte-Kennungen.
-- status: frei | meins | anderes (dann mit zuletzt = letzter Eintrag von dort, in ms)
create or replace function name_pruefen(p_event text, p_name text, p_geraet uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with n as (select name_aufloesen(p_event, name_norm(p_name)) as name),
       t as (select t.geraet from teilnehmer t, n where t.event = p_event and t.name = n.name)
  select case
    when not exists (select 1 from t) then jsonb_build_object('status', 'frei')
    when (select geraet from t) = p_geraet then jsonb_build_object('status', 'meins')
    else jsonb_build_object('status', 'anderes', 'zuletzt',
      (select (extract(epoch from max(e.erstellt)) * 1000)::bigint
         from eintraege e, n where e.event = p_event and e.name = n.name and e.geraet = (select geraet from t)))
  end
$$;

-- ===================== Admin =====================
-- Der erste, der einen Code festlegt, ist Admin. Zurücksetzen im SQL-Editor:
--   delete from einstellungen where schluessel = 'admin_code';

create or replace function admin_status() returns text
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from einstellungen where schluessel = 'admin_code') then 'gesetzt' else 'offen' end
$$;

create or replace function admin_festlegen(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if char_length(coalesce(p_code, '')) < 6 then
    raise exception 'Der Code braucht mindestens 6 Zeichen.';
  end if;
  insert into einstellungen (schluessel, wert)
  values ('admin_code', encode(sha256(convert_to(p_code, 'UTF8')), 'hex'))
  on conflict (schluessel) do nothing;
  return found;
end $$;

create or replace function admin_pruefen(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  return admin_ok(p_code);
end $$;

create or replace function admin_code_aendern(p_code text, p_neu text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  if char_length(coalesce(p_neu, '')) < 6 then
    return jsonb_build_object('ok', false, 'fehler', 'Der neue Code braucht mindestens 6 Zeichen.');
  end if;
  update einstellungen set wert = encode(sha256(convert_to(p_neu, 'UTF8')), 'hex') where schluessel = 'admin_code';
  return jsonb_build_object('ok', true);
end $$;

create or replace function admin_eintrag_loeschen(p_code text, p_event text, p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  delete from eintraege where id = p_id and event = p_event;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'geloescht', n);
end $$;

-- Umbenennen; gibt es den neuen Namen schon, werden beide zusammengelegt.
create or replace function admin_umbenennen(p_code text, p_event text, p_alt text, p_neu text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_alt text := name_norm(p_alt);
  v_neu text := name_norm(p_neu);
  n integer;
  vorhanden boolean;
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  if char_length(v_neu) not between 1 and 24 then
    return jsonb_build_object('ok', false, 'fehler', 'Der neue Name braucht 1 bis 24 Zeichen.');
  end if;
  if v_alt = v_neu then return jsonb_build_object('ok', true, 'verschoben', 0, 'zusammengelegt', false); end if;

  vorhanden := exists (select 1 from eintraege where event = p_event and name = v_neu)
            or exists (select 1 from teilnehmer where event = p_event and name = v_neu);

  update eintraege set name = v_neu where event = p_event and name = v_alt;
  get diagnostics n = row_count;

  if exists (select 1 from teilnehmer where event = p_event and name = v_neu) then
    update teilnehmer t set bild = a.bild, geraet = a.geraet, aktualisiert = now()   -- Ziel ohne Bild übernimmt das alte
      from teilnehmer a
      where t.event = p_event and t.name = v_neu and t.bild is null
        and a.event = p_event and a.name = v_alt and a.bild is not null;
    delete from teilnehmer where event = p_event and name = v_alt;          -- sonst bleibt das Bild des Ziels
  else
    update teilnehmer set name = v_neu, aktualisiert = now() where event = p_event and name = v_alt;
  end if;

  update anlaesse set ehrengast = v_neu where event = p_event and ehrengast = v_alt;

  delete from aliase where event = p_event and alt = v_neu;                 -- der neue Name ist jetzt echt
  update aliase set neu = v_neu where event = p_event and neu = v_alt;      -- Ketten umbiegen
  insert into aliase (event, alt, neu) values (p_event, v_alt, v_neu)
    on conflict (event, alt) do update set neu = excluded.neu;
  delete from aliase where event = p_event and alt = neu;

  return jsonb_build_object('ok', true, 'verschoben', n, 'zusammengelegt', vorhanden);
end $$;

create or replace function admin_bild_loeschen(p_code text, p_event text, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  update teilnehmer set bild = null, aktualisiert = now()
    where event = p_event and name = name_norm(p_name) and bild is not null;   -- Name bleibt angemeldet
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'geloescht', n);
end $$;

create or replace function admin_anlass_setzen(p_code text, p_event text, p_titel text, p_ehrengast text, p_rolle text, p_tagwechsel integer)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  insert into anlaesse (event, titel, ehrengast, rolle, tagwechsel)
  values (p_event, nullif(btrim(coalesce(p_titel, '')), ''), nullif(name_norm(p_ehrengast), ''), coalesce(p_rolle, 'braeutigam'), coalesce(p_tagwechsel, 6))
  on conflict (event) do update
    set titel = excluded.titel, ehrengast = excluded.ehrengast, rolle = excluded.rolle, tagwechsel = excluded.tagwechsel;
  return jsonb_build_object('ok', true);
end $$;

create or replace function admin_anlass_loeschen(p_code text, p_event text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  delete from eintraege where event = p_event;
  get diagnostics n = row_count;
  delete from teilnehmer where event = p_event;
  delete from anlaesse where event = p_event;
  delete from aliase where event = p_event;
  insert into loeschungen (event) values (p_event) on conflict (event) do update set zeit = now();
  return jsonb_build_object('ok', true, 'eintraege', n);
end $$;

-- Alle Anlässe für die Übersicht im Admin (auch solche mit Einträgen, aber ohne Einstellungen)
create or replace function admin_anlaesse(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  return jsonb_build_object('ok', true, 'liste', coalesce((
    select jsonb_agg(jsonb_build_object(
             'event', x.event, 'titel', a.titel, 'ehrengast', a.ehrengast, 'rolle', a.rolle, 'anzahl', coalesce(s.n, 0),
             'von', (extract(epoch from s.von) * 1000)::bigint, 'bis', (extract(epoch from s.bis) * 1000)::bigint)
           order by coalesce(s.bis, a.angelegt) desc nulls last)
    from (select event from anlaesse union select event from eintraege union select event from teilnehmer) x
    left join anlaesse a using (event)
    left join (select event, count(*) as n, min(erstellt) as von, max(erstellt) as bis from eintraege group by event) s using (event)
  ), '[]'::jsonb));
end $$;

-- Neuen Anlass anlegen; die Kennung (für den Link ?e=…) baut das Handy aus dem Titel
create or replace function admin_anlass_anlegen(p_code text, p_event text, p_titel text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not admin_ok(p_code) then return jsonb_build_object('ok', false, 'fehler', 'Falscher Admin-Code'); end if;
  if p_event !~ '^[a-z0-9][a-z0-9-]{0,39}$' then
    return jsonb_build_object('ok', false, 'fehler', 'Ungültige Kennung');
  end if;
  if exists (select 1 from anlaesse where event = p_event) or exists (select 1 from eintraege where event = p_event) then
    return jsonb_build_object('ok', false, 'fehler', 'Diesen Anlass gibt es schon');
  end if;
  insert into anlaesse (event, titel) values (p_event, nullif(btrim(coalesce(p_titel, '')), ''));
  return jsonb_build_object('ok', true, 'event', p_event);
end $$;

-- ===================== Rechte =====================

revoke all on function name_norm(text), name_aufloesen(text, text), admin_ok(text), veraltet(text, bigint)
  from public, anon, authenticated;

revoke all on function
  stand(text), bilder(text), sync(text, uuid, jsonb, bigint), bild_setzen(text, text, text, uuid, bigint), name_pruefen(text, text, uuid),
  admin_status(), admin_festlegen(text), admin_pruefen(text), admin_code_aendern(text, text),
  admin_eintrag_loeschen(text, text, bigint), admin_umbenennen(text, text, text, text),
  admin_bild_loeschen(text, text, text), admin_anlass_setzen(text, text, text, text, text, integer),
  admin_anlass_loeschen(text, text), admin_anlaesse(text), admin_anlass_anlegen(text, text, text)
  from public;

grant execute on function
  stand(text), bilder(text), sync(text, uuid, jsonb, bigint), bild_setzen(text, text, text, uuid, bigint), name_pruefen(text, text, uuid),
  admin_status(), admin_festlegen(text), admin_pruefen(text), admin_code_aendern(text, text),
  admin_eintrag_loeschen(text, text, bigint), admin_umbenennen(text, text, text, text),
  admin_bild_loeschen(text, text, text), admin_anlass_setzen(text, text, text, text, text, integer),
  admin_anlass_loeschen(text, text), admin_anlaesse(text), admin_anlass_anlegen(text, text, text)
  to anon, authenticated;

notify pgrst, 'reload schema';
