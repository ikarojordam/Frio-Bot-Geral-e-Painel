/* Avançado: criar curso escrevendo, colando ou abrindo um JSON; exportar; documentação. */
'use strict';
const JSON_EXAMPLE = {
  versao: 1,
  curso: { titulo: 'Bots para Discord do zero', descricao: 'Do primeiro comando ao bot publicado.', categoria: 'Discord', instrutor: 'Equipe Frio', horas: 4, nivel: 'iniciante', exige_todas_aulas: true, exige_provas: true },
  modulos: [
    { titulo: 'Introdução', categoria: 'introducao', aulas: [{ titulo: 'Boas-vindas', tipo: 'introducao', texto: '# Bem-vindo\n\nNeste curso você vai criar um bot.' }] },
    {
      titulo: 'Primeiro bot', categoria: 'aulas',
      aulas: [
        { titulo: 'Criando a aplicação', tipo: 'aula', resumo: 'O portal de desenvolvedores.', texto: 'Passos:\n\n- abra o portal\n- crie a aplicação\n- **guarde o token em segredo**', links: [{ nome: 'Portal do Discord', url: 'https://discord.com/developers/applications' }] },
        { titulo: 'Leitura: intents', tipo: 'texto', texto: 'Intents definem quais eventos o bot recebe.' },
      ],
      provas: [{ titulo: 'Quiz do módulo', tipo: 'quiz', nota_minima: 70, tentativas: 3, perguntas: [
        { tipo: 'multipla', enunciado: 'Qual biblioteca é usada para bots em JavaScript?', alternativas: ['discord.js', 'express', 'react'], correta: 1, explicacao: 'discord.js conversa com a API do Discord.' },
        { tipo: 'vf', enunciado: 'O token do bot deve ficar em segredo.', correta: true },
      ] }],
    },
    { titulo: 'Revisão', categoria: 'revisao', aulas: [{ titulo: 'Resumo do curso', tipo: 'texto', texto: 'Aplicação, token e intents.' }] },
  ],
  provas: [{ titulo: 'Prova final', tipo: 'final', tempo_minutos: 20, perguntas: [
    { tipo: 'vf', enunciado: 'Um bot precisa de intents para receber eventos.', correta: true },
    { tipo: 'dissertativa', enunciado: 'Explique para que serve o token.', pontos: 2 },
  ] }],
};

const JSON_DOC = `# Frio Academy: criar cursos por JSON

Tudo que é criado aqui entra como RASCUNHO. Depois, abra o curso, use "Publicar conteúdo pronto", publique as provas e publique o curso.
Videoaulas NÃO são criadas por JSON: adicione os vídeos pelo editor normal.

## Estrutura
{
  "versao": 1,
  "curso": { ... },
  "modulos": [ { "titulo": "...", "categoria": "...", "aulas": [ ... ], "provas": [ ... ] } ],
  "provas": [ ... ]        // provas do curso inteiro (ex.: prova final)
}

## curso
titulo (obrigatório, até 140)
descricao, categoria, instrutor
horas: número
nivel: iniciante | intermediario | avancado
exige_todas_aulas, exige_provas: true | false

## modulos (até 30)
titulo (obrigatório)
categoria: introducao | aulas | textos | revisao | avaliacao

## aulas (até 200 no total)
titulo (obrigatório)
tipo: introducao | aula | texto
resumo: até 500 caracteres
texto: aceita "# Título", listas com "- ", **negrito** e links https. Use \\n para pular linha.
links: [ { "nome": "...", "url": "https://..." } ]

## provas (até 40; em um módulo ou no curso)
titulo (obrigatório)
tipo: quiz | modulo | final
descricao
nota_minima: 0 a 100 (padrão 70)
tentativas: 0 a 100 (padrão 3)
tempo_minutos: 0 = sem tempo
perguntas_por_tentativa: 0 = todas
embaralhar_perguntas, embaralhar_alternativas, mostrar_correcao, obrigatoria: true | false
perguntas: até 100 por prova, 500 no total

## perguntas
tipo: multipla | vf | dissertativa
enunciado (obrigatório)
alternativas: 2 a 8 textos (só "multipla")
correta: em "multipla", o NÚMERO da alternativa certa (a primeira é 1); em "vf", true ou false
pontos (padrão 1), explicacao

## Regras
- Não use comentários no arquivo .json.
- Um campo escrito errado é recusado, e a tela mostra onde.
- Tamanho máximo: 150 KB.
- Ao acrescentar em um curso existente, o bloco "curso" é ignorado e os módulos entram no fim.

## Exemplo completo
${JSON.stringify(JSON_EXAMPLE, null, 2)}
`;

let jsonDraft = '';
try { jsonDraft = localStorage.getItem('academy_json') || ''; } catch {}
const saveDraft = (v) => { jsonDraft = v; try { localStorage.setItem('academy_json', v); } catch {} };
const download = (name, text, type) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
};
const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); toast('Copiado.'); } catch { toast('O navegador não deixou copiar. Use o botão de baixar.', true); }
};

