import { Campo, atributosControl, claseControl } from "@/components/fd/campo";
import type { PildoraEspecie } from "@/lib/especies";
import { HORAS_MAX, MAX_BUSQUEDA, PRECIOS_MAX, type Filtros as ValoresFiltros } from "@/lib/filtros-catalogo";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

type Props = {
  /** Especies con capturas y su número (especiesDelDia de lib/especies.ts). */
  especies: PildoraEspecie[];
  /** Capturas con los filtros de precio y horas: el número de «Todas». */
  total: number;
  /** Los filtros que se ven (en el catálogo, los optimistas de la URL). */
  filtros: ValoresFiltros;
  /** El mecanismo actual decide qué hacer con el cambio (hoy: router.push a la URL). */
  alCambiar: (cambio: Partial<ValoresFiltros>) => void;
  /** Lo escrito en «Buscar especie»; puede ir adelante de la URL mientras se escribe. */
  texto: string;
  alCambiarTexto: (texto: string) => void;
  /** Enter en la búsqueda: aplicarla sin esperar. */
  alBuscar: () => void;
  /** Mientras navega a la nueva URL. */
  pendiente?: boolean;
};

const capturas = (n: number) => `${n} ${n === 1 ? "captura" : "capturas"}`;

// Etiquetas con plantillas fijas (sin Intl): el texto del servidor y el del cliente son idénticos.
const OPCIONES_PRECIO = PRECIOS_MAX.map((p) => ({ valor: String(p), etiqueta: `Hasta $${p}/kg` }));
const OPCIONES_HORAS = HORAS_MAX.map((h) => ({ valor: String(h), etiqueta: `Menos de ${h} h` }));

/**
 * Barra de filtros del catálogo: «Buscar especie», píldoras de las especies con capturas y,
 * debajo, precio y horas. Solo presenta; los valores válidos son los de lib/filtros-catalogo.ts.
 */
export function Filtros({ especies, total, filtros, alCambiar, texto, alCambiarTexto, alBuscar, pendiente }: Props) {
  return (
    <div
      role="group"
      aria-label="Filtros"
      aria-busy={pendiente || undefined}
      className="flex flex-col gap-3 bg-surface-sunken px-4 py-3"
    >
      <Campo id="filtro-buscar" etiqueta="Buscar especie">
        <input
          {...atributosControl("filtro-buscar")}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={MAX_BUSQUEDA}
          placeholder="Sierra, curvina, pargo…"
          value={texto}
          onChange={(e) => alCambiarTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            alBuscar();
            e.currentTarget.blur(); // en el teléfono baja el teclado para ver los resultados
          }}
          className={cn(claseControl, "[&::-webkit-search-cancel-button]:appearance-none")}
        />
        {texto && (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            onClick={() => {
              alCambiarTexto("");
              document.getElementById("filtro-buscar")?.focus(); // el botón desaparece: el foco vuelve al campo
            }}
            className="flex size-11 shrink-0 items-center justify-center rounded-md text-ink-muted hover:text-ink"
          >
            <X aria-hidden className="size-5" />
          </button>
        )}
      </Campo>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Pildora
          activa={filtros.especie == null && filtros.q == null}
          etiqueta={`Todas, ${capturas(total)}`}
          onClick={() => alCambiar({ especie: null, q: null })}
        >
          Todas <Conteo n={total} />
        </Pildora>
        {especies.map((e) => (
          <Pildora
            key={e.id}
            activa={filtros.especie === e.id}
            etiqueta={`${e.nombre}, ${capturas(e.capturas)}`}
            onClick={() => alCambiar({ especie: e.id, q: null })}
          >
            {e.nombre} <Conteo n={e.capturas} />
          </Pildora>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo id="filtro-precio" etiqueta="Precio máximo">
          <select
            {...atributosControl("filtro-precio")}
            value={filtros.precio == null ? "" : String(filtros.precio)}
            onChange={(e) =>
              alCambiar({ precio: PRECIOS_MAX.find((p) => String(p) === e.target.value) ?? null })
            }
            className={cn(claseControl, "w-full cursor-pointer")}
          >
            <option value="">Cualquier precio</option>
            {OPCIONES_PRECIO.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.etiqueta}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="filtro-horas" etiqueta="Capturado hace">
          <select
            {...atributosControl("filtro-horas")}
            value={filtros.horas == null ? "" : String(filtros.horas)}
            onChange={(e) => alCambiar({ horas: HORAS_MAX.find((h) => String(h) === e.target.value) ?? null })}
            className={cn(claseControl, "w-full cursor-pointer")}
          >
            <option value="">Cualquier hora</option>
            {OPCIONES_HORAS.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.etiqueta}
              </option>
            ))}
          </select>
        </Campo>
      </div>
    </div>
  );
}

// "· 3" junto al nombre; el lector de pantalla oye la etiqueta completa de la píldora.
function Conteo({ n }: { n: number }) {
  return <span className="font-normal tabular-nums">· {n}</span>;
}

// Píldora de 40 px dentro de un área táctil de 44 px.
function Pildora({
  activa,
  etiqueta,
  onClick,
  children,
}: {
  activa: boolean;
  /** Lo que oye el lector de pantalla: "Sierra, 2 capturas". */
  etiqueta: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      aria-label={etiqueta}
      onClick={onClick}
      className="group flex min-h-11 shrink-0 items-center rounded-full"
    >
      <span
        className={cn(
          "flex min-h-10 items-center whitespace-nowrap rounded-full border px-4 text-sm font-bold transition-colors duration-150",
          activa ? "border-ink bg-ink text-surface" : "border-line-strong bg-surface text-ink group-hover:bg-marea-soft",
        )}
      >
        {children}
      </span>
    </button>
  );
}
