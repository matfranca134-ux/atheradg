// Sistema de batalha ATB (Active Time Battle) com regras inspiradas em d20.
import { atributosEfetivos, defesaTotal, velocidadeTotal, ataqueBase, critBonusTotal } from "./CharacterFactory.js";
import { relacaoElemental, multiplicadorElemental } from "./ElementSystem.js";
import { escolherAlvoPorArquetipo, deveHesitar } from "./EnemyAI.js";
import { FLAGS } from "../data/featureFlags.js";

export function d20() {
  return Math.floor(Math.random() * 20) + 1;
}

export function criarCombatenteJogador(personagem, dados) {
  return {
    id: "player",
    nome: personagem.nome,
    isPlayer: true,
    hp: personagem.hp,
    hpMax: personagem.hpMax,
    mp: personagem.mp,
    mpMax: personagem.mpMax,
    atributos: atributosEfetivos(personagem, dados),
    defesa: defesaTotal(personagem, dados),
    velocidade: velocidadeTotal(personagem, dados),
    ataque: ataqueBase(personagem, dados),
    critBonus: critBonusTotal(personagem, dados),
    elemento: (personagem.equipamento.arma && personagem.equipamento.arma.elemento) || "fisico",
    habilidades: personagem.habilidades.map((h) => ({ ...h, cooldownAtual: 0 })),
    tracoId: personagem.tracoId,
    racaId: personagem.racaId,
    sorteUsada: false,
    primeiroTurno: true,
    atb: 0,
    atbMax: 100,
    statusEffects: [],
    spriteKey: personagem.spriteKey,
    sopro_usado: false,
    vivo: true,
  };
}

export function criarCombatenteInimigo(monstroDef, idx) {
  return {
    id: `${monstroDef.id}_${idx}`,
    monstroId: monstroDef.id,
    nome: monstroDef.nome,
    isPlayer: false,
    hp: monstroDef.hp,
    hpMax: monstroDef.hp,
    mp: 0,
    mpMax: 0,
    atributos: { FOR: monstroDef.atk, DES: monstroDef.vel, CON: monstroDef.defesa * 2, INT: monstroDef.atk },
    defesa: monstroDef.defesa,
    velocidade: monstroDef.vel,
    ataque: { dano: monstroDef.atk, atributo: "FOR", bonusCritico: 0 },
    elemento: monstroDef.elemento || "fisico",
    habilidades: [],
    sorteUsada: false,
    primeiroTurno: true,
    atb: Math.random() * 40,
    atbMax: 100,
    statusEffects: [],
    spriteKey: monstroDef.sprite,
    chefe: !!monstroDef.chefe,
    arquetipo: monstroDef.arquetipo || "aleatorio",
    vivo: true,
    xp: monstroDef.xp,
    ouroMin: monstroDef.ouroMin,
    ouroMax: monstroDef.ouroMax,
  };
}

export class Batalha {
  // `time` é um array de 1 a 3 combatentes do jogador (criados via
  // criarCombatenteJogador), sempre com o personagem principal em time[0].
  // `dadosElementos` é o conteúdo de src/data/elements.json (opcional — sem
  // ele, ou com FLAGS.elementos desligada, o dano continua neutro, igual a
  // antes deste sistema existir).
  constructor(time, inimigos, dadosElementos = null) {
    this.time = time;
    this.inimigos = inimigos;
    this.dadosElementos = dadosElementos;
    this.log = [];
    this.terminada = false;
    this.resultado = null; // 'vitoria' | 'derrota' | 'fuga'
  }

  todos() {
    return [...this.time, ...this.inimigos];
  }

  timeVivo() {
    return this.time.filter((c) => c.vivo);
  }

  inimigosVivos() {
    return this.inimigos.filter((i) => i.vivo);
  }

  registrar(msg) {
    this.log.push(msg);
    if (this.log.length > 60) this.log.shift();
  }

  aplicarStatusTick(c) {
    c.statusEffects = c.statusEffects.filter((s) => {
      s.duracao -= 1;
      return s.duracao > 0;
    });
  }

  modificadorVelocidade(c) {
    let vel = c.velocidade;
    if (c.isPlayer && c.tracoId === "corajoso" && c.hp / c.hpMax <= 0.3) vel += 3;
    const debuff = c.statusEffects.find((s) => s.tipo === "debuff_velocidade");
    if (debuff) vel *= 1 - debuff.valor;
    return Math.max(1, vel);
  }

