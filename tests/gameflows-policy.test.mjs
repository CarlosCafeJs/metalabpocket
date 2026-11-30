import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAMEFLOW_SAMPLE_CASE, GAMEFLOW_GATE_TYPES, gameFlowCaseInputSchema,
  gameFlowGateInputSchema, evaluateGameFlowAnswer, evaluateGameFlowAnswerSet, normalizeGameFlowAnswer,
  splitCollectiveFragments, nextGameFlowSessionState, generateGameFlowCipherKey, encodeGameFlowCipher,
  normalizeCipherLetter, gameFlowCipherConfigurationIssue, gameFlowCipherPublicPayload
} from '../src/domain/gameflows.ts';

test('the demonstration investigation is valid and uses all ten gate mechanics', () => {
  assert.equal(gameFlowCaseInputSchema.safeParse(GAMEFLOW_SAMPLE_CASE).success, true);
  assert.equal(GAMEFLOW_SAMPLE_CASE.gates.length, 10);
  assert.deepEqual(new Set(GAMEFLOW_SAMPLE_CASE.gates.map(gate => gate.type)), new Set(GAMEFLOW_GATE_TYPES));
  assert.equal(gameFlowCaseInputSchema.safeParse({ ...GAMEFLOW_SAMPLE_CASE, gates: GAMEFLOW_SAMPLE_CASE.gates.slice(0, 4) }).success, false);
  assert.equal(gameFlowCaseInputSchema.safeParse({ ...GAMEFLOW_SAMPLE_CASE, gates: [...GAMEFLOW_SAMPLE_CASE.gates, GAMEFLOW_SAMPLE_CASE.gates[0]] }).success, false);
});

test('gate schemas reject missing answers and inconsistent structured challenge configurations', () => {
  assert.equal(gameFlowGateInputSchema.safeParse({ ...GAMEFLOW_SAMPLE_CASE.gates[2], answers: ['only one'] }).success, false);
  assert.equal(gameFlowGateInputSchema.safeParse({ ...GAMEFLOW_SAMPLE_CASE.gates[6], answers: ['one event'] }).success, false);
  assert.equal(gameFlowGateInputSchema.safeParse({ ...GAMEFLOW_SAMPLE_CASE.gates[9], items: [] }).success, false);
});

test('cipher key generation assigns one stable unique symbol per normalized letter', () => {
  const message='NÃO FUI EU';
  const key=generateGameFlowCipherKey(message,undefined,()=>0.42);
  assert.equal(key.length,7);
  assert.equal(new Set(key.map(item=>item.symbol)).size,key.length);
  assert.deepEqual(new Set(key.map(item=>item.letter)),new Set(['N','A','O','F','U','I','E']));
  assert.equal(encodeGameFlowCipher(message,key),encodeGameFlowCipher(message,key));
  assert.equal(normalizeCipherLetter('ã'),'A');
  const repeatKey=generateGameFlowCipherKey('NÃO NÃO',undefined,()=>0.42);
  assert.equal(encodeGameFlowCipher('NÃO NÃO',repeatKey).split(' ')[0],encodeGameFlowCipher('NÃO NÃO',repeatKey).split(' ')[1]);
  assert.equal(encodeGameFlowCipher('NÃO, NÃO!',repeatKey).includes(', '),true);
  assert.throws(()=>encodeGameFlowCipher(message,key.slice(1)),/cobrir cada letra/u);
  assert.throws(()=>encodeGameFlowCipher(message,[...key,{symbol:key[0].symbol,letter:'B'}]),/únicos/u);
  assert.throws(()=>encodeGameFlowCipher('αbc',generateGameFlowCipherKey('abc')),/fora do alfabeto/u);
  assert.throws(()=>encodeGameFlowCipher('ABC△',[{symbol:'△',letter:'A'},{symbol:'◇',letter:'B'},{symbol:'⊕',letter:'C'}]),/caractere literal/u);
});

