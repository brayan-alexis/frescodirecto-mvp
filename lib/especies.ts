// Nombres de especies: sugerencias al escribir «Otra especie» y búsqueda del catálogo.
// Solo para mostrar: al publicar, la base vuelve a comparar y decide la especie.

/** Lo que hace falta de una especie para sugerirla o buscarla. */
export type EspecieConNombres = {
  id: number;
  nombre: string;
  otros_nombres: string[];
  es_otra?: boolean;
};

export type Sugerencia<T extends EspecieConNombres> = {
  especie: T;
  /** El otro nombre que coincidió ("curvina"), o null si fue el nombre de la lista. */
  otroNombre: string | null;
};

/** "  PÁRGO   Rojo " → "pargo rojo": minúsculas, sin acentos y con espacios simples. */
export function normalizarEspecie(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Distancia de edición (Levenshtein): cuántas letras hay que cambiar, quitar o poner. */
function distancia(a: string, b: string): number {
  const fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const arriba = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = arriba;
    }
  }
  return fila[b.length];
}

/**
 * Qué tanto se parece lo escrito (ya normalizado) a un nombre: 4 igual, 3 empieza igual,
 * 2 alguna palabra empieza igual, 1 error de dedo (1 letra desde 4, 2 letras desde 7), 0 nada.
 */
function puntaje(q: string, nombre: string): number {
  const c = normalizarEspecie(nombre);
  if (c === q) return 4;
  if (c.startsWith(q)) return 3;
  if (c.split(/[ -]/).some((palabra) => palabra.startsWith(q))) return 2;
  const tolerancia = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0;
  if (tolerancia > 0 && Math.min(distancia(q, c), distancia(q, c.slice(0, q.length))) <= tolerancia) return 1;
  return 0;
}

/** El mejor puntaje entre el nombre y los otros nombres; el nombre gana los empates. */
function mejor(q: string, nombre: string, otrosNombres: string[]): { puntos: number; otroNombre: string | null } {
  let resultado = { puntos: puntaje(q, nombre), otroNombre: null as string | null };
  for (const otro of otrosNombres) {
    const puntos = puntaje(q, otro);
    if (puntos > resultado.puntos) resultado = { puntos, otroNombre: otro };
  }
  return resultado;
}

/**
 * Especies de la lista que se parecen a lo que escribe el pescador en «Otra especie»,
 * de la más parecida a la menos. Desde 2 letras; nunca sugiere «Otra especie».
 */
export function especiesParecidas<T extends EspecieConNombres>(texto: string, especies: T[], max = 3): Sugerencia<T>[] {
  const q = normalizarEspecie(texto);
  if (q.length < 2) return [];
  return especies
    .filter((e) => !e.es_otra)
    .map((e) => ({ especie: e, ...mejor(q, e.nombre, e.otros_nombres) }))
    .filter((s) => s.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos || a.especie.nombre.localeCompare(b.especie.nombre, "es"))
    .slice(0, max)
    .map(({ especie, otroNombre }) => ({ especie, otroNombre }));
}

/** Búsqueda del catálogo: ¿lo escrito encuentra esta especie? Vacío encuentra todas. */
export function coincideEspecie(texto: string, nombre: string, otrosNombres: string[]): boolean {
  const q = normalizarEspecie(texto);
  return q.length === 0 || mejor(q, nombre, otrosNombres).puntos > 0;
}

/** Una píldora del catálogo: la especie y cuántas capturas tiene con los demás filtros. */
export type PildoraEspecie = { id: number; nombre: string; capturas: number };

/** La píldora de «Otra especie»: agrupa lo que escribieron los pescadores. */
export const PILDORA_OTRAS = "Otras";

/**
 * Píldoras del catálogo: las especies con capturas (la base ya aplicó precio y horas), con su
 * número, en orden alfabético y «Otras» al final. La elegida siempre aparece, aunque quede en 0.
 */
export function especiesDelDia(
  capturas: { especie_id: number; especie: string }[],
  especies: Pick<EspecieConNombres, "id" | "nombre" | "es_otra">[],
  elegida: number | null,
): PildoraEspecie[] {
  const porId = new Map(especies.map((e) => [e.id, e]));
  const pildoras = new Map<number, PildoraEspecie & { esOtra: boolean }>();
  const agregar = (id: number, nombreCaptura: string | null, capturasHoy: number) => {
    const especie = porId.get(id);
    const nombre = especie?.es_otra ? PILDORA_OTRAS : (especie?.nombre ?? nombreCaptura);
    if (nombre != null) pildoras.set(id, { id, nombre, capturas: capturasHoy, esOtra: !!especie?.es_otra });
  };

  for (const c of capturas) {
    const pildora = pildoras.get(c.especie_id);
    if (pildora) pildora.capturas++;
    else agregar(c.especie_id, c.especie, 1);
  }
  if (elegida != null && !pildoras.has(elegida)) agregar(elegida, null, 0);

  return [...pildoras.values()]
    .sort((a, b) => Number(a.esOtra) - Number(b.esOtra) || a.nombre.localeCompare(b.nombre, "es"))
    .map(({ id, nombre, capturas }) => ({ id, nombre, capturas }));
}

/** La lista del catálogo con la especie elegida o la búsqueda (precio y horas ya los aplicó la base). */
export function filtrarCatalogo<T extends { especie_id: number; especie: string }>(
  capturas: T[],
  filtros: { especie: number | null; q: string | null },
  especies: Pick<EspecieConNombres, "id" | "otros_nombres">[],
): T[] {
  const otrosNombres = new Map(especies.map((e) => [e.id, e.otros_nombres]));
  return capturas.filter(
    (c) =>
      (filtros.especie == null || c.especie_id === filtros.especie) &&
      (!filtros.q || coincideEspecie(filtros.q, c.especie, otrosNombres.get(c.especie_id) ?? [])),
  );
}

/** Nombre que se muestra de una captura propia: el escrito en «Otra especie» o el de la lista. */
export function nombreEspecie(captura: {
  especie_otra: string | null;
  especies: { nombre: string } | null;
}): string {
  return captura.especie_otra ?? captura.especies?.nombre ?? "Especie";
}