  avancarATB(incremento) {
    const prontos = [];
    for (const c of this.todos()) {
      if (!c.vivo) continue;
      c.atb += this.modificadorVelocidade(c) * incremento;
      if (c.atb >= c.atbMax) prontos.push(c);
    }
    prontos.sort((a, b) => b.atb - a.atb);
    return prontos;
  }

  defesaEfetiva(c) {
    let def = c.defesa;
    if (c.primeiroTurno && c.isPlayer && c.tracoId === "cauteloso") def = Math.round(def * 1.2);
    const buff = c.statusEffects.find((s) => s.tipo === "buff_defesa");
    if (buff) def = Math.round(def * (1 + buff.valor));
    const furiaDebuff = c.statusEffects.find((s) => s.tipo === "furia_debuff");
    if (furiaDebuff) def = Math.round(def * (1 - furiaDebuff.valor));
    return def;
  }

  registrarReacaoElemental(relacao) {
    if (relacao === "vantagem") this.registrar("🔥 Vantagem elemental! Dano ampliado.");
    else if (relacao === "resistencia") this.registrar("🛡️ Resistência elemental. Dano reduzido.");
  }

  rolarAtaque(atacante, alvo, { multiplicador = 1, atributoForcado = null, ignoraDefesa = 0, elementoAtacante = null } = {}) {
    let d = d20();
    if (d === 1 && atacante.isPlayer && atacante.tracoId === "sortudo" && !atacante.sorteUsada) {
      atacante.sorteUsada = true;
      d = d20();
      this.registrar(`${atacante.nome} usa a sorte de Halfling e re-rola o dado!`);
    }
    const atributo = atributoForcado || atacante.ataque.atributo;
    const modAtaque = Math.floor((atacante.atributos[atributo] || 0) / 2);
    const totalAtaque = d + modAtaque;
    const alvoDef = this.defesaEfetiva(alvo);
    const dc = 10 + alvoDef;
    let critico = d === 20;
    const erroTotal = d === 1;
    // Bônus de crítico da árvore de habilidades: chance extra de crítico
    // (não se aplica a um erro total natural).
    if (!critico && !erroTotal && atacante.critBonus && Math.random() < atacante.critBonus) critico = true;

    if (erroTotal) {
      this.registrar(`${atacante.nome} erra completamente o ataque!`);
      return { acertou: false, critico: false, dano: 0, relacaoElemental: "neutro" };
    }
    if (!critico && totalAtaque < dc) {
      this.registrar(`${atacante.nome} ataca ${alvo.nome} mas erra (rolagem ${totalAtaque} vs ${dc}).`);
      return { acertou: false, critico: false, dano: 0, relacaoElemental: "neutro" };
    }

    const baseAtributo = atacante.atributos[atributo] || 0;
    let base = (atacante.ataque.dano || 0) + Math.floor(baseAtributo * 0.3);
    base *= multiplicador;
    const furiaBuff = atacante.statusEffects.find((s) => s.tipo === "buff_ataque_proximo");
    if (furiaBuff) {
      base *= 1 + furiaBuff.valor;
      atacante.statusEffects = atacante.statusEffects.filter((s) => s !== furiaBuff);
      this.registrar(`${atacante.nome} canaliza a fúria em seu ataque!`);
    }
    const variancia = 0.85 + Math.random() * 0.3;
    let dano = base * variancia;
    if (critico) dano *= 2;
    if (atacante.racaId === "orc" && atacante.hp / atacante.hpMax <= 0.3) dano *= 1.3;
    let relacao = "neutro";
    if (FLAGS.elementos && this.dadosElementos) {
      const elemAtq = elementoAtacante || atacante.elemento || "fisico";
      const elemDef = alvo.elemento || "fisico";
      relacao = relacaoElemental(elemAtq, elemDef, this.dadosElementos);
      dano *= multiplicadorElemental(elemAtq, elemDef, this.dadosElementos);
    }
    const defReduzida = Math.max(0, alvoDef - ignoraDefesa);
    dano = Math.max(1, Math.round(dano - defReduzida * 0.5));

    return { acertou: true, critico, dano, relacaoElemental: relacao };
  }

  aplicarDano(alvo, dano) {
    alvo.hp = Math.max(0, alvo.hp - dano);
    if (alvo.hp <= 0) {
      alvo.vivo = false;
      this.registrar(`${alvo.nome} foi derrotado!`);
    }
  }

