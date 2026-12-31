'use strict';
/**
 * Avaliação automática do pagamento por ticket. São regras fixas (não é um modelo de IA):
 * o mesmo atendimento sempre dá o mesmo valor, e cada ponto aparece para quem aprova.
 *
 * Cada regra: [id, texto, pontos (%), condição]. 'zero' anula o pagamento.
 */
const REGRAS = [
  // anulam o pagamento
  ['z_proprio', 'Atendeu o próprio ticket', 'zero', (m) => m.proprio],
  ['z_sem_resposta', 'Nenhuma resposta do atendente', 'zero', (m) => m.respostas === 0],
  ['z_sem_cliente', 'O cliente não escreveu nem anexou nada além da abertura, e não avaliou', 'zero', (m) => m.msgsCliente === 0 && !m.nota && m.respostas < 2],
  ['z_relampago', 'Aberto e encerrado em menos de 1 minuto', 'zero', (m) => m.duracaoMin < 1],
  ['z_repetido', 'Mesmo cliente com 5 ou mais tickets com este atendente em 24 h', 'zero', (m) => m.parHoje >= 5],
  // primeira resposta
  ['p_5', 'Primeira resposta em até 5 minutos', 12, (m) => m.primeiraMin <= 5],
  ['p_15', 'Primeira resposta em até 15 minutos', 6, (m) => m.primeiraMin > 5 && m.primeiraMin <= 15],
  ['p_60', 'Primeira resposta levou mais de 1 hora', -8, (m) => m.primeiraMin > 60 && m.primeiraMin <= 240],
  ['p_240', 'Primeira resposta levou mais de 4 horas', -15, (m) => m.primeiraMin > 240 && m.primeiraMin <= 1440],
  ['p_1440', 'Primeira resposta levou mais de 1 dia', -30, (m) => m.primeiraMin > 1440],
  // ritmo da conversa
  ['r_10', 'Respostas em média em até 10 minutos', 8, (m) => m.mediaRespMin !== null && m.mediaRespMin <= 10],
  ['r_120', 'Demora média acima de 2 horas para responder', -10, (m) => m.mediaRespMin > 120],
  ['r_vacuo', 'Última mensagem do cliente ficou sem resposta', -15, (m) => m.semRespostaFinal],
  // tempo total
  ['d_60', 'Resolvido em até 1 hora', 8, (m) => m.duracaoMin >= 1 && m.duracaoMin <= 60],
  ['d_1440', 'Resolvido no mesmo dia', 4, (m) => m.duracaoMin > 60 && m.duracaoMin <= 1440],
  ['d_3d', 'Levou mais de 3 dias', -10, (m) => m.duracaoMin > 4320],
  ['d_7d', 'Levou mais de 7 dias', -15, (m) => m.duracaoMin > 10080],
  // qualidade das respostas
  ['q_detalhe', 'Explicações detalhadas (média acima de 80 caracteres)', 8, (m) => m.mediaLetras >= 80],
  ['q_curto', 'Respostas muito curtas (média abaixo de 15 caracteres)', -15, (m) => m.respostas > 0 && m.mediaLetras < 15],
  ['q_uma', 'Só uma resposta no atendimento', -10, (m) => m.respostas === 1],
  ['q_conversa', 'Acompanhou a conversa (3 respostas ou mais)', 5, (m) => m.respostas >= 3],
  ['q_longa', 'Atendimento longo e completo (10 respostas ou mais)', 5, (m) => m.respostas >= 10],
  ['q_repetidas', 'Repetiu a mesma mensagem várias vezes', -20, (m) => m.repetidas >= 3],
  ['q_anexo', 'Enviou imagem ou vídeo explicando', 4, (m) => m.anexosEquipe > 0],
  ['q_educado', 'Cumprimentou ou agradeceu', 3, (m) => m.educado],
  ['q_ofensa', 'Linguagem ofensiva na resposta', -50, (m) => m.ofensa],
  ['q_gritando', 'Mensagens em letras maiúsculas', -5, (m) => m.gritando],
  // avaliação do cliente
  ['n_5', 'Cliente deu nota 5', 20, (m) => m.nota === 5],
  ['n_4', 'Cliente deu nota 4', 10, (m) => m.nota === 4],
  ['n_3', 'Cliente deu nota 3', -5, (m) => m.nota === 3],
  ['n_2', 'Cliente deu nota 2', -30, (m) => m.nota === 2],
  ['n_1', 'Cliente deu nota 1', -50, (m) => m.nota === 1],
  // situação do ticket
  ['s_resolvido', 'Marcado como resolvido', 5, (m) => m.resolvido],
  ['s_sem_resolver', 'Fechado sem marcar como resolvido', -10, (m) => !m.resolvido],
  ['s_reaberto', 'Cliente reabriu uma vez', -15, (m) => m.reaberturas === 1],
  ['s_reaberto2', 'Cliente reabriu duas vezes ou mais', -35, (m) => m.reaberturas >= 2],
  ['s_transferido', 'Precisou ser transferido', -8, (m) => m.transferencias > 0],
  // complexidade
  ['c_problema', 'É um problema (não só dúvida)', 5, (m) => m.tipo === 'problema'],
  ['c_abertura', 'Caso descrito com muitos detalhes', 3, (m) => m.letrasAbertura >= 500],
  ['c_anexos', 'Precisou analisar anexos do cliente', 4, (m) => m.anexosCliente > 0],
  ['c_trocas', 'Muitas idas e vindas com o cliente (8 ou mais mensagens dele)', 5, (m) => m.msgsCliente >= 8],
  // abuso
  ['a_par', 'Mesmo cliente 3 ou mais vezes com este atendente em 24 h', -40, (m) => m.parHoje >= 3 && m.parHoje < 5],
  ['a_rapido', 'Encerrado em menos de 3 minutos', -20, (m) => m.duracaoMin >= 1 && m.duracaoMin < 3],
];

