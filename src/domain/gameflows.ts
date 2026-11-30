import { z } from 'zod';

export const GAMEFLOW_GATE_TYPES = [
  'scene_exploration','interview','forensic_crossword','cipher','collective_fragments',
  'phishing_analysis','timeline','ai_audit','deduction','verdict'
] as const;
export type GameFlowGateType = typeof GAMEFLOW_GATE_TYPES[number];
export type GameFlowCaseStatus = 'draft' | 'published' | 'archived';
export type GameFlowSessionState = 'waiting' | 'running' | 'paused' | 'completed' | 'ended' | 'cancelled';

const textLine = z.string().trim().min(1).max(500);
const lines = (max: number) => z.array(textLine).max(max);
const answerGroups = z.array(z.array(textLine).min(1).max(20)).max(40);
export const GAMEFLOW_CIPHER_SYMBOLS=['△','◇','⊕','⌑','☆','▣','◈','⌂','⌘','☼','♜','∿','⌖','⌁','◆','○','□','▽','✦','♢','◉','⌗','✧','⊗','⌬','⊞'] as const;
const cipherMappingSchema=z.object({
  symbol:z.string().trim().min(1).max(8),
  letter:z.string().trim().min(1).max(4).refine(value=>normalizeCipherLetter(value).length===1,'Use uma única letra por símbolo.')
}).strict();
const cipherClueSchema=z.object({
  title:z.string().trim().min(3).max(120),
  body:z.string().trim().min(10).max(1500),
  mappings:z.array(cipherMappingSchema).max(26).default([])
}).strict();
const cipherFields={
  cipherKey:z.array(cipherMappingSchema).max(26).default([]),
  cipherClues:z.array(cipherClueSchema).max(12).default([]),
  hints:z.array(z.string().trim().min(5).max(1000)).max(3).default([]),
  cafePlusHint:z.string().trim().max(1000).default('')
};
const variantSchema = z.object({
  label: z.string().trim().min(2).max(100), difficulty: z.enum(['easy','medium','hard']).default('medium'),
  narrative: z.string().trim().max(3000).default(''), prompt: z.string().trim().min(5).max(2000),
  items: lines(40).default([]), options: lines(30).default([]), answers: lines(40).default([]),
  ...cipherFields,
  acceptedAnswers: answerGroups.optional(), hint: z.string().trim().max(1000).default(''),
  explanation: z.string().trim().max(3000).default('')
}).strict();
export const gameFlowGateInputSchema = z.object({
  type: z.enum(GAMEFLOW_GATE_TYPES),
  difficulty: z.enum(['easy','medium','hard']).default('medium'),
  title: z.string().trim().min(3).max(140),
  narrative: z.string().trim().max(3000).default(''),
  prompt: z.string().trim().min(5).max(2000),
  items: lines(40).default([]),
  options: lines(30).default([]),
  answers: lines(40).default([]),
  ...cipherFields,
  acceptedAnswers: answerGroups.optional(),
  answerOrder: z.enum(['fixed','free']).default('fixed'),
  partialCredit: z.boolean().default(false),
  requireAll: z.boolean().default(true),
  variants: z.array(variantSchema).max(20).default([]),
  hint: z.string().trim().max(1000).default(''),
  explanation: z.string().trim().max(3000).default(''),
  maxXp: z.number().int().min(0).max(200).default(160)
}).strict().superRefine((gate, context) => {
  const issue = (path: (string | number)[], message: string) => context.addIssue({ code: 'custom', path, message });
  if (gate.type === 'scene_exploration' && (!gate.items.length || !gate.answers.length)) issue(['items'], 'Inclua evidências e pelo menos uma resposta aceita.');
  if (gate.type === 'interview' && (!gate.items.length || gate.options.length < 2 || !gate.answers.length)) issue(['options'], 'Configure depoimentos, opções e a conclusão esperada.');
  if (gate.type === 'forensic_crossword' && (gate.items.length < 2 || gate.answers.length !== gate.items.length)) issue(['answers'], 'Cadastre uma resposta para cada pista da cruzadinha.');
  if (gate.type === 'cipher' && (!gate.answers.length || (!gate.cipherKey.length&&!gate.items.length))) issue(['answers'], 'Inclua as evidências, uma mensagem original e, para o modo investigativo, uma chave de substituição válida.');
  if(gate.type==='cipher'&&gate.cipherKey.length){if(gate.answers.length!==1)issue(['answers'],'A cifra interativa precisa de uma resposta canônica e, se necessário, equivalências explícitas.');const cipherIssue=gameFlowCipherConfigurationIssue(gate.answers[0]||'',gate.cipherKey,gate.cipherClues,gate.hints);if(cipherIssue)issue(['cipherKey'],cipherIssue);}
  if (gate.type === 'collective_fragments' && (gate.answers.length !== 1 || Array.from((gate.answers[0]||'').replace(/\s/gu,'')).length>100)) issue(['answers'], 'Informe uma única frase coletiva com até 100 caracteres úteis.');
  if (gate.type === 'phishing_analysis' && (!gate.items.length || gate.options.length < 2 || !gate.answers.length)) issue(['options'], 'Configure a mensagem, as opções de análise e a resposta esperada.');
  if (gate.type === 'timeline' && (gate.items.length < 3 || gate.answers.length !== gate.items.length)) issue(['answers'], 'A linha do tempo precisa de um evento ordenado para cada item.');
  if (gate.type === 'ai_audit' && (gate.items.length < 2 || gate.answers.length !== gate.items.length)) issue(['answers'], 'Classifique cada afirmação da IA como fato, hipótese, sem evidência ou contradição.');
  if (gate.type === 'deduction' && (!gate.items.length || gate.options.length < 2 || gate.answers.length !== 1)) issue(['options'], 'Inclua evidências, ao menos dois suspeitos e uma conclusão esperada.');
  if (gate.type === 'verdict' && !gate.items.length) issue(['items'], 'Descreva os critérios que o professor usará para revisar o veredito.');
  if (gate.type === 'deduction' && gate.answers.length === 1 && !gate.options.some(option => normalizeGameFlowAnswer(option) === normalizeGameFlowAnswer(gate.answers[0]))) issue(['answers'], 'A hipótese esperada precisa corresponder a uma opção de suspeito.');
  if (gate.type === 'interview' && gate.answers.some(answer => !gate.options.some(option => normalizeGameFlowAnswer(option) === normalizeGameFlowAnswer(answer)))) issue(['answers'], 'As respostas esperadas do interrogatório devem corresponder às opções.');
  if (gate.type === 'phishing_analysis' && gate.answers.some(answer => !gate.options.some(option => normalizeGameFlowAnswer(option) === normalizeGameFlowAnswer(answer)))) issue(['answers'], 'A resposta da análise deve corresponder às opções.');
  if (gate.acceptedAnswers && gate.acceptedAnswers.length !== gate.answers.length) issue(['acceptedAnswers'], 'Configure um grupo de equivalências para cada resposta esperada.');
  for (const [index, group] of (gate.acceptedAnswers || []).entries()) if (!group.some(answer => normalizeGameFlowAnswer(answer) === normalizeGameFlowAnswer(gate.answers[index] || ''))) issue(['acceptedAnswers',index], 'Cada grupo precisa incluir sua resposta canônica.');
  const variantLabels=new Set<string>();
  const cafePlusConfigured=Boolean(gate.cafePlusHint.trim()||gate.variants.some(variant=>variant.cafePlusHint.trim()));
  if(cafePlusConfigured&&(!gate.cafePlusHint.trim()||gate.variants.some(variant=>!variant.cafePlusHint.trim())))issue(['cafePlusHint'],'Para liberar CAFÉ PLUS, configure uma pista bônus na versão-base e em todas as variantes deste gate.');
  for (const [index, variant] of gate.variants.entries()) {
    const normalizedLabel=normalizeGameFlowAnswer(variant.label);
    if(normalizedLabel==='base'||variantLabels.has(normalizedLabel))issue(['variants',index,'label'],'Use nomes de variantes únicos; “Base” é reservado para o desafio original.');
    variantLabels.add(normalizedLabel);
    if (variant.acceptedAnswers && variant.acceptedAnswers.length !== variant.answers.length) issue(['variants',index,'acceptedAnswers'], 'Configure um grupo de equivalências para cada resposta da variante.');
    for(const [groupIndex,group] of (variant.acceptedAnswers||[]).entries())if(!group.some(answer=>normalizeGameFlowAnswer(answer)===normalizeGameFlowAnswer(variant.answers[groupIndex]||'')))issue(['variants',index,'acceptedAnswers',groupIndex],'Cada grupo precisa incluir a resposta canônica da variante.');
    if(['forensic_crossword','timeline','ai_audit'].includes(gate.type)&&variant.items.length!==variant.answers.length)issue(['variants',index,'answers'],'A variante precisa manter uma resposta para cada item obrigatório.');
    if(gate.type==='scene_exploration'&&(!variant.items.length||!variant.answers.length))issue(['variants',index],'A variante precisa de evidências e resposta esperada.');
    if(gate.type==='cipher'&&(!variant.answers.length||(!variant.cipherKey.length&&!variant.items.length)))issue(['variants',index],'A variante de cifra precisa de evidências e resposta esperada.');
    if(gate.type==='cipher'&&Boolean(gate.cipherKey.length)!==Boolean(variant.cipherKey.length))issue(['variants',index,'cipherKey'],'Todas as variantes deste gate precisam usar o mesmo modo de cifra.');
    if(gate.type==='cipher'&&variant.cipherKey.length){if(variant.answers.length!==1)issue(['variants',index,'answers'],'A cifra interativa precisa de uma resposta canônica e, se necessário, equivalências explícitas.');const cipherIssue=gameFlowCipherConfigurationIssue(variant.answers[0]||'',variant.cipherKey,variant.cipherClues,variant.hints);if(cipherIssue)issue(['variants',index,'cipherKey'],cipherIssue);if(variant.hints.length!==gate.hints.length)issue(['variants',index,'hints'],'Mantenha a mesma quantidade de dicas em todas as variantes.');}
    if(['interview','phishing_analysis','deduction'].includes(gate.type)&&(!variant.items.length||variant.options.length<2||!variant.answers.length))issue(['variants',index],'A variante precisa de evidências, opções e respostas esperadas.');
    if(['interview','phishing_analysis','deduction'].includes(gate.type)&&variant.answers.some(answer=>!variant.options.some(option=>normalizeGameFlowAnswer(option)===normalizeGameFlowAnswer(answer))))issue(['variants',index,'answers'],'Cada resposta da variante precisa corresponder a uma opção cadastrada.');
    if(gate.type==='verdict'&&!variant.items.length)issue(['variants',index,'items'],'A variante de veredito precisa incluir critérios de revisão.');
    if (gate.type === 'verdict' && variant.answers.length) issue(['variants',index,'answers'], 'Vereditos abertos permanecem sujeitos à revisão docente.');
    if (variant.difficulty !== gate.difficulty) issue(['variants',index,'difficulty'], 'As variantes de um mesmo gate devem ter dificuldade equivalente.');
    if (gate.type === 'collective_fragments') issue(['variants',index], 'O gate coletivo compartilha a mesma mensagem entre todos os participantes.');
  }
});