test('cipher configuration requires noncontradictory partial clues and progressive hints',()=>{
  const gate=GAMEFLOW_SAMPLE_CASE.gates[3];
  assert.equal(gameFlowCipherConfigurationIssue(gate.answers[0],gate.cipherKey,gate.cipherClues,gate.hints),null);
  assert.match(gameFlowCipherConfigurationIssue(gate.answers[0],gate.cipherKey,gate.cipherClues.slice(0,1),gate.hints),/duas evidências/u);
  assert.match(gameFlowCipherConfigurationIssue(gate.answers[0],gate.cipherKey,[{...gate.cipherClues[0],mappings:[{symbol:'△',letter:'A'},{symbol:'◇',letter:'N'}]},...gate.cipherClues.slice(1)],gate.hints),/não confere|contraditórias/u);
  assert.match(gameFlowCipherConfigurationIssue(gate.answers[0],gate.cipherKey,gate.cipherClues,[]),/dicas progressivas/u);
  const publicPayload=gameFlowCipherPublicPayload(gate.answers[0],gate.cipherKey,gate.cipherClues);
  assert.deepEqual(Object.keys(publicPayload).sort(),['cipherClues','cipherSymbols','cipherText']);
  assert.equal(JSON.stringify(publicPayload).includes('cipherKey'),false);
  assert.ok(publicPayload.cipherClues.flatMap(clue=>clue.mappings||[]).length<gate.cipherKey.length);
});

test('cipher answers accept only explicitly configured normalized alternatives',()=>{
  const gate=GAMEFLOW_SAMPLE_CASE.gates[3];
  assert.equal(evaluateGameFlowAnswerSet(gate.answers,gate.acceptedAnswers,'nao fui eu').state, 'correct');
  assert.equal(evaluateGameFlowAnswerSet(gate.answers,gate.acceptedAnswers,'fui eu').state, 'incorrect');
  assert.equal(gameFlowGateInputSchema.safeParse({...gate,answers:['NÃO FUI EU','NÃO FUI EU!']}).success,false);
});

test('answers normalize accents and punctuation, but ordered challenges require every answer in order', () => {
  assert.equal(normalizeGameFlowAnswer('  Lei Geral de Proteção de Dados! '), 'lei geral de protecao de dados');
  assert.equal(evaluateGameFlowAnswer('scene_exploration', ['LGPD', 'Lei Geral de Proteção de Dados'], 'lei geral de proteção de dados'), 'correct');
  assert.equal(evaluateGameFlowAnswer('timeline', ['um', 'dois', 'três'], ['um', 'três', 'dois']), 'incorrect');
  assert.equal(evaluateGameFlowAnswer('ai_audit', ['fato', 'hipótese'], ['fato']), 'incorrect');
  assert.equal(evaluateGameFlowAnswer('verdict', [], 'qualquer texto'), 'pending_review');
});

test('answer pools accept only configured equivalents and preserve technical distinctions', () => {
  assert.equal(evaluateGameFlowAnswer('scene_exploration',['LGPD','lei geral de protecao de dados'],'Lei Geral de Proteção de Dados!'),'correct');
  assert.equal(evaluateGameFlowAnswer('scene_exploration',['dados pessoais'],'dados pessoais sensíveis'),'incorrect');
  assert.equal(gameFlowGateInputSchema.safeParse({...GAMEFLOW_SAMPLE_CASE.gates[0],answers:['LGPD'],acceptedAnswers:[['LGPD','Lei Geral de Proteção de Dados']]}).success,true);
  assert.equal(gameFlowGateInputSchema.safeParse({...GAMEFLOW_SAMPLE_CASE.gates[0],answers:['LGPD','Outra'],acceptedAnswers:[['LGPD']]}).success,false);
});

