// Flags para os sistemas novos (aditivos) do jogo. Cada flag pode ser
// desligada individualmente durante testes sem remover nenhum código —
// com a flag desligada, o sistema correspondente se comporta exatamente
// como antes de existir (fallback para o comportamento original).
export const FLAGS = {
  elementos: true, // matriz de força/fraqueza elemental no dano de combate
  iaInimigos: true, // arquétipos de comportamento + intenção antes do ataque
  ameacaPreCombate: true, // classificação de ameaça (Trivial..Mortal) antes da batalha
};
