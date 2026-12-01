import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coincideEspecie,
  especiesDelDia,
  especiesParecidas,
  filtrarCatalogo,
  nombreEspecie,
  normalizarEspecie,
} from "./especies.ts";

// La lista de la migración 20261022120000_especies_otra.sql, con sus otros nombres.
const LISTA = [
  { id: 1, nombre: "Sierra", otros_nombres: [] },
  { id: 2, nombre: "Huachinango", otros_nombres: ["pargo rojo"] },
  { id: 3, nombre: "Cabrilla", otros_nombres: ["cabrilla arenera"] },
  { id: 4, nombre: "Pargo", otros_nombres: ["lunarejo", "coconaco", "pargo amarillo", "pargo colorado"] },
  { id: 5, nombre: "Corvina", otros_nombres: ["curvina"] },
  { id: 6, nombre: "Lenguado", otros_nombres: [] },
  { id: 7, nombre: "Mojarra", otros_nombres: [] },
  { id: 8, nombre: "Jurel", otros_nombres: ["jurel de castilla"] },
  { id: 9, nombre: "Baqueta", otros_nombres: ["baqueta roja"] },
  { id: 10, nombre: "Cochito", otros_nombres: ["cochi"] },
  { id: 11, nombre: "Extranjero", otros_nombres: ["cabrilla pinta"] },
  { id: 12, nombre: "Lisa", otros_nombres: [] },
  { id: 13, nombre: "Pierna", otros_nombres: ["blanco"] },
  { id: 14, nombre: "Otra especie", otros_nombres: [], es_otra: true },
];

const nombres = (texto: string) => especiesParecidas(texto, LISTA).map((s) => s.especie.nombre);

test("normalizarEspecie: minúsculas, sin acentos y con espacios simples", () => {
  assert.equal(normalizarEspecie("  PÁRGO   Rojo "), "pargo rojo");
  assert.equal(normalizarEspecie("Ñandú"), "nandu");
});

test("especiesParecidas: el principio de un otro nombre sugiere la especie de la lista", () => {
  const [primera] = especiesParecidas("curv", LISTA);
  assert.equal(primera.especie.nombre, "Corvina");
  assert.equal(primera.otroNombre, "curvina");
});

test("especiesParecidas: tolera errores de dedo", () => {
  assert.deepEqual(nombres("cierra"), ["Sierra"]);
  assert.deepEqual(nombres("guachinango"), ["Huachinango"]);
  assert.deepEqual(nombres("guachin"), ["Huachinango"]);
  assert.deepEqual(nombres("corbina"), ["Corvina"]);
});

test("especiesParecidas: el nombre local lleva a la especie y se dice cuál", () => {
  const [primera] = especiesParecidas("Blanco", LISTA);
  assert.equal(primera.especie.nombre, "Pierna");
  assert.equal(primera.otroNombre, "blanco");
});

test("especiesParecidas: la coincidencia exacta va primero y por nombre no repite el otro nombre", () => {
  const sugerencias = especiesParecidas("pargo", LISTA);
  assert.deepEqual(
    sugerencias.map((s) => [s.especie.nombre, s.otroNombre]),
    [
      ["Pargo", null],
      ["Huachinango", "pargo rojo"],
    ],
  );
});

test("especiesParecidas: con una letra no sugiere nada y nunca sugiere «Otra especie»", () => {
  assert.deepEqual(nombres("c"), []);
  assert.deepEqual(nombres("otra especie"), []);
  assert.deepEqual(nombres("Botete"), []);
});

test("especiesParecidas: compara el principio de cada palabra, no cualquier pedazo", () => {
  assert.deepEqual(nombres("ang"), []);
  assert.deepEqual(nombres("rojo"), ["Huachinango"]);
});

test("especiesParecidas: tres como máximo", () => {
  assert.equal(especiesParecidas("ca", LISTA).length, 3);
  assert.equal(especiesParecidas("ca", LISTA, 1).length, 1);
});