export const gameFlowCaseInputSchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().max(1000).default(''),
  openingStory: z.string().trim().min(20).max(8000),
  objective: z.string().trim().min(5).max(1000),
  weeklyContent: z.string().trim().min(3).max(2000),
  closingMessage: z.string().trim().max(4000).default(''),
  gates: z.array(gameFlowGateInputSchema).min(5).max(10)
}).strict();

export type GameFlowGateInput = z.input<typeof gameFlowGateInputSchema>;
export type GameFlowGateVariantInput = z.input<typeof variantSchema>;
export type GameFlowCaseInput = z.input<typeof gameFlowCaseInputSchema>;
export type GameFlowCipherMapping=z.infer<typeof cipherMappingSchema>;
export type GameFlowCipherClue={title:string;body:string;mappings?:GameFlowCipherMapping[]};

export function normalizeCipherLetter(value:string){
  const normalized=value.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleUpperCase('pt-BR');
  return /^[A-Z]$/u.test(normalized)?normalized:'';
}

export function gameFlowCipherLetters(message:string){
  return [...new Set(Array.from(message).map(normalizeCipherLetter).filter(Boolean))];
}

export function generateGameFlowCipherKey(message:string,symbolPool:readonly string[]=GAMEFLOW_CIPHER_SYMBOLS,random:()=>number=Math.random){
  const letters=gameFlowCipherLetters(message);
  if(letters.length>symbolPool.length)throw new Error('A mensagem usa mais letras diferentes do que há símbolos disponíveis.');
  const symbols=[...symbolPool];
  for(let index=symbols.length-1;index>0;index--){const value=random();const target=Math.max(0,Math.min(index,Math.floor(value*(index+1))));[symbols[index],symbols[target]]=[symbols[target],symbols[index]];}
  return letters.map((letter,index)=>({symbol:symbols[index],letter}));
}

