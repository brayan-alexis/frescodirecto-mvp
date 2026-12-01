"use client";

import { Filtros as BarraFiltros } from "@/components/fd/filtros";
import type { PildoraEspecie } from "@/lib/especies";
import { reemplazaHistorial, urlCatalogo, type Filtros } from "@/lib/filtros-catalogo";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";

type Props = {
  /** Píldoras: especies con capturas y su número. */
  especies: PildoraEspecie[];
  /** Capturas con los filtros de precio y horas. */
  total: number;
  filtros: Filtros;
  children: React.ReactNode;
};

// Pausa al escribir antes de buscar: no se pide la página por cada letra.
const PAUSA_BUSQUEDA_MS = 400;

/** Barra de filtros que guarda la elección en la URL, más la lista que filtran. */
export function FiltrosCatalogo({ especies, total, filtros, children }: Props) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [vista, setVista] = useOptimistic(filtros);
  // «Buscar especie» se ve al instante; la URL cambia tras la pausa o con Enter.
  const [texto, setTexto] = useState(filtros.q ?? "");
  const pausa = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Si la URL cambia por fuera (Quitar filtros, botón Atrás), el campo la sigue. Mientras se
  // escribe en él, no: la respuesta de una búsqueda anterior no debe borrar letras nuevas.
  useEffect(() => {
    if (document.activeElement?.id !== "filtro-buscar") setTexto(filtros.q ?? "");
  }, [filtros.q]);

  useEffect(() => () => clearTimeout(pausa.current), []);

  function cambiar(cambio: Partial<Filtros>) {
    clearTimeout(pausa.current);
    if (cambio.q === null) setTexto(""); // una píldora o «Todas» quitan la búsqueda
    const nuevos = { ...vista, ...cambio };
    const reemplazar = reemplazaHistorial(vista, nuevos);
    startTransition(() => {
      setVista(nuevos);
      if (reemplazar) router.replace(urlCatalogo(nuevos), { scroll: false });
      else router.push(urlCatalogo(nuevos), { scroll: false });
    });
  }

  // Buscar quita la especie elegida: se busca entre todas las capturas.
  function buscar(valor: string) {
    const q = valor.replace(/\s+/g, " ").trim() || null;
    if (q === vista.q && vista.especie == null) return;
    cambiar({ q, especie: null });
  }

  function escribir(valor: string) {
    setTexto(valor);
    clearTimeout(pausa.current);
    pausa.current = setTimeout(() => buscar(valor), valor.trim() ? PAUSA_BUSQUEDA_MS : 0);
  }

  return (
    <div className="flex flex-col">
      {/* De orilla a orilla: compensa el px-4 de <main>. */}
      <div className="-mx-4">
        <BarraFiltros
          especies={especies}
          total={total}
          filtros={vista}
          alCambiar={cambiar}
          texto={texto}
          alCambiarTexto={escribir}
          alBuscar={() => {
            clearTimeout(pausa.current);
            buscar(texto);
          }}
          pendiente={pendiente}
        />
      </div>
      <div aria-busy={pendiente} className={cn("pt-4 transition-opacity duration-150", pendiente && "opacity-60")}>
        {children}
      </div>
    </div>
  );
}
