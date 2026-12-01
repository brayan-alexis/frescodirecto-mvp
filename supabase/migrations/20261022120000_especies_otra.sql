-- =============================================================================
-- FrescoDirecto IA · Especies de Guaymas y San Carlos y «Otra especie» (ADR-010)
--
-- Qué hace:
--   1. Agrega a `especies` los otros nombres locales (para buscar) y la marca de
--      la fila «Otra especie»; a `capturas`, el nombre que escribe el pescador.
--   2. Amplía la lista a 13 especies comunes y agrega «Otra especie» al final.
--   3. `publicar_captura(..., p_especie_otra)`: limpia el nombre escrito, solo
--      acepta letras (contra la fuga), rechaza las especies protegidas o
--      reservadas a la pesca deportiva y, si el nombre ya está en la lista o es
--      uno de sus otros nombres, publica con esa especie.
--   4. Las funciones de lectura devuelven en `especie` el nombre escrito.
--
-- Requiere: 20261015120000_esquema_mvp.sql. Se puede correr una sola vez.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columnas nuevas
-- -----------------------------------------------------------------------------
alter table public.especies
  add column otros_nombres text[] not null default '{}',
  add column es_otra boolean not null default false;

-- Solo puede haber una fila «Otra especie».
create unique index especies_una_otra_idx on public.especies (es_otra) where es_otra;