const MODOS = { rigorosa: { bonus: 0.5, multa: 1.5, inicio: 80 }, equilibrada: { bonus: 1, multa: 1, inicio: 90 }, generosa: { bonus: 1.4, multa: 0.5, inicio: 100 } };

const OFENSA = /\b(idiota|burr[oa]|ot[aá]ri[oa]|lixo|porra|caralho|fdp|vsf|imbecil|vai se f\w+)\b/i;
const EDUCADO = /\b(ol[aá]|oi|bom dia|boa tarde|boa noite|obrigad[oa]|por favor|disponha|de nada)\b/i;

/** Transforma o ticket e as mensagens em números que as regras entendem. */
function medir(ticket, msgs, extra = {}) {
  const t = (d) => new Date(d).getTime();
  const fim = t(ticket.resolvido_em || ticket.fechado_em || Date.now());
  const equipe = msgs.filter((m) => m.equipe);
  const cliente = msgs.filter((m) => !m.equipe);
  const esperas = [];
  let desde = t(ticket.created_at);
  for (const m of msgs) {
    if (m.equipe) { if (desde !== null) { esperas.push((t(m.created_at) - desde) / 60000); desde = null; } } else if (desde === null) desde = t(m.created_at);
  }
  const textos = equipe.map((m) => (m.texto || '').trim()).filter(Boolean);
  const conta = new Map();
  for (const x of textos) conta.set(x.toLowerCase(), (conta.get(x.toLowerCase()) || 0) + 1);
  const ultimo = msgs[msgs.length - 1];
  return {
    proprio: ticket.atendente_id === ticket.user_id,
    respostas: equipe.length,
    msgsCliente: cliente.length,
    duracaoMin: (fim - t(ticket.created_at)) / 60000,
    parHoje: extra.parHoje || 1,
    primeiraMin: equipe.length ? (t(equipe[0].created_at) - t(ticket.created_at)) / 60000 : Infinity,
    mediaRespMin: esperas.length ? esperas.reduce((a, b) => a + b, 0) / esperas.length : null,
    semRespostaFinal: !!ultimo && !ultimo.equipe && !ticket.resolvido_em,
    mediaLetras: textos.length ? textos.reduce((a, b) => a + b.length, 0) / textos.length : 0,
    repetidas: Math.max(0, ...conta.values()),
    anexosEquipe: equipe.filter((m) => m.anexo_path).length,
    anexosCliente: cliente.filter((m) => m.anexo_path).length,
    educado: textos.some((x) => EDUCADO.test(x)),
    ofensa: textos.some((x) => OFENSA.test(x)),
    gritando: textos.filter((x) => x.length > 12 && x === x.toUpperCase() && /[A-ZÀ-Ú]/.test(x)).length >= 2,
    nota: ticket.nota || null,
    resolvido: !!ticket.resolvido_em,
    reaberturas: ticket.reaberturas || 0,
    transferencias: ticket.transferencias || 0,
    tipo: ticket.tipo,
    letrasAbertura: (ticket.texto || '').length,
  };
}

/** Devolve { valor (centavos), pontos (%), itens aplicados }. */
function avaliar(metricas, config) {
  const modo = MODOS[config.modo] || MODOS.equilibrada;
  const aplicadas = REGRAS.filter((r) => r[3](metricas));
  const zeros = aplicadas.filter((r) => r[2] === 'zero');
  if (zeros.length) return { valor: 0, pontos: 0, itens: zeros.map((r) => ({ id: r[0], texto: r[1], pontos: 'zera' })) };
  let pontos = modo.inicio;
  const itens = aplicadas.map((r) => {
    const p = Math.round(r[2] * (r[2] > 0 ? modo.bonus : modo.multa));
    pontos += p;
    return { id: r[0], texto: r[1], pontos: p };
  });
  pontos = Math.max(0, pontos);
  const valor = Math.min(Math.round((config.base_cents * pontos) / 100), config.max_ticket_cents);
  return { valor: Math.max(0, valor), pontos, itens };
}

module.exports = { REGRAS, MODOS, medir, avaliar };
