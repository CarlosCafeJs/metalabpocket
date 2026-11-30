# GameFlows DCE 2.0 — Neon Noir

## Escopo desta entrega

Esta evolução amplia o GameFlows existente. Mantém as rotas, sessões ao vivo, gates de 5 a 10 etapas, entradas e reconexões, roster congelado, gates coletivos, pausa, retomada e encerramento docente. A implementação usa Next.js App Router, React, TypeScript, PostgreSQL e CSS já presentes no projeto. Não adiciona dependências.

O merge commit `c057d9c` foi enviado a `origin/main` e implantado pelo Railway no serviço `metalabpocket` com status `SUCCESS`. A migration 024 foi aplicada em 30/11/2026 ao PostgreSQL 18.7 do serviço `Postgres-Wims`, após confirmar que a aplicação web usa esse mesmo database e que o ledger continha as migrations 001–023. O health check público respondeu `200 ok` depois da migration. Nenhum valor de `.env` foi exibido e o banco MetaLab antigo não foi alterado.

## Arquitetura e contratos existentes

- Alunos usam `/gameflows` e `/gameflows/sessoes/[sessionId]`. Professores usam `/docente/gameflows`.
- APIs ficam em `/api/student/gameflows/**` e `/api/teacher/gameflows/**`. Sessões de aluno exigem vínculo atual à turma e participação registrada. Professores ficam limitados às próprias sessões/casos ou às turmas sob sua responsabilidade; administradores mantêm o escopo global já existente.
- `src/domain/gameflows.ts` valida casos com 5–10 gates e define normalização, correção de respostas, distribuição coletiva e transições de sessão.
- `src/server/gameflows-cases.ts` salva casos e publica-os para turmas autorizadas. Os payloads públicos contêm itens e opções; as respostas ficam em payload privado do servidor.
- `src/server/gameflows-sessions.ts` serializa início e tentativas pela linha da sessão, congela participantes, registra progresso e XP, controla reconexão, hints, evidências, contribuições e operações docentes.
- A entrada fecha no início; participantes já registrados podem reconectar. A ordem e a quantidade do roster permanecem congeladas. Gates coletivos ainda exigem contribuição de todos e mantêm redistribuição auditada após desconexão prolongada.
- Tentativas usam chave UUID idempotente e limite de 15 por minuto/aluno/gate. O servidor escolhe a variante, valida respostas e calcula XP. Os gates existentes — cena, interrogatório, laboratório forense, cifra, fragmentos coletivos, phishing, linha do tempo, auditoria de IA, dedução e veredito — continuam compatíveis.
- XP GameFlows permanece separado de notas, InstaFlow e MetaCoins. `gameflows_xp_events` guarda pontuação provisória; após revisão, `gameflows_session_results` guarda o snapshot publicado usado por histórico e rankings.

## Variantes individuais e equivalências

Cada gate conserva uma versão-base e aceita até 20 variantes adicionais. O professor configura nome, dificuldade equivalente, contexto, enunciado, documentos, opções, respostas, equivalências, dica e explicação. Gates de um mesmo grupo precisam compartilhar a dificuldade configurada; “Base” fica reservado para a versão original.

Na inicialização, o servidor seleciona uma variante com `crypto.randomInt` por participante/gate e grava a atribuição em `gameflows_variant_assignments` na mesma transação que congela o roster e inicializa o progresso. A chave primária impede uma segunda atribuição. Reconexões leem a atribuição existente. Reutilização de variantes é permitida e o navegador não envia um identificador de variante.

Respostas alternativas ficam no payload privado. A comparação normaliza caixa, acentos, pontuação e espaços, mas só aceita equivalências explicitamente cadastradas. Para respostas múltiplas, cada item tem uma resposta canônica e seu grupo de equivalências. A correspondência livre usa matching bipartido para impedir que uma mesma resposta satisfaça dois itens. Se dois itens puderem receber a mesma resposta e não houver uma atribuição única, a tentativa fica pendente de revisão docente. `evaluation_details` registra quais posições ficaram corretas, incorretas ou ambíguas sem armazenar o gabarito na resposta pública. Correção parcial e a exigência de todos os itens são opções do gate. Respostas abertas continuam sob revisão docente.

