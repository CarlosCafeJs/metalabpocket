# GameFlows DCE 3.0 — Design system

## Identidade

O GameFlows é a Divisão de Casos Especiais do Edu Café Flow. A direção NeoBrutalist Arcade combina papel editorial, geometria modular, contornos escuros e detalhes de arcade usados com moderação. O fundo creme e o texto escuro sustentam a leitura; verde-limão sinaliza a ação principal; lavanda identifica investigação; amarelo marca evidência e destaque. Rosa, azul, laranja, vermelho e verde ficam reservados a situações específicas.

O módulo usa um layout próprio dentro da aplicação autenticada. A entrada do aluno remove a navegação administrativa e apresenta o arquivo de casos. A área docente recebe uma moldura própria para operações e edição. Ambos mantêm domínio, sessão autenticada e serviços existentes.

## Tokens

Os tokens estão definidos em `src/app/gameflows-neobrutalist.css` como variáveis `--gf3-*`.

| Grupo | Tokens | Uso |
| --- | --- | --- |
| Superfícies | `--gf3-canvas: #F5F2E9`, `--gf3-paper: #FFFEFA` | Fundo e documento |
| Contraste | `--gf3-ink: #151515`, `--gf3-muted: #62615C` | Texto, contorno e informação auxiliar |
| Ação | `--gf3-lime: #D4FF3F` | Ação principal e estado preparado |
| Investigação | `--gf3-lavender: #A78BFA` | Caso selecionado e conteúdo investigativo |
| Destaques | `--gf3-yellow: #FFD84D`, `--gf3-pink: #FF70B5`, `--gf3-blue: #6595FF`, `--gf3-orange: #FF914D` | Evidência, momento especial, informação e atenção |
| Estado | `--gf3-red: #FF5757`, `--gf3-green: #52DC91`, `--gf3-muted-surface: #D9D7CF` | Erro, sucesso/conexão e estado neutro |

Cada composição usa uma cor dominante e, normalmente, no máximo duas cores de destaque. Cores semânticas podem aparecer quando o estado exigir.

## Tipografia

- Display: `Arial Black`, com fallback para Arial e sans-serif do sistema.
- Interface: Inter/Space Grotesk se já estiverem disponíveis no sistema, com fallback para Arial.
- Detalhes de arcade: fonte monoespaçada local em etiquetas curtas, números de arquivo e índices.
- Texto de leitura, instruções e formulários não usa fonte pixelada.

As famílias são locais e não introduzem chamadas externas nem dependências. Títulos usam pesos fortes e espaçamento compacto; instruções ficam entre 11 e 14 px e mantêm altura de linha confortável.

## Geometria e profundidade

- Escala de espaçamento: múltiplos de 4 px, priorizando 8, 12, 16, 24, 32 e 48 px.
- Contornos: 1 px para separadores e 2–3 px em controles e superfícies focais.
- Cantos quadrados como padrão; arredondamento reservado a elementos circulares.
- Sombras sólidas sem desfoque: 2, 4 ou 6 px deslocados. Sombras maiores ficam nos destaques e botões acionáveis.
- Botões respondem em até 120 ms: deslocam-se na direção da sombra no hover e comprimem a sombra ao pressionar.

## Layouts e componentes

- `AppShell` mantém autenticação e sessão do aluno, mas renderiza cabeçalho contextual e área ampla no modo GameFlows.
- `GameFlowsRetroFrame` fornece a moldura independente da área docente.
- `StudentGameFlows` organiza arquivo ativo, filtro de estado, leitura do dossiê, histórico publicado e quadro de investigadores.
- `GameFlowPlay` mantém o desafio como área principal e reúne progresso, roteiro do gate e evidências no dossiê contextual.
- `GameFlowCipherStation` preserva a mecânica real da variante e distribui documento, pistas, chave e envio em colunas adaptáveis.
- `CafePlusMachine` aparece somente após autorização do professor e usa a pista real entregue pelo servidor.
- `GameFlowTeacher` organiza a central de operações, o roster, os controles da sessão, a revisão e o editor em três etapas: dossiê, gates/variantes e revisão/salvamento.

Controles reutilizados mantêm elementos HTML nativos quando úteis: `details`/`summary` para abrir o dossiê e configurar gates, botões para ações e `dialog` para a pasta durante a partida. O movimento de eventos na linha do tempo continua disponível por botões de subir/descer, sem depender de arrastar.

## Responsividade

- Desktop: arquivo editorial em duas áreas, desafio com largura principal e caixa de ferramentas contextual, roster docente ao lado dos controles da operação.
- Tablet: redução da área decorativa e reorganização do painel docente.
- Mobile: colunas viram uma coluna; cabeçalhos ficam compactos; filtros e alvos mantêm área de toque; as ferramentas do caso aparecem antes do desafio; listas viram registros empilhados.
- Nenhuma interação funcional depende de hover ou de largura fixa.

## Acessibilidade e movimento

- Navegação por teclado, estados de foco de 3 px e rótulos de entrada explícitos.
- Estado e conexão incluem texto, não apenas cor.
- Respostas de texto aceitam colar conteúdo, o que melhora compatibilidade com tecnologia assistiva; bloqueios no navegador não seriam uma proteção de segurança.
- Redução de movimento via `prefers-reduced-motion`; não há áudio automático, flashes ou animações longas.
- O dossiê nativo fecha com Escape e devolve foco ao botão que o abriu.

## Limites do sistema visual

Não são simulados hotspots coordenados, grafo visual de conexões nem interrogatório ramificado; essas mecânicas não fazem parte dos contratos atuais de gate/editor. O redesign mantém as mecânicas implementadas e deixa novas mecânicas para uma evolução funcional separada.
