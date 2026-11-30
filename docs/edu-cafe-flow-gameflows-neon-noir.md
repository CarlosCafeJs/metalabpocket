# GameFlows DCE 2.0 — Retro Detective Club

## Escopo desta entrega

Esta revisão reestrutura a experiência do GameFlows existente como clube de investigação tecnológica dos anos 80. Mantém as rotas de API, sessões ao vivo, gates de 5 a 10 etapas, entradas e reconexões, roster congelado, gates coletivos, pausa, retomada e encerramento docente. A implementação usa Next.js App Router, React, TypeScript, PostgreSQL e CSS já presentes no projeto. Não adiciona dependências.

**Contexto de produção:** o relatório anterior fornecido pelo usuário registrou o merge commit `c057d9c` e a migration 024 aplicada ao serviço `Postgres-Wims`. Nesta revisão, Retro Detective Club e Café Plus foram publicados em `main` pelo merge commit `d514593`. Os checks do Vercel e Railway reportaram `success`, e `https://edu.cafeflow.com.br/api/health` respondeu HTTP 200 com `status: ok`. A migration 024 já está no histórico; esta revisão não exigiu nem executou migration nova, e não alterou diretamente o banco. O banco MetaLab antigo permanece fora do escopo.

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

## Gate 04 — O bilhete que não deveria existir

O gate de cifra oferece um modo investigativo interativo dentro da sessão existente. O professor cadastra uma mensagem canônica, equivalências aceitas, uma substituição um-para-um, dois ou mais documentos de pista com correspondências parciais e de uma a três dicas progressivas. A prévia do editor mostra o texto cifrado gerado pela chave e uma visualização completa como aluno, com o envio de respostas desativado; a configuração rejeita símbolos/letras duplicados, pistas contraditórias, chave incompleta, dicas fora do limite e evidências que revelem a chave inteira. A configuração se aplica à versão-base e às variantes individuais.

O aluno abre o documento interceptado, consulta pistas, incorpora as correspondências à sua hipótese e visualiza uma prévia parcialmente decodificada. A mensagem e os símbolos são públicos; a chave, a resposta e as dicas ainda não liberadas permanecem no servidor. Um rascunho local mantém as associações e a resposta digitada durante uma reconexão no mesmo dispositivo. Respostas incorretas preservam o rascunho e não revelam a solução; acertos usam a correção e o desbloqueio de evidência já existentes. O professor libera uma dica por vez; o evento registra o nível liberado e `hint_revealed_at` mantém a regra de XP provisório sem bônus de resposta sem dica. A tela do aluno não exibe XP provisório.

Esta implementação não requer migration: o conteúdo cifrado e as pistas ficam nos payloads JSONB existentes, a alocação continua usando `gameflows_variant_assignments` e os níveis de dica são registrados em `gameflows_session_events`. A experiência é estilizada como estação DCE de investigação com estética de arquivo/terminal dos anos 80, controles por teclado, estados legíveis e layout responsivo. O código Gate 04 foi incluído no merge commit `d514593` junto ao redesign Retro Detective Club.

## Revisão e publicação de resultados

1. Durante a sessão, o servidor registra XP provisório. As rotas e os componentes de aluno não recebem XP provisório, pontos por gate, posição ou XP de colegas. Respostas de tentativa também removem XP do payload de retorno.
2. Ao concluir ou encerrar uma sessão, seu estado de resultado passa a `awaiting_review`. Respostas abertas pendentes precisam ser revisadas antes da publicação.
3. Professores autorizados consultam respostas, variantes, correções automáticas e XP provisório. Ajustes no total exigem justificativa e registram pontuação anterior, nova pontuação, autor e data. Revisões de veredito guardam autor, data, devolutiva e XP concedido.
4. `POST .../results/publish` bloqueia a sessão em uma transação, confere pendências, persiste snapshots e atualiza o estado. A chave por sessão/aluno e o bloqueio da sessão tornam a publicação idempotente e evitam dupla contagem.
5. Ranking, histórico e perfil de resultado do aluno leem somente snapshots publicados. Dados antigos concluídos/encerrados passam para revisão na migration 024; não são publicados automaticamente.

Após publicação, a política é não editar silenciosamente o resultado. Um professor autorizado pode reabrir uma correção com justificativa. A versão publicada continua visível até a nova publicação; a revisão e a justificativa ficam auditadas. A republicação cria uma nova versão imutável em `gameflows_result_publications` e atualiza o snapshot atual em uma transação. São aceitas até 99 versões por sessão.

## Redesign Retro Detective Club