test('unordered answer matching prevents repeated answers from satisfying multiple required items', () => {
  const groups=[['chave','senha'],['senha']];
  assert.deepEqual(evaluateGameFlowAnswerSet(['chave','senha'],groups,['senha','chave'],{order:'free'}),{state:'correct',correctCount:2,requiredCount:2,completed:true,items:[{index:0,status:'correct'},{index:1,status:'correct'}]});
  assert.deepEqual(evaluateGameFlowAnswerSet(['chave','senha'],groups,['senha'],{order:'free',partialCredit:true,requireAll:true}),{state:'ambiguous',correctCount:1,requiredCount:2,completed:false,items:[{index:0,status:'pending_review'},{index:1,status:'pending_review'}]});
  assert.deepEqual(evaluateGameFlowAnswerSet(['chave','senha'],[['chave'],['senha']],['senha'],{order:'free',partialCredit:true,requireAll:true}),{state:'partial',correctCount:1,requiredCount:2,completed:false,items:[{index:0,status:'incorrect'},{index:1,status:'correct'}]});
  assert.deepEqual(evaluateGameFlowAnswerSet(['segredo','segredo'],[['segredo'],['segredo']],['segredo'],{order:'free',partialCredit:true,requireAll:false}),{state:'ambiguous',correctCount:1,requiredCount:2,completed:false,items:[{index:0,status:'pending_review'},{index:1,status:'pending_review'}]});
});

test('gate variants validate equivalent difficulty and retain independent answer pools',()=>{
  const gate=GAMEFLOW_SAMPLE_CASE.gates[0];
  const variant={label:'Arquivo B',difficulty:'medium',narrative:'Outro contexto investigativo.',prompt:'Qual legislação protege o tratamento descrito?',items:['Registro de consentimento.'],options:[],answers:['LGPD'],acceptedAnswers:[['LGPD','Lei Geral de Proteção de Dados']],hint:'Observe o aviso.',explanation:'A LGPD disciplina esse tratamento.'};
  assert.equal(gameFlowGateInputSchema.safeParse({...gate,variants:[variant]}).success,true);
  assert.equal(gameFlowGateInputSchema.safeParse({...gate,variants:[{...variant,difficulty:'hard'}]}).success,false);
});

test('Café Plus pistas só ficam configuráveis quando cada versão do gate tem texto privado',()=>{
  const gate=GAMEFLOW_SAMPLE_CASE.gates[0];
  const variant={label:'Arquivo B',difficulty:'medium',narrative:'Outro contexto investigativo.',prompt:gate.prompt,items:[...gate.items],options:[],answers:[...gate.answers],cafePlusHint:'Compare o horário do registro com o depoimento.'};
  assert.equal(gameFlowGateInputSchema.safeParse({...gate,cafePlusHint:'Confira o documento junto ao monitor.',variants:[variant]}).success,true);
  assert.equal(gameFlowGateInputSchema.safeParse({...gate,cafePlusHint:'Confira o documento junto ao monitor.',variants:[{...variant,cafePlusHint:''}]}).success,false);
  assert.equal(gameFlowGateInputSchema.safeParse({...gate,cafePlusHint:'',variants:[variant]}).success,false);
});

test('collective fragment assignment distributes every unit and gives every participant material', () => {
  for (const count of [1, 2, 3, 7, 25]) {
    const phrase = 'A SEGURANÇA DIGITAL DEPENDE DE TODOS NÓS';
    const pieces = splitCollectiveFragments(phrase, count);
    assert.equal(pieces.length, count);
    assert.ok(pieces.every(participant => participant.length > 0));
    const units = phrase.trim().split(/\s+/u).length >= count ? phrase.trim().split(/\s+/u) : Array.from(phrase.replace(/\s/gu, ''));
    assert.deepEqual(pieces.flat().sort(), [...units].sort());
  }
  assert.throws(() => splitCollectiveFragments('oi', 4), /GAMEFLOW_FRAGMENT_CAPACITY/);
  assert.throws(() => splitCollectiveFragments('x', 0), /GAMEFLOW_EMPTY_ROSTER/);
});

test('session state transitions reject duplicate or out-of-order actions', () => {
  assert.equal(nextGameFlowSessionState('waiting', 'start'), 'running');
  assert.equal(nextGameFlowSessionState('waiting', 'cancel'), 'cancelled');
  assert.equal(nextGameFlowSessionState('running', 'pause'), 'paused');
  assert.equal(nextGameFlowSessionState('paused', 'resume'), 'running');
  assert.equal(nextGameFlowSessionState('completed', 'resume'), null);
  assert.equal(nextGameFlowSessionState('running', 'cancel'), null);
});