test("coincideEspecie: busca por nombre, otros nombres y errores de dedo", () => {
  assert.equal(coincideEspecie("curvina", "Corvina", ["curvina"]), true);
  assert.equal(coincideEspecie("cierra", "Sierra", []), true);
  assert.equal(coincideEspecie("pargo", "Huachinango", ["pargo rojo"]), true);
  assert.equal(coincideEspecie("bote", "Botete de piedra", []), true);
  assert.equal(coincideEspecie("piedra", "Botete de piedra", []), true);
  assert.equal(coincideEspecie("lenguado", "Sierra", []), false);
  assert.equal(coincideEspecie("S", "Sierra", []), true);
  assert.equal(coincideEspecie("  ", "Sierra", []), true);
});

// Filas de catalogo_del_dia ya filtradas por precio y horas. «Otra especie» (14) trae el nombre escrito.
const CATALOGO = [
  { id: "a", especie_id: 1, especie: "Sierra" },
  { id: "b", especie_id: 2, especie: "Huachinango" },
  { id: "c", especie_id: 14, especie: "Botete" },
  { id: "d", especie_id: 1, especie: "Sierra" },
  { id: "e", especie_id: 14, especie: "Cazón" },
];
const ids = (filas: { id: string }[]) => filas.map((f) => f.id);

test("especiesDelDia: solo las especies con capturas, con su número, en orden y «Otras» al final", () => {
  assert.deepEqual(especiesDelDia(CATALOGO, LISTA, null), [
    { id: 2, nombre: "Huachinango", capturas: 1 },
    { id: 1, nombre: "Sierra", capturas: 2 },
    { id: 14, nombre: "Otras", capturas: 2 },
  ]);
  assert.deepEqual(especiesDelDia([], LISTA, null), []);
});

test("especiesDelDia: la especie elegida siempre se ve, aunque no tenga capturas", () => {
  assert.deepEqual(
    especiesDelDia(CATALOGO, LISTA, 6).map((p) => [p.nombre, p.capturas]),
    [
      ["Huachinango", 1],
      ["Lenguado", 0],
      ["Sierra", 2],
      ["Otras", 2],
    ],
  );
  // Un id que no existe no inventa píldoras.
  assert.equal(especiesDelDia(CATALOGO, LISTA, 999).length, 3);
});

test("especiesDelDia: una especie que ya no está en la lista usa el nombre de la captura", () => {
  assert.deepEqual(especiesDelDia([{ especie_id: 99, especie: "Garropa" }], LISTA, null), [
    { id: 99, nombre: "Garropa", capturas: 1 },
  ]);
});

test("filtrarCatalogo: por especie o por lo escrito en la búsqueda", () => {
  assert.deepEqual(ids(filtrarCatalogo(CATALOGO, { especie: null, q: null }, LISTA)), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(ids(filtrarCatalogo(CATALOGO, { especie: 1, q: null }, LISTA)), ["a", "d"]);
  assert.deepEqual(ids(filtrarCatalogo(CATALOGO, { especie: 14, q: null }, LISTA)), ["c", "e"]);
  assert.deepEqual(ids(filtrarCatalogo(CATALOGO, { especie: null, q: "cierra" }, LISTA)), ["a", "d"]);
  assert.deepEqual(ids(filtrarCatalogo(CATALOGO, { especie: null, q: "pargo" }, LISTA)), ["b"]);
  assert.deepEqual(ids(filtrarCatalogo(CATALOGO, { especie: null, q: "bote" }, LISTA)), ["c"]);
  assert.deepEqual(ids(filtrarCatalogo(CATALOGO, { especie: null, q: "lenguado" }, LISTA)), []);
});

test("nombreEspecie: el nombre escrito gana; si no, el de la lista", () => {
  assert.equal(nombreEspecie({ especie_otra: "Botete", especies: { nombre: "Otra especie" } }), "Botete");
  assert.equal(nombreEspecie({ especie_otra: null, especies: { nombre: "Sierra" } }), "Sierra");
  assert.equal(nombreEspecie({ especie_otra: null, especies: null }), "Especie");
});