O GameFlows usa um layout próprio, mas continua dentro da mesma autenticação, domínio, regras de turma e APIs. A navegação oferece retorno ao Edu Café Flow. A paleta de papel, grafite, azul-petróleo, verde de terminal e ferrugem substitui o tratamento neon; títulos serifados convivem com textos legíveis e etiquetas monoespaçadas. A home mostra um conjunto por vez — casos, histórico ou resultados publicados — e organiza operações docentes em abas de casos e sessões.

Arquivos de aluno aparecem como fichas/disquetes em uma lista compacta. A sala de espera usa um terminal de status; no desafio, uma faixa contextual identifica a cena e o desafio recebe o foco. O dossiê sai da coluna permanente e abre em diálogo nativo com retorno de foco e fechamento por Escape. A estação de cifra existente foi adaptada à paleta retrô. Estados de foco, navegação por teclado, controles de reordenação, layout responsivo e `prefers-reduced-motion` permanecem cobertos.

## Mecânica Café Plus

O professor pode liberar uma pista bônus por gate para a turma inteira ou para um participante. O servidor confere sessão, gate, participante e pista da variante persistida antes de criar o evento. A variante correspondente é escolhida pela atribuição existente; a pista fica no payload privado. O aluno recebe somente o estado de liberação até reivindicar a pista, e só então a API de leitura fornece o texto. O evento de consumo é idempotente e ligado ao aluno/gate, então uma reconexão mantém o acesso já reivindicado. O painel docente mostra liberações e nomes de quem consumiu.

Sem migration: para compatibilidade com a constraint atual de eventos, liberações e consumos usam `gameflows_session_events.event_type='announcement'` com detalhes `feature='cafe_plus'` e `action='released'|'claimed'`. Dicas progressivas existentes continuam em `hint_released`. Café Plus não altera XP, `hint_revealed_at`, ranking nem o fluxo de revisão. A animação é curta, pulável, não depende de áudio e reduz movimento quando o sistema solicita.

As mecânicas atuais não têm schema para hotspots coordenados, quadro visual de conexões ou grafo de interrogatório ramificado. Esses itens continuam pendentes; não foram simulados com animações sem lógica.

## Migration 024 (contexto histórico)

`db/migrations/024_gameflows_variants_and_review.sql` é aditiva. Acrescenta variantes e atribuições, estados/versionamento de resultados, snapshots publicados, histórico de ajustes/revisões, constraints e índices. O relatório histórico do usuário informou que foi aplicada e verificada. Esta revisão não reexecutou 024 nem aplicou outra migration.

O relatório histórico citou 2 sessões concluídas, 3 participantes e 51 tentativas no preflight, sem sessão ativa; a backfill teria marcado as 2 sessões como `awaiting_review`, versão 0. Não foi feita nova leitura ou alteração desses dados nesta revisão.

## Testes

`tests/gameflows-policy.test.mjs` cobre caso demonstrativo, schemas, equivalências explícitas, distinção entre conceitos, normalização, matching livre sem duplicação, correção parcial, equivalência de dificuldade, fragmentos, transições de estado, geração da chave de cifra, pistas parciais/contraditórias e payload público sem a chave.

Verificações executadas nesta revisão: `npm test` (45 testes aprovados), `npm run typecheck`, `git diff --check` e build Next de produção com `METALAB_DESKTOP_BUILD=1` em uma pasta de saída isolada. A primeira tentativa restrita recebeu `EPERM` ao criar arquivos; a repetição autorizada para o workspace compilou, gerou as páginas e incluiu `/api/student/gameflows/sessions/[sessionId]/cafe-plus`. `next-env.d.ts` e `tsconfig.json` foram restaurados byte a byte após o build. O fluxo integrado de sessão aluno/professor, a reconexão em uma base real de teste e a concorrência ainda não foram exercitados contra um PostgreSQL de teste confirmado; nenhum resultado de integração é declarado. Não foi feita leitura/escrita em banco de produção nesta revisão.

## Pendências e limites

- Homologar a experiência com contas autorizadas, incluindo sala ativa, reconexão, gates coletivos, revisão de veredito, ajuste, publicação e republicação.
- Os gates atuais já oferecem leitura de evidências, escolhas de interrogatório, investigação de phishing, reconstrução de linha do tempo e colaboração coletiva. Hotspots coordenados, quadro visual de conexões e interrogatório ramificado exigem novos modelos e controles de editor; seguem como evolução pendente, sem protótipos visuais que aparentem validar esses fluxos.
- Revisar e publicar pelo painel docente os resultados das duas sessões concluídas que a migration colocou em `awaiting_review`.
