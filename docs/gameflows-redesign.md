# GameFlows DCE 3.0 — Redesign integral

## Escopo

Esta revisão reestrutura as áreas de aluno e professor como uma experiência de investigação NeoBrutalist Arcade. O trabalho é feito sobre o GameFlows existente; não cria autenticação, serviços paralelos, pontuação nova ou banco separado. A infraestrutura segue as rotas, sessões, permissões, variantes, correção, revisão, publicação de resultados e ranking atuais.

## Diagnóstico e mudanças estruturais

Antes, a rota do aluno herdava o cabeçalho e a sidebar do Café Flow e organizava a investigação como uma página de cartões. A sessão misturava apresentação do caso e gate, sem uma faixa clara de progresso ou ferramentas de consulta. O professor usava uma lista de sessões e um formulário longo de editor.

Agora, o aluno entra por um layout contextual DCE sem a sidebar administrativa, com retorno explícito ao Café Flow. O arquivo separa casos ativos, histórico publicado e quadro de investigadores; filtros distinguem salas aguardando daquelas em andamento. Cada caso abre um dossiê com contexto, objetivo, conteúdo da turma, quantidade de gates, estado e ação permitida. A sala de espera apresenta totais agregados de preparados e conectados, sem expor nomes de colegas.

Durante a partida, o nome do caso fica compacto, o progresso e a evidência desbloqueada são visíveis, e o gate ocupa a área principal. Roteiro e dossiê ficam em uma caixa de ferramentas contextual. O dialog nativo do dossiê preserva foco e fecha com Escape. Perguntas de escolha, itens, linha do tempo, veredito e colaboração mantêm seus componentes reais. A resposta da cifra continua usando os símbolos e as pistas da variante atribuída no servidor.

A área docente recebe uma moldura independente, com navegação de retorno à central docente. A central separa arquivo de casos de operações e sessões. A operação destaca o estado, o grupo participante, o progresso e os controles. Revisão de respostas, ajustes auditados, publicação e ranking continuam ligados aos serviços existentes. O editor foi dividido em três etapas navegáveis: dados do caso, gates e variantes, revisão e salvamento. Publicar continua sendo uma ação posterior e explícita por turma.

## Café Plus

O Café Plus continua ausente antes da liberação docente. Após a autorização e o resgate do aluno, a máquina compacta mostra a pista particular retornada pelo servidor. O comportamento de consumo, idempotência, variante, pontuação e histórico não mudou.

## Contratos e dados preservados

- Mesmo domínio, autenticação, turmas, permissões, API de tentativas, sessão ao vivo, reconexão e roster congelado.
- Participantes novos não entram depois do início; participantes registrados podem reconectar.
- A quantidade agregada de conexões do aluno usa a janela de atividade de 25 segundos já adotada nas consultas da sessão.
- Nenhuma resposta correta, XP provisório ou dado de revisão é enviado para uma tela de aluno antes da publicação.
- O quadro de investigadores mostra somente resultados publicados.
- As respostas textuais aceitam colagem; isso é compatível com tecnologia assistiva e não reduz segurança do servidor.
- A consulta de casos do aluno agora também entrega objetivo e quantidade de gates, ambos conteúdo público do dossiê.
- Não foi necessária migration. Nenhuma migration foi executada e nenhum banco foi alterado diretamente.

## Arquivos principais

- `src/app/gameflows-neobrutalist.css`: tokens e componentes DCE 3.0, responsividade e estados acessíveis.
- `src/components/AppShell.tsx` e `src/components/GameFlowsRetroFrame.tsx`: molduras de aluno e professor.
- `src/app/gameflows/StudentGameFlows.tsx`: biblioteca, dossiê de seleção, filtros, histórico e ranking.
- `src/app/gameflows/sessoes/[sessionId]/GameFlowPlay.tsx`: sala de espera, progresso, desafio e dossiê durante a sessão.
- `src/app/gameflows/sessoes/[sessionId]/GameFlowCipherStation.tsx`: cifra e entrada acessível.
- `src/app/docente/gameflows/GameFlowTeacher.tsx`: central de operações, revisão, publicação e editor por etapas.
- `src/server/gameflows-sessions.ts`: campos públicos adicionais na listagem de casos e agregado de participantes online.

## Verificação

- `npm test`: aprovado, 45 testes.
- `npm run typecheck`: aprovado.
- `npm run build`: aprovado; compilação de produção, TypeScript e geração de páginas concluídos.
- `git diff --check`: aprovado.
- Lint: o projeto não define um script de lint.
- Revisão visual local: tentei abrir `/docente/gameflows` no servidor local, mas o navegador não conseguiu alcançar `127.0.0.1:3010` (`ERR_CONNECTION_TIMED_OUT`). A validação visual fica pendente; não afirmo validação de conta, sessão ou integração PostgreSQL.

## Limitações conhecidas

- O resumo de participantes na sala de espera informa quantidades de conexão, sem identificar colegas.
- Hotspots coordenados, quadro de conexões e interrogatório ramificado não existem nos modelos atuais; nenhuma aparência substitui essas mecânicas.
- O projeto não define script dedicado de lint.
- A revisão visual não foi concluída porque o navegador isolado não alcançou o servidor local.
- O merge commit `c3fe19f` foi enviado para `origin/main`; os status de publicação da Vercel e do Railway associados a ele concluíram com sucesso.