  ataqueBasico(atacante, alvo) {
    const r = this.rolarAtaque(atacante, alvo);
    if (r.acertou) {
      this.aplicarDano(alvo, r.dano);
      this.registrar(`${atacante.nome} ataca ${alvo.nome} e causa ${r.dano} de dano${r.critico ? " (CRÍTICO!)" : ""}.`);
      this.registrarReacaoElemental(r.relacaoElemental);
    }
    atacante.primeiroTurno = false;
    atacante.atb = 0;
    return r;
  }

  usarHabilidade(atacante, habilidade, alvoOuAlvos) {
    if (atacante.mp < habilidade.custoMP) {
      this.registrar(`${atacante.nome} não tem mana suficiente para ${habilidade.nome}.`);
      return { ok: false };
    }
    if (habilidade.cooldownAtual > 0) {
      this.registrar(`${habilidade.nome} ainda está recarregando.`);
      return { ok: false };
    }
    atacante.mp -= habilidade.custoMP;
    habilidade.cooldownAtual = habilidade.cooldown + 1;

    const eventos = [];
    switch (habilidade.tipo) {
      case "dano_fisico":
      case "dano_fisico_des": {
        const attr = habilidade.tipo === "dano_fisico_des" ? "DES" : null;
        const r = this.rolarAtaque(atacante, alvoOuAlvos, { multiplicador: habilidade.multiplicador, atributoForcado: attr, elementoAtacante: habilidade.elemento });
        if (r.acertou) { this.aplicarDano(alvoOuAlvos, r.dano); this.registrarReacaoElemental(r.relacaoElemental); }
        this.registrar(`${atacante.nome} usa ${habilidade.nome}${r.acertou ? ` e causa ${r.dano} de dano` : " mas erra"}!`);
        eventos.push({ tipo: "dano", alvo: alvoOuAlvos.id, valor: r.dano, critico: r.critico });
        break;
      }
      case "dano_ignora_defesa": {
        const r = this.rolarAtaque(atacante, alvoOuAlvos, { multiplicador: habilidade.multiplicador, ignoraDefesa: 999, elementoAtacante: habilidade.elemento });
        if (r.acertou) { this.aplicarDano(alvoOuAlvos, r.dano); this.registrarReacaoElemental(r.relacaoElemental); }
        this.registrar(`${atacante.nome} usa ${habilidade.nome}, ignorando parte da defesa!`);
        eventos.push({ tipo: "dano", alvo: alvoOuAlvos.id, valor: r.dano, critico: r.critico });
        break;
      }
      case "dano_magico": {
        const dc = 10 + this.defesaEfetiva(alvoOuAlvos);
        const d = d20();
        const totalAtaque = d + Math.floor(atacante.atributos.INT / 2);
        if (d !== 1 && (d === 20 || totalAtaque >= dc)) {
          let dano = (atacante.atributos.INT * habilidade.multiplicador) * (0.85 + Math.random() * 0.3);
          if (d === 20) dano *= 2;
          let relacao = "neutro";
          if (FLAGS.elementos && this.dadosElementos) {
            const elemAtq = habilidade.elemento || atacante.elemento || "fisico";
            const elemDef = alvoOuAlvos.elemento || "fisico";
            relacao = relacaoElemental(elemAtq, elemDef, this.dadosElementos);
            dano *= multiplicadorElemental(elemAtq, elemDef, this.dadosElementos);
          }
          dano = Math.max(1, Math.round(dano - this.defesaEfetiva(alvoOuAlvos) * 0.3));
          this.aplicarDano(alvoOuAlvos, dano);
          this.registrar(`${atacante.nome} conjura ${habilidade.nome} e causa ${dano} de dano mágico!`);
          this.registrarReacaoElemental(relacao);
          eventos.push({ tipo: "dano", alvo: alvoOuAlvos.id, valor: dano });
        } else {
          this.registrar(`${atacante.nome} conjura ${habilidade.nome} mas o feitiço falha!`);
        }
        break;
      }
      case "cura": {
        const cura = Math.round(atacante.atributos.INT * habilidade.multiplicador * (0.9 + Math.random() * 0.2));
        atacante.hp = Math.min(atacante.hpMax, atacante.hp + cura);
        this.registrar(`${atacante.nome} usa ${habilidade.nome} e recupera ${cura} de HP.`);
        eventos.push({ tipo: "cura", alvo: atacante.id, valor: cura });
        break;
      }
      case "buff_defesa": {
        atacante.statusEffects.push({ tipo: "buff_defesa", duracao: habilidade.duracao + 1, valor: habilidade.valor });
        this.registrar(`${atacante.nome} usa ${habilidade.nome} e fica mais resistente!`);
        break;
      }
      case "buff_ataque": {
        atacante.statusEffects.push({ tipo: "buff_ataque_proximo", duracao: 2, valor: habilidade.valor });
        atacante.statusEffects.push({ tipo: "furia_debuff", duracao: habilidade.duracao + 1, valor: 0.2 });
        this.registrar(`${atacante.nome} entra em fúria!`);
        break;
      }
      case "debuff_velocidade": {
        alvoOuAlvos.statusEffects.push({ tipo: "debuff_velocidade", duracao: habilidade.duracao + 1, valor: habilidade.valor });
        this.registrar(`${atacante.nome} usa ${habilidade.nome} em ${alvoOuAlvos.nome}, reduzindo sua velocidade!`);
        break;
      }
      case "fuga": {
        this.resultado = "fuga";
        this.terminada = true;
        this.registrar(`${atacante.nome} foge com segurança da batalha!`);
        break;
      }
      default:
        break;
    }
    atacante.primeiroTurno = false;
    atacante.atb = 0;
    return { ok: true, eventos };
  }