export function encodeGameFlowCipher(message:string,key:GameFlowCipherMapping[]){
  const expectedLetters=gameFlowCipherLetters(message),byLetter=new Map<string,string>(),usedSymbols=new Set<string>(),usedLetters=new Set<string>();
  if(Array.from(message).some(character=>/\p{L}/u.test(character)&&!normalizeCipherLetter(character)))throw new Error('A mensagem contém uma letra fora do alfabeto A–Z com acentos latinos.');
  for(const mapping of key){
    const symbol=mapping.symbol.trim(),letter=normalizeCipherLetter(mapping.letter);
    if(Array.from(symbol).length!==1||/[\s\p{L}\p{N}\p{C}]/u.test(symbol)||!letter||usedSymbols.has(symbol)||usedLetters.has(letter))throw new Error('A chave precisa usar símbolos e letras únicos.');
    byLetter.set(letter,symbol);usedSymbols.add(symbol);usedLetters.add(letter);
  }
  if(expectedLetters.length<3)throw new Error('A mensagem precisa conter pelo menos três letras diferentes.');
  if(key.length!==expectedLetters.length||expectedLetters.some(letter=>!byLetter.has(letter)))throw new Error('A chave precisa cobrir cada letra diferente da mensagem uma única vez.');
  if(Array.from(message).some(character=>!normalizeCipherLetter(character)&&usedSymbols.has(character)))throw new Error('Um símbolo da chave também aparece como caractere literal na mensagem. Escolha outro símbolo.');
  return Array.from(message).map(character=>byLetter.get(normalizeCipherLetter(character))||character).join('');
}