-- El nombre escrito: de 2 a 40 letras, con espacios simples entre palabras.
-- Sin números ni símbolos, así no sirve para pasar un teléfono o un correo.
alter table public.capturas
  add column especie_otra text
    constraint especie_otra_solo_letras check (
      especie_otra is null
      or (char_length(especie_otra) between 2 and 40
          and especie_otra ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+( [A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)*$')
    );

-- -----------------------------------------------------------------------------
-- 2. Ayudas internas (sin permisos para la app)
-- -----------------------------------------------------------------------------
-- "  PÁRGO   Rojo " → "pargo rojo": minúsculas, sin acentos y con espacios simples.
-- La usa publicar_captura para comparar, y el equipo para pasar un nombre a la
-- lista (docs/modelo-datos.md).
create or replace function public._clave_especie(p_texto text)
returns text
language sql immutable set search_path = ''
as $$
  select nullif(trim(regexp_replace(
           translate(lower(p_texto), 'áéíóúüñàèìòù', 'aeiouunaeiou'),
           '\s+', ' ', 'g')), '');
$$;

-- Especies que no se pueden vender (recibe la clave ya normalizada):
--   reservadas a la pesca deportiva (LGPAS, art. 68): marlín, pez vela, pez espada,
--   sábalo o chiro, pez gallo y dorado;
--   en veda permanente: totoaba, tortuga o caguama, mantarraya.
-- Cuenta como protegida si el nombre contiene una de ellas como palabra completa
-- ("marlin azul" sí; "doradilla" no). Las vedas por temporada no se validan (ADR-010).
create or replace function public._especie_protegida(p_clave text)
returns boolean
language sql immutable set search_path = ''
as $$
  select exists (
    select 1
    from unnest(array[
      'marlin', 'pez vela', 'pez espada', 'sabalo', 'chiro', 'pez gallo', 'dorado',
      'totoaba', 'tortuga', 'caguama', 'mantarraya', 'manta raya'
    ]) as t(nombre)
    where ' ' || p_clave || ' ' like '% ' || t.nombre || ' %'
  );
$$;

revoke execute on function public._clave_especie(text) from public, anon, authenticated;
revoke execute on function public._especie_protegida(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Lista de especies: 13 comunes en Guaymas y San Carlos y «Otra especie»
--    Fuentes en ADR-010. Solo pescado: un marisco se publica como «Otra especie».
-- -----------------------------------------------------------------------------
insert into public.especies (nombre, otros_nombres) values
  ('Baqueta',     array['baqueta roja']),
  ('Cabrilla',    array['cabrilla arenera']),
  ('Cochito',     array['cochi']),
  ('Corvina',     array['curvina']),
  ('Extranjero',  array['cabrilla pinta']),
  ('Huachinango', array['pargo rojo']),
  ('Jurel',       array['jurel de castilla']),
  ('Lenguado',    array[]::text[]),
  ('Lisa',        array[]::text[]),
  ('Mojarra',     array[]::text[]),
  ('Pargo',       array['lunarejo', 'coconaco', 'pargo amarillo', 'pargo colorado']),
  ('Pierna',      array['blanco']),
  ('Sierra',      array[]::text[])
on conflict (nombre) do update set otros_nombres = excluded.otros_nombres;

insert into public.especies (nombre, es_otra) values ('Otra especie', true)
on conflict (nombre) do update set es_otra = true;

-- -----------------------------------------------------------------------------
-- 4. F1 · Publicar captura con «Otra especie»
--    Cambia la firma: se borra la anterior para que PostgREST no vea dos
--    funciones con el mismo nombre y no sepa cuál llamar.
-- -----------------------------------------------------------------------------
drop function public.publicar_captura(integer, numeric, numeric, text, timestamptz, text);

create function public.publicar_captura(
  p_especie_id   integer,
  p_kg           numeric,
  p_precio_kg    numeric,
  p_foto_path    text,
  p_capturada_en timestamptz default null,
  p_notas        text default null,
  p_especie_otra text default null
)
returns public.capturas
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid        uuid := auth.uid();
  v_capturada  timestamptz := coalesce(p_capturada_en, now());
  v_kg         numeric := round(p_kg, 2);
  v_precio     numeric := round(p_precio_kg, 2);
  v_notas      text := nullif(trim(p_notas), '');
  v_especie_id integer := p_especie_id;
  v_es_otra    boolean;
  v_nombre     text;
  v_clave      text;
  v_de_lista   integer;
  v_fila       public.capturas;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para publicar.' using detail = 'SIN_SESION';
  end if;
  if not public.es_pescador_aprobado() then
    raise exception 'Solo los pescadores con cuenta aprobada pueden publicar.'
      using detail = 'ROL_NO_PERMITIDO';
  end if;

  select e.es_otra into v_es_otra
  from public.especies e
  where e.id = p_especie_id and e.activa;
  if not found then
    raise exception 'Dato incompleto: selecciona la especie.'
      using detail = 'DATO_INCOMPLETO', hint = 'especie';
  end if;

  -- «Otra especie»: el nombre escrito. Con una especie de la lista se ignora.
  if v_es_otra then
    v_nombre := nullif(trim(regexp_replace(coalesce(p_especie_otra, ''), '\s+', ' ', 'g')), '');
    if v_nombre is null then
      raise exception 'Dato incompleto: escribe el nombre de la especie.'
        using detail = 'DATO_INCOMPLETO', hint = 'especie';
    end if;
    if char_length(v_nombre) not between 2 and 40
       or v_nombre !~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+( [A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)*$' then
      raise exception 'Escribe solo el nombre de la especie: de 2 a 40 letras, sin números ni símbolos.'
        using detail = 'DATO_INVALIDO', hint = 'especie';
    end if;

    v_clave := public._clave_especie(v_nombre);
    if public._especie_protegida(v_clave) then
      raise exception 'Esta especie no se puede vender: está protegida o reservada a la pesca deportiva.'
        using detail = 'DATO_INVALIDO', hint = 'especie';
    end if;

    -- Si ya está en la lista (por su nombre o por uno de sus otros nombres),
    -- se publica con esa especie. El nombre de la lista gana a un otro nombre.
    select e.id into v_de_lista
    from public.especies e
    where e.activa and not e.es_otra
      and (public._clave_especie(e.nombre) = v_clave
           or exists (select 1 from unnest(e.otros_nombres) o
                      where public._clave_especie(o) = v_clave))
    order by (public._clave_especie(e.nombre) = v_clave) desc, e.id
    limit 1;

    if v_de_lista is not null then
      v_especie_id := v_de_lista;
      v_nombre := null;
    else
      v_nombre := upper(left(v_nombre, 1)) || substr(v_nombre, 2);   -- "botete" → "Botete"
    end if;
  end if;

  if v_kg is null or v_kg <= 0 then
    raise exception 'Dato incompleto: los kilogramos deben ser mayores a 0.'
      using detail = 'DATO_INCOMPLETO', hint = 'kg';
  end if;
  if v_kg > 2000 then
    raise exception 'Revisa la cantidad: máximo 2,000 kg por publicación.'
      using detail = 'DATO_INVALIDO', hint = 'kg';
  end if;
  if v_precio is null or v_precio <= 0 or v_precio > 5000 then
    raise exception 'Dato incompleto: el precio por kg debe ser mayor a 0 (máximo $5,000).'
      using detail = 'DATO_INCOMPLETO', hint = 'precio';
  end if;
  if p_foto_path is null or length(trim(p_foto_path)) = 0 then
    raise exception 'Dato incompleto: agrega la foto de la captura.'
      using detail = 'DATO_INCOMPLETO', hint = 'foto';
  end if;
  if split_part(trim(p_foto_path), '/', 1) <> v_uid::text then
    raise exception 'La foto no pertenece a tu cuenta.'
      using detail = 'DATO_INVALIDO', hint = 'foto';
  end if;
  if v_capturada > now() + interval '5 minutes' then
    raise exception 'La hora de captura no puede estar en el futuro.'
      using detail = 'DATO_INVALIDO', hint = 'capturada_en';
  end if;
  if v_capturada < now() - interval '24 hours' then
    raise exception 'La captura tiene más de 24 horas; ya no puede publicarse.'
      using detail = 'DATO_INVALIDO', hint = 'capturada_en';
  end if;
  if length(coalesce(v_notas, '')) > 280 then
    raise exception 'Las notas admiten 280 caracteres como máximo.'
      using detail = 'DATO_INVALIDO', hint = 'notas';
  end if;
  -- Contra la fuga: el contacto se comparte solo dentro de un pedido pagado.
  if v_notas ~ '(\d[\s().-]*){10,}'
     or v_notas ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}' then
    raise exception 'Las notas no pueden incluir teléfonos ni correos: el contacto se comparte al aceptar un pedido pagado.'
      using detail = 'DATO_INVALIDO', hint = 'notas';
  end if;

  insert into public.capturas (
    pescador_id, especie_id, especie_otra, kg_publicados, kg_disponibles, precio_kg,
    capturada_en, foto_path, notas
  )
  values (
    v_uid, v_especie_id, v_nombre, v_kg, v_kg, v_precio,
    least(v_capturada, now()), trim(p_foto_path), v_notas
  )
  returning * into v_fila;

  return v_fila;
end;
$$;

revoke execute on function
  public.publicar_captura(integer, numeric, numeric, text, timestamptz, text, text)
  from public, anon;
grant execute on function
  public.publicar_captura(integer, numeric, numeric, text, timestamptz, text, text)
  to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Lecturas: `especie` lleva el nombre escrito cuando es «Otra especie»
--    Mismas columnas que antes; solo cambia de dónde sale el nombre.
--    `especie_id` sigue siendo el de «Otra especie», para filtrar y agrupar.
-- -----------------------------------------------------------------------------
create or replace function public.catalogo_del_dia(
  p_especie_id integer default null,
  p_precio_max numeric default null,
  p_horas_max  numeric default null
)
returns table (
  id uuid, especie_id integer, especie text, pescador text, cooperativa text,
  kg_disponibles numeric, kg_publicados numeric, precio_kg numeric,
  capturada_en timestamptz, publicada_en timestamptz, horas_desde_captura numeric,
  foto_path text, notas text, calificacion numeric, num_calificaciones integer
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.especie_id, coalesce(c.especie_otra, e.nombre), p.nombre, p.negocio,
         c.kg_disponibles, c.kg_publicados, c.precio_kg,
         c.capturada_en, c.publicada_en,
         round((extract(epoch from (now() - c.capturada_en)) / 3600.0)::numeric, 1),
         c.foto_path, c.notas, r.calificacion, r.num_calificaciones
  from public.capturas c
  join public.especies e on e.id = c.especie_id
  join public.perfiles p on p.id = c.pescador_id
  cross join lateral public.reputacion_pescador(c.pescador_id) r
  where c.estado = 'activa'
    and c.kg_disponibles > 0
    and c.capturada_en > now() - interval '24 hours'   -- regla de 24 h
    and p.estado = 'aprobado'
    and (p_especie_id is null or c.especie_id = p_especie_id)
    and (p_precio_max is null or c.precio_kg <= p_precio_max)
    and (p_horas_max  is null or c.capturada_en > now() - make_interval(secs => p_horas_max * 3600))
  order by c.capturada_en desc;
$$;

create or replace function public.detalle_captura(p_id uuid)
returns table (
  id uuid, especie_id integer, especie text, pescador text, cooperativa text,
  kg_disponibles numeric, kg_publicados numeric, precio_kg numeric,
  capturada_en timestamptz, publicada_en timestamptz, horas_desde_captura numeric,
  foto_path text, notas text, disponible boolean,
  calificacion numeric, num_calificaciones integer
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.especie_id, coalesce(c.especie_otra, e.nombre), p.nombre, p.negocio,
         c.kg_disponibles, c.kg_publicados, c.precio_kg,
         c.capturada_en, c.publicada_en,
         round((extract(epoch from (now() - c.capturada_en)) / 3600.0)::numeric, 1),
         c.foto_path, c.notas,
         (c.estado = 'activa' and c.kg_disponibles > 0
           and c.capturada_en > now() - interval '24 hours' and p.estado = 'aprobado'),
         r.calificacion, r.num_calificaciones
  from public.capturas c
  join public.especies e on e.id = c.especie_id
  join public.perfiles p on p.id = c.pescador_id
  cross join lateral public.reputacion_pescador(c.pescador_id) r
  where c.id = p_id;
$$;

create or replace function public.mis_pedidos()
returns table (
  id uuid, folio text, mi_papel text, estado public.estado_pedido,
  especie text, foto_path text, kg numeric, precio_kg numeric, total numeric,
  modalidad public.modalidad_entrega, contraparte text, contraparte_negocio text,
  contraparte_telefono text, motivo_rechazo text, nota_incidencia text,
  creado_en timestamptz, actualizado_en timestamptz,
  pago_estado public.estado_pago, recibo text, comision numeric, total_pagado numeric,
  monto_pescador numeric, monto_reembolsado numeric,
  calificacion smallint, puede_calificar boolean
)
language sql stable security definer set search_path = ''
as $$
  select pe.id, pe.folio,
         case when pe.restaurante_id = auth.uid() then 'restaurante' else 'pescador' end,
         pe.estado, coalesce(c.especie_otra, e.nombre), c.foto_path, pe.kg, pe.precio_kg, pe.total, pe.modalidad,
         o.nombre, o.negocio,
         case when pe.estado in ('aceptado', 'entregado') then o.telefono end,
         pe.motivo_rechazo, pe.nota_incidencia, pe.creado_en, pe.actualizado_en,
         pa.estado, pa.recibo, pa.comision, pa.total, pa.monto_pescador, pa.monto_reembolsado,
         ca.estrellas,
         (pe.restaurante_id = auth.uid()
          and pe.estado in ('recibido_conforme', 'con_incidencia')
          and ca.id is null)
  from public.pedidos pe
  join public.capturas c on c.id = pe.captura_id
  join public.especies e on e.id = c.especie_id
  join public.perfiles o on o.id = case when pe.restaurante_id = auth.uid()
                                        then pe.pescador_id else pe.restaurante_id end
  left join public.pagos pa on pa.pedido_id = pe.id
  left join public.calificaciones ca on ca.pedido_id = pe.id
  where pe.restaurante_id = auth.uid() or pe.pescador_id = auth.uid()
  order by pe.creado_en desc;
$$;

create or replace function public.mis_calificaciones()
returns table (folio text, especie text, estrellas smallint, comentario text,
               restaurante text, creado_en timestamptz)
language sql stable security definer set search_path = ''
as $$
  select pe.folio, coalesce(c.especie_otra, e.nombre), ca.estrellas, ca.comentario,
         coalesce(r.negocio, r.nombre), ca.creado_en
  from public.calificaciones ca
  join public.pedidos pe on pe.id = ca.pedido_id
  join public.capturas c on c.id = pe.captura_id
  join public.especies e on e.id = c.especie_id
  join public.perfiles r on r.id = ca.restaurante_id
  where ca.pescador_id = auth.uid()
  order by ca.creado_en desc;
$$;

create or replace function public.disputas_abiertas()
returns table (pedido_id uuid, folio text, recibo text, especie text, kg numeric,
               subtotal numeric, comision numeric, restaurante text, pescador text,
               nota_incidencia text, reportado_en timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.es_admin() then
    raise exception 'Acceso denegado: solo administradores.' using detail = 'ROL_NO_PERMITIDO';
  end if;
  return query
  select pe.id, pe.folio, pa.recibo, coalesce(c.especie_otra, e.nombre), pe.kg, pa.subtotal, pa.comision,
         coalesce(r.negocio, r.nombre), p.nombre, pe.nota_incidencia, pe.actualizado_en
  from public.pagos pa
  join public.pedidos pe on pe.id = pa.pedido_id
  join public.capturas c on c.id = pe.captura_id
  join public.especies e on e.id = c.especie_id
  join public.perfiles r on r.id = pe.restaurante_id
  join public.perfiles p on p.id = pe.pescador_id
  where pa.estado = 'en_disputa'
  order by pe.actualizado_en;
end;
$$;