## Revisão e publicação de resultados

1. Durante a sessão, o servidor registra XP provisório. As rotas e os componentes de aluno não recebem XP provisório, pontos por gate, posição ou XP de colegas. Respostas de tentativa também removem XP do payload de retorno.
2. Ao concluir ou encerrar uma sessão, seu estado de resultado passa a `awaiting_review`. Respostas abertas pendentes precisam ser revisadas antes da publicação.
3. Professores autorizados consultam respostas, variantes, correções automáticas e XP provisório. Ajustes no total exigem justificativa e registram pontuação anterior, nova pontuação, autor e data. Revisões de veredito guardam autor, data, devolutiva e XP concedido.
4. `POST .../results/publish` bloqueia a sessão em uma transação, confere pendências, persiste snapshots e atualiza o estado. A chave por sessão/aluno e o bloqueio da sessão tornam a publicação idempotente e evitam dupla contagem.
5. Ranking, histórico e perfil de resultado do aluno leem somente snapshots publicados. Dados antigos concluídos/encerrados passam para revisão na migration 024; não são publicados automaticamente.

Após publicação, a política é não editar silenciosamente o resultado. Um professor autorizado pode reabrir uma correção com justificativa. A versão publicada continua visível até a nova publicação; a revisão e a justificativa ficam auditadas. A republicação cria uma nova versão imutável em `gameflows_result_publications` e atualiza o snapshot atual em uma transação. São aceitas até 99 versões por sessão.

## Redesign e interações

O CSS GameFlows adota fundo azul-preto, ciano, magenta e âmbar, painéis de arquivo, contraste alto, layout responsivo e transições discretas. O layout contempla telas de entrada, caso, sala, gate, dossiê, revisão, editor e ranking. `prefers-reduced-motion` reduz as animações. Documentos da cena abrem em cartões de arquivo; linha do tempo continua reorganizável por controles acessíveis; escolhas, dicas, evidências e fragmentos mantêm suas interações funcionais.

As mecânicas atuais não têm schema para hotspots coordenados, quadro visual de conexões ou grafo de interrogatório ramificado. Esses itens continuam pendentes; não foram simulados com animações sem lógica.

## Migration 024

`db/migrations/024_gameflows_variants_and_review.sql` é aditiva. Acrescenta variantes e atribuições, estados/versionamento de resultados, snapshots publicados, histórico de ajustes/revisões, constraints e índices. Não apaga tabelas. Foi aplicada pelo runner transacional depois de confirmar que 001–023 já constavam no ledger; a verificação pós-migration confirmou o ledger 024, as seis tabelas novas e as colunas de status/versão.

No preflight havia 2 sessões concluídas, 3 participantes e 51 tentativas; não havia sessão ativa. A backfill marcou as 2 sessões como `awaiting_review`, versão 0, sem apagar ou recontabilizar dados. O professor precisa revisar e publicar esses resultados para torná-los visíveis no ranking.

## Testes

`tests/gameflows-policy.test.mjs` cobre caso demonstrativo, schemas, equivalências explícitas, distinção entre conceitos, normalização, matching livre sem duplicação, correção parcial, equivalência de dificuldade, fragmentos e transições de estado.

Verificações executadas nesta entrega: `npm run typecheck`, `npm test` (41 testes aprovados) e `npm run build` (build de produção concluída usando diretório de saída dedicado). O fluxo de banco — concorrência de publicação, reconexão com variante, isolamento entre turmas, backfill e transações — ainda precisa de testes de integração contra uma base de teste confirmada. Nenhum resultado de integração é declarado nesta entrega.

## Pendências e limites

- Homologar a experiência com contas autorizadas, incluindo sala ativa, reconexão, gates coletivos, revisão de veredito, ajuste, publicação e republicação.
- Os gates atuais já oferecem leitura de evidências, escolhas de interrogatório, investigação de phishing, reconstrução de linha do tempo e colaboração coletiva. Hotspots coordenados, quadro visual de conexões e interrogatório ramificado exigem novos modelos e controles de editor; seguem como evolução pendente, sem protótipos visuais que aparentem validar esses fluxos.
- Revisar e publicar pelo painel docente os resultados das duas sessões concluídas que a migration colocou em `awaiting_review`.