export function gameFlowCipherConfigurationIssue(message:string,key:GameFlowCipherMapping[],clues:GameFlowCipherClue[],hints:string[]){
  try{encodeGameFlowCipher(message,key);}catch(error){return error instanceof Error?error.message:'A chave de substituição é inválida.';}
  if(clues.length<2)return 'Cadastre ao menos duas evidências diferentes para permitir a investigação.';
  const keyBySymbol=new Map(key.map(mapping=>[mapping.symbol,normalizeCipherLetter(mapping.letter)]));
  const clueMappings=new Map<string,string>(),lettersToSymbols=new Map<string,string>();
  for(const clue of clues)for(const mapping of clue.mappings||[]){
    const letter=normalizeCipherLetter(mapping.letter),expected=keyBySymbol.get(mapping.symbol);
    if(!expected||expected!==letter)return `A correspondência ${mapping.symbol} → ${mapping.letter} não confere com a chave.`;
    if((clueMappings.has(mapping.symbol)&&clueMappings.get(mapping.symbol)!==letter)||(lettersToSymbols.has(letter)&&lettersToSymbols.get(letter)!==mapping.symbol))return 'As evidências apresentam correspondências contraditórias.';
    clueMappings.set(mapping.symbol,letter);lettersToSymbols.set(letter,mapping.symbol);
  }
  if(clueMappings.size<2||clueMappings.size>=key.length)return 'As evidências precisam revelar pelo menos duas correspondências, sem entregar a chave inteira.';
  if(hints.length<1||hints.length>3)return 'Configure de uma a três dicas progressivas para a sessão.';
  return null;
}