  usarSoproElemental(atacante) {
    if (atacante.sopro_usado || atacante.racaId !== "draconato") return { ok: false };
    atacante.sopro_usado = true;
    let total = 0;
    for (const inimigo of this.inimigosVivos()) {
      let dano = Math.round(atacante.atributos.INT * 1.6 * (0.85 + Math.random() * 0.3));
      dano = Math.max(1, dano - Math.round(this.defesaEfetiva(inimigo) * 0.3));
      this.aplicarDano(inimigo, dano);
      total += dano;
    }
    this.registrar(`${atacante.nome} solta um Sopro Elemental, causando dano em todos os inimigos!`);
    atacante.primeiroTurno = false;
    atacante.atb = 0;
    return { ok: true, totalDano: total };
  }

  fugir(iniciador) {
    const chance = 0.5 + iniciador.velocidade * 0.02;
    if (Math.random() < chance) {
      this.resultado = "fuga";
      this.terminada = true;
      this.registrar(`${iniciador.nome} conseguiu fugir com o time!`);
      return true;
    }
    this.registrar(`${iniciador.nome} tentou fugir, mas não conseguiu!`);
    iniciador.atb = 0;
    return false;
  }

  // Escolhe o alvo pelo arquétipo do inimigo (ver EnemyAI.js). Com
  // FLAGS.iaInimigos desligada, ou sem arquétipo definido, cai exatamente
  // no comportamento original: alvo aleatório entre o time vivo.
  escolherAlvoIA(inimigo) {
    const vivos = this.timeVivo();
    if (!vivos.length) return null;
    if (!FLAGS.iaInimigos) return vivos[Math.floor(Math.random() * vivos.length)];
    return escolherAlvoPorArquetipo(vivos, inimigo.arquetipo || "aleatorio");
  }

  iaInimigoAgir(inimigo) {
    const vivos = this.timeVivo();
    if (!vivos.length) return;
    if (FLAGS.iaInimigos && deveHesitar(inimigo, this.inimigos, inimigo.arquetipo)) {
      this.registrar(`${inimigo.nome} hesita e recua, não ataca neste turno!`);
      inimigo.primeiroTurno = false;
      inimigo.atb = 0;
      return;
    }
    const alvo = this.escolherAlvoIA(inimigo) || vivos[Math.floor(Math.random() * vivos.length)];
    this.ataqueBasico(inimigo, alvo);
  }

  tickCooldowns(c) {
    c.habilidades.forEach((h) => {
      if (h.cooldownAtual > 0) h.cooldownAtual -= 1;
    });
  }

  verificarFim() {
    if (this.timeVivo().length === 0) {
      this.terminada = true;
      this.resultado = "derrota";
    } else if (this.inimigosVivos().length === 0) {
      this.terminada = true;
      this.resultado = "vitoria";
    }
    return this.terminada;
  }
}
