// Matriz de força/fraqueza elemental, lida inteiramente dos dados
// (src/data/elements.json) — nenhum multiplicador fica espalhado no código.
// Elemento "fisico" (ou ausente) nunca tem vantagem/resistência: dano
// continua neutro, igual ao comportamento de antes deste sistema existir.

export function relacaoElemental(elementoAtacante, elementoDefensor, dadosElementos) {
  if (!dadosElementos || !elementoAtacante || !elementoDefensor) return "neutro";
  if (elementoAtacante === "fisico" || elementoDefensor === "fisico") return "neutro";
  const entrada = dadosElementos.matriz[elementoAtacante];
  if (!entrada) return "neutro";
  if (entrada.forte && entrada.forte.includes(elementoDefensor)) return "vantagem";
  if (entrada.fraco && entrada.fraco.includes(elementoDefensor)) return "resistencia";
  return "neutro";
}

export function multiplicadorElemental(elementoAtacante, elementoDefensor, dadosElementos) {
  const relacao = relacaoElemental(elementoAtacante, elementoDefensor, dadosElementos);
  if (!dadosElementos) return 1;
  return dadosElementos.multiplicadores[relacao] ?? 1;
}

export function infoElemento(elementoId, dadosElementos) {
  if (!dadosElementos) return null;
  return dadosElementos.elementos.find((e) => e.id === elementoId) || null;
}