export function gameFlowCipherPublicPayload(message:string,key:GameFlowCipherMapping[],clues:GameFlowCipherClue[]){
  return {cipherText:encodeGameFlowCipher(message,key),cipherSymbols:key.map(mapping=>mapping.symbol),cipherClues:clues};
}

export const GAMEFLOW_SAMPLE_CASE: GameFlowCaseInput = {
  title: 'Caso 001 — O Arquivo Desaparecido',
  description: 'Uma equipe precisa reconstruir uma invasão digital antes que dados de clientes sejam expostos.',
  openingStory: 'Às 08h12, a equipe da organização fictícia Aurora percebeu que uma pasta de documentos havia desaparecido. Durante a madrugada, três funcionários receberam mensagens urgentes. Os registros disponíveis são incompletos: investigue cada pista, compare depoimentos e apresente uma conclusão sustentada por evidências.',
  objective: 'Reconstruir o incidente, identificar riscos de privacidade e recomendar medidas de prevenção usando evidências verificáveis.',
  weeklyContent: 'LGPD, dados pessoais, autenticação, phishing, criptografia introdutória, inteligência artificial e pensamento crítico.',
  closingMessage: 'Operação encerrada. Uma investigação consistente separa evidências de suposições e transforma descobertas em prevenção.',
  gates: [
    { type:'scene_exploration', title:'Gate 1 — A cena do incidente', narrative:'A sala foi isolada. Examine os itens registrados pela equipe técnica.', prompt:'Qual legislação brasileira disciplina o tratamento de dados pessoais, inclusive em meios digitais?', items:['Tela do computador: acesso à pasta bloqueado às 08h12.','Bilhete: uma senha estava anotada ao lado do monitor.','Registro: houve uma tentativa de acesso fora do horário.'], options:[], answers:['LGPD','Lei Geral de Proteção de Dados','Lei Geral de Proteção de Dados Pessoais'], hint:'A sigla tem quatro letras e é uma lei brasileira.', explanation:'A Lei Geral de Proteção de Dados Pessoais (LGPD) regula o tratamento de dados pessoais no Brasil.', maxXp:160 },
    { type:'interview', title:'Gate 2 — Sala de interrogatório', narrative:'Dois depoimentos não combinam. Compare os horários antes de escolher uma hipótese.', prompt:'Qual depoimento é compatível com o registro de acesso às 08h12?', items:['Lia: “Enviei o relatório às 07h50 e encerrei minha sessão.”','Ravi: “Só abri o sistema depois da reunião, às 09h.”'], options:['Lia teve uma sessão encerrada antes do registro.','Ravi estava no sistema às 08h12.'], answers:['Lia teve uma sessão encerrada antes do registro.'], hint:'Compare o horário declarado com 08h12.', explanation:'O depoimento de Lia não prova autoria, mas seu horário coincide com a janela que merece verificação. Uma coincidência é pista, não condenação.', maxXp:160 },
    { type:'forensic_crossword', title:'Gate 3 — Laboratório forense', narrative:'O laboratório separou três conceitos usados no relatório.', prompt:'Resolva cada pista. Digite as palavras na mesma ordem.', items:['Informação que identifica ou pode identificar uma pessoa.','Processo para confirmar que alguém é quem afirma ser.','Sequência de instruções para resolver uma tarefa.'], options:[], answers:['DADO PESSOAL','AUTENTICAÇÃO','ALGORITMO'], hint:'As três respostas aparecem no conteúdo desta semana.', explanation:'Dados pessoais exigem cuidado, autenticação verifica identidade e algoritmos descrevem procedimentos.', maxXp:160 },
    { type:'cipher', title:'Gate 04 — O bilhete que não deveria existir', narrative:'Um funcionário deixou uma mensagem cifrada antes de desaparecer. Examine os documentos, descubra a chave e reconstrua o conteúdo.', prompt:'O alfabeto de substituição está escondido nas evidências. Decifre o bilhete sem presumir quem o escreveu.', items:['Envelope recolhido no armário do funcionário. O papel foi dobrado às pressas e a mensagem usa sempre os mesmos símbolos para a mesma letra.'], options:[], answers:['NÃO FUI EU'], acceptedAnswers:[['NÃO FUI EU','NAO FUI EU']], cipherKey:[{symbol:'△',letter:'N'},{symbol:'◇',letter:'A'},{symbol:'⊕',letter:'O'},{symbol:'⌑',letter:'F'},{symbol:'☆',letter:'U'},{symbol:'▣',letter:'I'},{symbol:'◈',letter:'E'}], cipherClues:[{title:'Ficha de entrada',body:'A ficha do funcionário indica que o triângulo △ representa a inicial N. A marca aparece no começo do bilhete.',mappings:[{symbol:'△',letter:'N'}]},{title:'Rascunho na gaveta',body:'Uma anotação diz que a estrela ☆ é a vogal U. A mesma marca aparece duas vezes na mensagem.',mappings:[{symbol:'☆',letter:'U'}]},{title:'Margem do relatório',body:'Na margem, o funcionário escreveu a palavra EU usando ◈☆. Um registro de chamada observa que o losango ◇ marca a vogal A.',mappings:[{symbol:'◈',letter:'E'},{symbol:'◇',letter:'A'}]}], hints:['Compare os símbolos que se repetem e preserve os espaços entre as palavras.','A ficha de entrada relaciona o triângulo à inicial do funcionário.','A estrela é a vogal U; use essa correspondência para conferir o padrão da última palavra.'], explanation:'As evidências permitem reconstruir “NÃO FUI EU”, mas não identificam quem escreveu o bilhete. Uma mensagem encontrada é uma pista, não prova de autoria.', maxXp:160 },
    { type:'collective_fragments', title:'Gate 5 — Operação fragmentada', narrative:'A central dividiu uma mensagem entre os investigadores. Compartilhem seus fragmentos para reconstruí-la.', prompt:'Primeiro registre que compartilhou seu fragmento. Depois, qualquer integrante pode enviar a frase coletiva reconstruída.', items:['Cada investigador recebe fragmentos próprios após o início da operação.'], options:[], answers:['A SEGURANÇA DIGITAL DEPENDE DE TODOS NÓS'], hint:'Conversem e mantenham as palavras na ordem recebida.', explanation:'Segurança é um esforço coletivo: comunicação e contribuição de todos tornam o trabalho verificável.', maxXp:160 },
    { type:'phishing_analysis', title:'Gate 6 — O e-mail do infiltrado', narrative:'A mensagem foi criada para treinamento; o domínio usa o sufixo reservado .example.', prompt:'Como deve ser classificada a mensagem?', items:['Assunto: “Urgente: confirme sua conta”\nRemetente: suporte@aurora.example\nTexto: “Abra o anexo e informe sua senha para evitar o bloqueio.”'], options:['Tentativa de phishing','Comunicado confiável'], answers:['Tentativa de phishing'], hint:'Desconfie de urgência, pedido de senha e anexo inesperado.', explanation:'Pedidos urgentes de senha e anexos inesperados são sinais de risco. Verifique por um canal oficial.', maxXp:160 },
    { type:'timeline', title:'Gate 7 — Reconstrução dos fatos', narrative:'Organize os eventos para reconstruir a sequência observada.', prompt:'Reordene os eventos usando os controles de subir e descer.', items:['Uma funcionária recebeu um e-mail urgente.','A senha foi encontrada anotada perto do computador.','O acesso à pasta foi bloqueado às 08h12.'], options:[], answers:['Uma funcionária recebeu um e-mail urgente.','A senha foi encontrada anotada perto do computador.','O acesso à pasta foi bloqueado às 08h12.'], hint:'A mensagem chegou antes da descoberta do bilhete e do bloqueio.', explanation:'Uma linha do tempo ajuda a investigar relações possíveis, mas a ordem sozinha não comprova causalidade.', maxXp:160 },
    { type:'ai_audit', title:'Gate 8 — A testemunha artificial', narrative:'Um relatório automatizado apresenta afirmações com níveis diferentes de evidência.', prompt:'Classifique cada frase como fato, hipótese, sem evidência ou contradição.', items:['O registro de acesso marca uma tentativa às 08h12.','A pessoa que enviou o e-mail certamente invadiu o sistema.'], options:['Fato','Hipótese','Sem evidência','Contradição'], answers:['Fato','Sem evidência'], hint:'Um registro sustenta um horário, mas não identifica sozinho quem agiu.', explanation:'Modelos de IA podem misturar registros confiáveis com afirmações sem suporte. Verifique cada alegação.', maxXp:160 },
    { type:'deduction', title:'Gate 9 — O suspeito improvável', narrative:'Nenhum depoimento isolado é suficiente. Escolha a hipótese que respeita os limites das evidências.', prompt:'Qual conclusão é a mais responsável neste momento?', items:['O log confirma um horário de tentativa, não uma pessoa.','A senha anotada amplia o risco de acesso indevido.','O e-mail contém sinais típicos de engenharia social.'], options:['Concluir que Ravi é culpado.','Investigar o uso da senha e validar a origem do e-mail sem atribuir autoria ainda.'], answers:['Investigar o uso da senha e validar a origem do e-mail sem atribuir autoria ainda.'], hint:'Prefira a hipótese sustentada pelos registros sem acusação sem prova.', explanation:'Uma conclusão investigativa deve ser proporcional à evidência e reconhecer o que ainda não se sabe.', maxXp:160 },
    { type:'verdict', title:'Gate 10 — O veredito', narrative:'Apresente a síntese final ao diretor da investigação.', prompt:'Explique o que pode ter ocorrido, cite evidências e proponha medidas preventivas. O professor revisará seu veredito.', items:['O veredito precisa mencionar pelo menos duas evidências e uma ação de prevenção.','Critérios docentes: coerência com os registros; distinção entre fato e hipótese; proposta de prevenção pertinente.'], options:[], answers:[], hint:'Organize em: evidências, hipótese, limites e prevenção.', explanation:'A revisão docente considera a argumentação completa; palavras isoladas não determinam a nota.', maxXp:200 }
  ]
};

