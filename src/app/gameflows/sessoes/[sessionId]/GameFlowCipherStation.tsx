'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';

type CipherClue={title:string;body:string;mappings:Array<{symbol:string;letter:string}>};
type CipherStationProps={
  sessionId:string;gateId:string;variantLabel?:string;position:number;gateCount:number;title:string;narrative:string;prompt:string;
  cipherText:string;cipherSymbols:string[];cipherClues:CipherClue[];evidenceCount:number;hintLevel:number;revealedHints:string[];
  busy:boolean;locked:boolean;previewOnly?:boolean;onSubmit:(event:FormEvent<HTMLFormElement>,answer:string)=>void;
};

const noCopy={onCopy:(event:React.ClipboardEvent)=>event.preventDefault(),onCut:(event:React.ClipboardEvent)=>event.preventDefault(),onPaste:(event:React.ClipboardEvent)=>event.preventDefault(),onDrop:(event:React.DragEvent)=>event.preventDefault()};
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export default function GameFlowCipherStation(props:CipherStationProps){
  const storageKey=`gameflows:cipher:${props.sessionId}:${props.gateId}:${props.variantLabel||'Base'}`;
  const [mapping,setMapping]=useState<Record<string,string>>({});
  const [answer,setAnswer]=useState('');
  const [examined,setExamined]=useState<string[]>([]);
  const [documentOpen,setDocumentOpen]=useState(false);
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    if(props.previewOnly){setReady(true);return;}
    try{const raw=sessionStorage.getItem(storageKey);if(raw){const draft=JSON.parse(raw);if(draft&&typeof draft==='object'){if(draft.mapping&&typeof draft.mapping==='object')setMapping(draft.mapping);if(typeof draft.answer==='string')setAnswer(draft.answer);if(Array.isArray(draft.examined))setExamined(draft.examined.filter((id:unknown)=>typeof id==='string'));if(draft.documentOpen===true)setDocumentOpen(true);}}}catch{}
    setReady(true);
  },[storageKey,props.previewOnly]);
  useEffect(()=>{if(!ready||props.previewOnly)return;try{sessionStorage.setItem(storageKey,JSON.stringify({mapping,answer,examined,documentOpen}));}catch{}},[ready,storageKey,mapping,answer,examined,documentOpen,props.previewOnly]);
  const preview=useMemo(()=>Array.from(props.cipherText).map(character=>props.cipherSymbols.includes(character)?(mapping[character]||'·'):character).join(''),[props.cipherText,props.cipherSymbols,mapping]);
  const assignedLetters=useMemo(()=>new Set(Object.values(mapping)),[mapping]);
  const mappedCount=Object.keys(mapping).filter(symbol=>props.cipherSymbols.includes(symbol)&&mapping[symbol]).length;
  function recordClue(clue:CipherClue){
    setMapping(current=>{
      const next={...current};
      for(const relation of clue.mappings){
        const letter=relation.letter.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleUpperCase('pt-BR');
        for(const [symbol,existing] of Object.entries(next))if(existing===letter&&symbol!==relation.symbol)delete next[symbol];
        next[relation.symbol]=letter;
      }
      return next;
    });
    setExamined(current=>current.includes(clue.title)?current:[...current,clue.title]);
    setNotice(`Correspondências adicionadas do documento “${clue.title}”. Você ainda pode revisar sua hipótese.`);
  }
  function submitAnswer(event:FormEvent<HTMLFormElement>){if(props.previewOnly){event.preventDefault();setNotice('Prévia de professor: a resposta não será enviada nem registrada.');return;}props.onSubmit(event,answer);}
  const progress=[documentOpen,examined.length>0,mappedCount>0,Boolean(answer.trim())].filter(Boolean).length;
  return <div className="gameflows-cipher-station">
    <header className="gameflows-cipher-header"><div><span className="gameflows-cipher-kicker">DCE / INVESTIGAÇÃO 001</span><p>{props.narrative||'Um funcionário deixou uma mensagem cifrada antes de desaparecer. Examine os documentos, descubra a chave e reconstrua o conteúdo.'}</p></div><div className="gameflows-cipher-case-tag"><strong>GATE {String(props.position).padStart(2,'0')}</strong><span>{props.previewOnly?'PRÉVIA · NÃO REGISTRA':`${props.position} / ${props.gateCount} · ${props.locked?'AGUARDANDO REVISÃO':'EM INVESTIGAÇÃO'}`}</span></div></header>
    {props.variantLabel&&<p className="gameflows-cipher-variant">ARQUIVO {props.variantLabel}</p>}
    <div className="gameflows-cipher-progress" aria-label={`Etapas investigativas: ${progress} de 4 concluídas`}><span className={documentOpen?'done':''}>01 · DOCUMENTO</span><span className={examined.length?'done':''}>02 · EVIDÊNCIAS</span><span className={mappedCount?'done':''}>03 · CHAVE</span><span className={answer.trim()?'done':''}>04 · DECIFRAR</span></div>
    <div className="gameflows-cipher-layout">
      <section className="gameflows-cipher-main">
        <button type="button" className={`gameflows-cipher-document${documentOpen?' is-open':''}`} aria-expanded={documentOpen} onClick={()=>setDocumentOpen(value=>!value)}>
          <span className="gameflows-cipher-doc-top"><span>ARQUIVO INTERCEPTADO · SIGILO 04</span><span>▤ DOCUMENTO {documentOpen?'ABERTO':'LACRADO'}</span></span>
          <strong>{props.title||'O bilhete que não deveria existir'}</strong>
          <code aria-label={`Mensagem cifrada: ${props.cipherText}`}>{props.cipherText}</code>
          <span>{documentOpen?'A mensagem usa a mesma marca para representar a mesma letra. Pontuação e espaços permanecem visíveis.':'Selecionar para ampliar o documento'}</span>
        </button>
        <p className="gameflows-cipher-instruction">{props.prompt||'O alfabeto de substituição está escondido em uma evidência anterior.'}</p>
        <div className="gameflows-cipher-clues-heading"><div><span>ARQUIVOS DE APOIO</span><h3>Evidências da investigação</h3></div><strong>{props.evidenceCount+props.cipherClues.length} DOCUMENTOS</strong></div>
        <div className="gameflows-cipher-clue-list">{props.cipherClues.map((clue,index)=><details className="gameflows-cipher-clue" key={`${index}:${clue.title}`} onToggle={event=>{if(event.currentTarget.open)setExamined(current=>current.includes(clue.title)?current:[...current,clue.title]);}}><summary><span>▣ EVIDÊNCIA {String(index+1).padStart(2,'0')}</span><strong>{clue.title}</strong><i>{examined.includes(clue.title)?'CONSULTADA':'ABRIR'}</i></summary><div className="gameflows-cipher-clue-body"><p>{clue.body}</p><div className="gameflows-cipher-clue-mapping-list" aria-label="Correspondências encontradas">{clue.mappings.map((relation,relationIndex)=><span key={`${relation.symbol}:${relationIndex}`}><b>{relation.symbol}</b><i>→</i><b>{relation.letter}</b></span>)}</div><button type="button" className="button button-secondary" disabled={!clue.mappings.length} onClick={()=>recordClue(clue)}>Registrar correspondências</button></div></details>)}</div>
        <div className="gameflows-cipher-hypothesis"><div className="gameflows-cipher-clues-heading"><div><span>PAINEL DE DECODIFICAÇÃO</span><h3>Construa sua chave</h3></div><strong>{mappedCount} / {props.cipherSymbols.length} MAPEADOS</strong></div><p>Associe os símbolos às letras. Símbolos repetidos mantêm a mesma hipótese na prévia.</p><div className="gameflows-cipher-map-grid">{props.cipherSymbols.map((symbol,index)=><label key={`${symbol}:${index}`}><span aria-hidden="true">{symbol}</span><span className="sr-only">Letra para o símbolo {symbol}</span><select aria-label={`Letra correspondente ao símbolo ${symbol}`} value={mapping[symbol]||''} onChange={event=>setMapping(current=>({...current,[symbol]:event.target.value}))}><option value="">?</option>{alphabet.map(letter=><option key={letter} value={letter} disabled={assignedLetters.has(letter)&&mapping[symbol]!==letter}>{letter}</option>)}</select></label>)}</div><div className="gameflows-cipher-preview"><span>PRÉVIA · HIPÓTESE PARCIAL</span><code aria-live="polite">{preview}</code></div></div>
      </section>
      <aside className="gameflows-cipher-side"><section className="gameflows-cipher-side-card"><span>STATUS DO CASO</span><strong>{props.previewOnly?'PRÉVIA LOCAL':props.locked?'RESPOSTA EM REVISÃO':'ARQUIVO ABERTO'}</strong><p>{props.evidenceCount} evidências anteriores no dossiê</p><p>{examined.length} de {props.cipherClues.length} pistas desta etapa examinadas</p></section>
        <section className="gameflows-cipher-side-card gameflows-cipher-answer"><span>DECODIFICAÇÃO FINAL</span><h3>O que diz o bilhete?</h3><p>Registre sua leitura depois de comparar as pistas. A prévia ajuda a testar a hipótese, sem confirmar a solução.</p><form onSubmit={submitAnswer}><label htmlFor={`cipher-answer-${props.gateId}`}>Mensagem decifrada</label><input {...noCopy} id={`cipher-answer-${props.gateId}`} value={answer} onChange={event=>setAnswer(event.target.value)} autoComplete="off" maxLength={1000} required aria-describedby={`cipher-answer-help-${props.gateId}`}/><small id={`cipher-answer-help-${props.gateId}`}>Você pode digitar e corrigir sua resposta. As associações da chave ficam salvas neste dispositivo.</small><button className="button button-primary" disabled={props.previewOnly||props.busy||props.locked||!answer.trim()}>{props.previewOnly?'ENVIO DESATIVADO':props.busy?'ANALISANDO…':'TRANSMITIR RESPOSTA'}</button></form></section>
        {props.revealedHints.map((hint,index)=><section className="gameflows-cipher-hint" key={`${index}:${hint}`}><span>DICA {index+1} · LIBERADA PELO DIRETOR</span><p>{hint}</p></section>)}
        <p className="gameflows-cipher-hint-count" aria-live="polite">{props.hintLevel?`${props.hintLevel} dica(s) progressiva(s) liberada(s)`:''}</p>
      </aside>
    </div>
    {notice&&<p className="gameflows-cipher-feedback" role="status">{notice}</p>}
    {props.locked&&!props.previewOnly&&<p className="gameflows-notice">Sua resposta está com o professor. As hipóteses e os documentos continuam salvos.</p>}
  </div>;
}