ROUTES['admin/json'] = async (view) => {
  const { courses } = await adm('/courses');
  const options = courses.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join('');
  paint(view, `${head('Avançado: curso por JSON', 'Escreva, cole ou abra um arquivo. Videoaulas ficam no editor normal.')}
  <section class="card stack">
    <label class="field">Onde criar<select id="jdest"><option value="">Novo curso</option>${courses.length ? `<optgroup label="Acrescentar módulos em">${options}</optgroup>` : ''}</select></label>
    <div class="row"><button class="btn sm" data-act="paste">${icon('clipboard')}Colar</button><button class="btn sm" data-act="file">${icon('folder-open')}Abrir arquivo</button><button class="btn sm" data-act="model">${icon('file-code')}Usar modelo</button><button class="btn sm" data-act="format">${icon('align-left')}Organizar</button><button class="btn sm" data-act="copy">${icon('copy')}Copiar</button><button class="btn sm" data-act="save">${icon('download')}Baixar .json</button></div>
    <textarea class="code" id="jtext" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="JSON do curso" placeholder='{ "versao": 1, "curso": { "titulo": "..." }, "modulos": [] }'></textarea>
    <div class="row"><button class="btn" data-act="check">${icon('search-check')}Conferir</button><button class="btn primary" data-act="create">${icon('plus')}Criar</button></div>
    <div id="jresult" aria-live="polite"></div>
  </section>
  <section class="card stack"><h3>Exportar um curso</h3><p class="small muted">O curso vai para o editor acima, para copiar ou baixar. Videoaulas e arquivos anexados não são exportados.</p>
    ${courses.length ? `<div class="row"><select id="jsource" class="grow" aria-label="Curso para exportar">${options}</select><button class="btn" data-act="export">${icon('upload')}Exportar</button></div>` : '<p class="small muted">Nenhum curso ainda.</p>'}</section>
  <section class="card stack"><div class="row between"><h3>Documentação</h3><div class="row"><button class="btn sm" data-act="doccopy">${icon('copy')}Copiar documentação</button><button class="btn sm" data-act="docsave">${icon('download')}Baixar documentação</button></div></div><pre class="doc">${esc(JSON_DOC)}</pre></section>`);

  const area = $('#jtext', view);
  const result = $('#jresult', view);
  area.value = jsonDraft;
  area.oninput = () => { saveDraft(area.value); result.innerHTML = ''; };
  const put = (text) => { area.value = text; saveDraft(text); result.innerHTML = ''; };
  const read = () => {
    if (!area.value.trim()) throw new Error('Escreva ou cole o JSON primeiro.');
    if (new Blob([area.value]).size > 150 * 1024) throw new Error('JSON grande demais (máximo 150 KB). Divida em partes.');
    try { return JSON.parse(area.value); } catch (e) {
      const pos = Number((e.message.match(/position (\d+)/) || [])[1]);
      const line = pos >= 0 ? ` perto da linha ${area.value.slice(0, pos).split('\n').length}` : '';
      throw new Error(`O JSON tem um erro de escrita${line}. Confira vírgulas, aspas e chaves.`);
    }
  };
  const send = async (dryRun) => {
    const r = await adm('/import', 'POST', { data: read(), dryRun, course_id: $('#jdest', view).value || undefined });
    if (!r.valid) {
      result.innerHTML = `<div class="card json-errors"><b>Corrija antes de criar</b><ul class="small">${r.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    } else if (dryRun) {
      result.innerHTML = `<div class="card"><b>Tudo certo: ${esc(r.title || '')}</b><p class="small soft">${r.counts.modules} módulo(s), ${r.counts.lessons} aula(s), ${r.counts.quizzes} prova(s), ${r.counts.questions} pergunta(s).</p><div class="list">${r.modules.map((m) => `<div class="item">${icon('layers')}<div class="grow">${esc(m.title)}</div><span class="small muted">${m.lessons} aula(s) · ${m.quizzes} prova(s)</span></div>`).join('')}</div></div>`;
    }
    icons();
    return r;
  };
  bind(view, {
    paste: async () => {
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { throw new Error('O navegador não deixou colar. Toque no campo e use “Colar” do teclado.'); }
      put(text);
    },
    file: async () => { const [file] = await pick('.json,application/json'); if (file) put((await file.text()).replace(/^\ufeff/, '')); },
    model: () => put(JSON.stringify(JSON_EXAMPLE, null, 2)),
    format: () => put(JSON.stringify(read(), null, 2)),
    copy: () => copyText(area.value),
    save: () => { read(); download('curso.json', area.value, 'application/json'); },
    check: () => send(true),
    create: async () => {
      const r = await send(false);
      if (r.valid) { put(''); toast('Criado como rascunho.'); location.hash = 'admin/curso/' + r.id; }
    },
    export: async () => {
      const r = await adm(`/courses/${$('#jsource', view).value}/export`);
      put(JSON.stringify(r.data, null, 2));
      toast(`Curso exportado.${r.videos ? ` ${r.videos} videoaula(s) ficaram de fora.` : ''}${r.quizzes ? '' : ' Sem as provas: falta a permissão de avaliações.'}`);
      area.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    doccopy: () => copyText(JSON_DOC),
    docsave: () => download('frio-academy-json.md', JSON_DOC, 'text/markdown;charset=utf-8'),
  });
};