export function normalizeGameFlowAnswer(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLocaleLowerCase('pt-BR')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/gu, ' ');
}

export function splitCollectiveFragments(answer: string, participantCount: number) {
  if (!Number.isInteger(participantCount) || participantCount < 1) throw new Error('GAMEFLOW_EMPTY_ROSTER');
  const words = answer.trim().split(/\s+/u).filter(Boolean);
  const units = words.length >= participantCount ? words : Array.from(answer.replace(/\s/gu, ''));
  if (units.length < participantCount) throw new Error('GAMEFLOW_FRAGMENT_CAPACITY');
  return Array.from({ length: participantCount }, (_, index) => units.filter((_, unitIndex) => unitIndex % participantCount === index));
}

export function evaluateGameFlowAnswer(type: GameFlowGateType, expected: string[], submitted: unknown) {
  if (type === 'verdict') return 'pending_review' as const;
  const toValues = (value: unknown): string[] => Array.isArray(value) ? value.map(item => typeof item === 'string' ? item : '') : typeof value === 'string' ? [value] : [];
  const actual = toValues(submitted).map(normalizeGameFlowAnswer);
  const target = expected.map(normalizeGameFlowAnswer);
  if (!actual.length || !target.length) return 'incorrect' as const;
  if (['forensic_crossword','timeline','ai_audit'].includes(type)) {
    return actual.length === target.length && actual.every((value,index) => value === target[index]) ? 'correct' as const : 'incorrect' as const;
  }
  return target.includes(actual[0]) ? 'correct' as const : 'incorrect' as const;
}

