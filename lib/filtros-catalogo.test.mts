import { test } from "node:test";
import assert from "node:assert/strict";
import { leerFiltros, urlCatalogo, hayFiltros, reemplazaHistorial } from "./filtros-catalogo.ts";

const vacio = { especie: null, q: null, precio: null, horas: null };

test("leerFiltros: los tres filtros de P03", () => {
  assert.deepEqual(leerFiltros({ especie: "1", precio: "100", horas: "12" }), {
    especie: 1,
    q: null,
    precio: 100,
    horas: 12,
  });
});

test("leerFiltros: ignora valores inválidos sin romper", () => {
  assert.deepEqual(leerFiltros({}), vacio);
  assert.deepEqual(leerFiltros({ especie: "abc", precio: "-5", horas: "7" }), vacio);
  assert.deepEqual(leerFiltros({ especie: "99999999999", precio: "120", horas: "" }), vacio);
  assert.deepEqual(leerFiltros({ especie: "0" }), vacio);
  assert.deepEqual(leerFiltros({ especie: ["2", "3"] }), { ...vacio, especie: 2 });
});

test("urlCatalogo y hayFiltros", () => {
  assert.equal(urlCatalogo({ ...vacio, especie: 1, precio: 100, horas: 12 }), "/?especie=1&precio=100&horas=12");
  assert.equal(urlCatalogo({ ...vacio, horas: 6 }), "/?horas=6");
  assert.equal(urlCatalogo(vacio), "/");
  assert.equal(hayFiltros(vacio), false);
  assert.equal(hayFiltros({ ...vacio, precio: 150 }), true);
});

test("leerFiltros: la búsqueda se limpia y se corta a 40 caracteres", () => {
  assert.equal(leerFiltros({ q: "  pargo   rojo " }).q, "pargo rojo");
  assert.equal(leerFiltros({ q: "   " }).q, null);
  assert.equal(leerFiltros({ q: ["sierra", "jurel"] }).q, "sierra");
  assert.equal(leerFiltros({ q: "a".repeat(50) }).q, "a".repeat(40));
});

test("urlCatalogo y hayFiltros con búsqueda", () => {
  assert.equal(urlCatalogo({ ...vacio, q: "lenguado" }), "/?q=lenguado");
  assert.equal(urlCatalogo({ ...vacio, q: "pargo rojo", horas: 6 }), "/?q=pargo+rojo&horas=6");
  assert.equal(hayFiltros({ ...vacio, q: "sierra" }), true);
});

test("reemplazaHistorial: afinar una búsqueda no deja una entrada por cada pausa al escribir", () => {
  assert.equal(reemplazaHistorial({ ...vacio, q: "s" }, { ...vacio, q: "sie" }), true);
  assert.equal(reemplazaHistorial(vacio, { ...vacio, q: "s" }), false);
  assert.equal(reemplazaHistorial({ ...vacio, q: "sie" }, vacio), false);
  assert.equal(reemplazaHistorial({ ...vacio, q: "sie" }, { ...vacio, especie: 5 }), false);
  assert.equal(reemplazaHistorial(vacio, { ...vacio, precio: 100 }), false);
});