export function evaluateGameFlowAnswerSet(expected: string[], acceptedGroups: string[][] | undefined, submitted: unknown, options: { order?: 'fixed'|'free'; partialCredit?: boolean; requireAll?: boolean } = {}) {
  const toValues = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : typeof value === 'string' ? [value] : [];
  const actual = toValues(submitted).map(normalizeGameFlowAnswer).filter(Boolean);
  const groups = expected.map((answer,index) => (acceptedGroups?.[index]?.length ? acceptedGroups[index] : [answer]).map(normalizeGameFlowAnswer));
  if (!actual.length || !groups.length) return { state: 'incorrect' as const, correctCount: 0, requiredCount: groups.length, completed: false, items:groups.map((_,index)=>({index,status:'incorrect' as const})) };
  let correctCount = 0;
  let itemStatuses:Array<{index:number;status:'correct'|'incorrect'|'pending_review'}>;
  if (options.order === 'free') {
    const maximum=(groupIndexes:number[],answerIndexes:number[])=>{
      const assigned=Array(answerIndexes.length).fill(-1) as number[];
      const match=(groupIndex:number,seen:boolean[]):boolean=>{
        for(let localIndex=0;localIndex<answerIndexes.length;localIndex++){
          if(seen[localIndex]||!groups[groupIndex].includes(actual[answerIndexes[localIndex]]))continue;
          seen[localIndex]=true;
          if(assigned[localIndex]===-1||match(assigned[localIndex],seen)){assigned[localIndex]=groupIndex;return true;}
        }
        return false;
      };
      let count=0;for(const groupIndex of groupIndexes)if(match(groupIndex,Array(answerIndexes.length).fill(false)))count++;
      return count;
    };
    const groupIndexes=groups.map((_,index)=>index),answerIndexes=actual.map((_,index)=>index);
    correctCount=maximum(groupIndexes,answerIndexes);
    itemStatuses=groups.map((group,index)=>{
      const others=groupIndexes.filter(candidate=>candidate!==index);
      const canMiss=maximum(others,answerIndexes)===correctCount;
      const canMatch=answerIndexes.some(answerIndex=>group.includes(actual[answerIndex])&&1+maximum(others,answerIndexes.filter(candidate=>candidate!==answerIndex))===correctCount);
      return {index,status:canMiss&&canMatch?'pending_review' as const:canMatch?'correct' as const:'incorrect' as const};
    });
  } else {
    itemStatuses=groups.map((group,index)=>{const correct=group.includes(actual[index]||'');if(correct)correctCount++;return {index,status:correct?'correct' as const:'incorrect' as const};});
  }
  const ambiguous=itemStatuses.some(item=>item.status==='pending_review');
  const complete = correctCount === groups.length && actual.length === groups.length;
  const state = ambiguous?'ambiguous' as const:complete ? 'correct' as const : correctCount > 0 && options.partialCredit ? 'partial' as const : 'incorrect' as const;
  return { state, correctCount, requiredCount: groups.length, completed: !ambiguous&&(complete || (correctCount > 0 && options.partialCredit && options.requireAll === false)), items:itemStatuses };
}

export function nextGameFlowSessionState(current: GameFlowSessionState, action: 'start'|'pause'|'resume'|'end'|'cancel'|'complete') {
  if (action === 'start' && current === 'waiting') return 'running';
  if (action === 'pause' && current === 'running') return 'paused';
  if (action === 'resume' && current === 'paused') return 'running';
  if (action === 'end' && ['waiting','running','paused'].includes(current)) return 'ended';
  if (action === 'cancel' && current === 'waiting') return 'cancelled';
  if (action === 'complete' && current === 'running') return 'completed';
  return null;
}
