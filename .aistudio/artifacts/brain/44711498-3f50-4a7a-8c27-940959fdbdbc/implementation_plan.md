# Plano Consolidado (Revisado) — Evolução da Mesa Online, Custos, Governança e Backlog do Yuki

Este documento consolida o planejamento completo (ainda **não implementado**) para a Mesa Online, controle de custos, privacidade, correções pendentes de MSG/mobile/P2P e polimento final do Yuki, já atualizado com todas as suas observações. **Nenhuma alteração foi feita no aplicativo até o momento.**

---

### Revisão do Usuário e Decisões Críticas

> [!IMPORTANT]
> **Premissa financeira realista:** O planejamento se baseia primeiro na cota gratuita (**20 mil escritas**, **50 mil leituras** e **20 mil exclusões por dia**). Eventuais créditos promocionais de teste da nuvem (**US$ 300 por 90 dias**) **não** são tratados como verba líquida do Yuki, e a ativação de cobrança sob demanda pode exigir pré-pagamento (~R$ 200). Tudo é desenhado para exigir o **mínimo de acompanhamento diário** do desenvolvedor.

> [!NOTE]
> **Regras visuais estritas:** Toda interface nova segue o visual calmo e tátil já existente no Yuki — **sem outlines desnecessárias, sem emojis e sem neon**. O "Impulso de Mesa" e recursos pagos aparecem de forma **discreta**, como opções comuns dentro do tema, **sem clima de anúncio ou tentativa de forçar compra**.

> [!WARNING]
> **Regra de ouro sobre cota compartilhada no plano grátis:** Enquanto o projeto estiver no plano gratuito, um **Passe Cortesia / QA** (que ignora avisos e bloqueios para medir consumo real) compartilha a mesma cota diária com todas as outras mesas. A mitigação inicial prevista é um **acordo de agenda** (grupos de teste em dias separados, sem ninguém jogar no mesmo dia) até uma eventual migração para cobrança sob demanda.

- **Decisão atualizada — Visibilidade do Mestre:** O **Mestre pode ver o consumo da própria mesa por jogador** (especialmente quando está gerenciando ou pagando o benefício), para conversar com o grupo e equilibrar o uso. Fora daquela mesa, nenhum jogador vê consumo de outra pessoa e o Mestre não vê dados de outras mesas.
- **Decisão atualizada — Múltiplas sessões salvas:** O navegador do Mestre pode guardar **mais de uma sessão/mesa localmente**, mas **sem reconectar todas sozinho**; cada sessão fica salva para o Mestre escolher qual retomar. Apenas a sessão **ativamente aberta** tenta reconectar em queda de rede ou F5.
- **Decisão atualizada — Avisos discretos (sem expor "bot"):** O usuário nunca vê nomes como "Sentinela" nem ilustrações de bot — apenas avisos limpos e diretos do sistema.
- **Decisão atualizada — Economia Preventiva mais firme:** Ao cruzar o segundo nível de aviso (para contas sem passe vigente), **bloqueia completamente áudio (incluindo gravar novo áudio), imagens, GIFs, arquivos pesados e downloads novos de música**, mantendo texto, rolagens de dados e fichas funcionando normalmente.
- **Decisão atualizada — Calibração e Edge Drift:**
  - Coleta válida **somente na Mesa Online** (P2P não gera custo de servidor).
  - Se o usuário estiver sem internet ao encerrar a sessão, o resumo fica aguardando localmente e tenta enviar ao reconectar, com **progresso discreto não bloqueante** ("Enviando resumo — evite fechar o app").
  - Pedido de recalibração não dispara por uma pequena variação isolada: só aparece após **uma sequência de sessões fora da média** (ex.: 3 seguidas), **ou** ao final de uma única sessão se o desvio for **extremo**.
- **Decisão em aberto (com padrão recomendado):** Limiares iniciais de alerta em **70% (aviso leve)** e **85% (economia preventiva)**; estabilização da calibração em **6 sessões com variação menor que 15%**; desvio extremo acima de **40%**.

---

## 1. Mini-Glossário em Linguagem Simples (para Consulta Rápida)

Para facilitar a leitura deste plano e das futuras otimizações (e que depois também fará parte da **Documentação do App**):

- **Leitura (`read`):** cada vez que o app **busca** uma informação salva na nuvem (por exemplo: abrir uma lista de salas, carregar mensagens antigas ou consultar uma conta). No plano grátis há **50 mil leituras por dia**.
- **Escrita (`write`):** cada vez que o app **salva ou altera** uma informação na nuvem (por exemplo: criar sala, enviar mensagem, salvar um pedaço de áudio/imagem, atualizar ficha). É o recurso mais apertado do plano grátis (**20 mil escritas por dia**).
- **Exclusão (`delete`):** cada vez que o app **apaga** um dado salvo na nuvem (por exemplo: limpar mídia temporária quando uma mesa é encerrada). Limite grátis de **20 mil por dia**.
- **Pacote:** cada ação/evento enviado durante a mesa (como uma fala no chat, rolagem ou comando de música). Dependendo do tamanho (áudio, imagem), um único envio pode virar várias escritas e leituras.
- **Checagem na nuvem sem desperdiçar:** consultar o banco toda hora (ou a cada recarregamento ocioso da página) gasta leituras sem o usuário estar jogando. Por isso o app **salva em memória local** o resultado já obtido e só revalida no servidor quando há uma ação real de escrita/mudança.
- **Anônimo vs. Vinculado à conta:**
  - *Anônimo de verdade* é quando o registro enviado ao banco contém **apenas números técnicos** (ex.: duração, quantidade de jogadores, total de pacotes e bytes), **sem** `uid`, e-mail, nome da sala ou conteúdo de chat — não dá para saber de quem veio.
  - *Vinculado à conta* é quando precisa ligar o dado à conta ou à sessão específica (por exemplo, para controle de gastos em R$ de um **Impulso de Mesa**, histórico de **Financeiro/Billing** ou teste controlado de QA).
  - **Neste plano:** os registros usados para **média global de calibração** são tratados como **anônimos** (só métricas numéricas sem identidade). Já os registros de **consumo/billing de uma sessão paga ou QA** ficam **explicitamente rotulados como vinculados à conta/sessão**, para não prometer anonimato onde não existe.

---

## 2. Visão Geral e Conceito Central

### O que já existe (base pronta)
O Yuki já possui transferência temporária de mídia em blocos na Mesa Online, otimização de latência do Musga (envio em lote, download paralelo, faixas separadas de pacotes, calibração de relógio, pré-carregamento em segundo plano e cache local), ocultação do autor em mensagens encaminhadas, base de convites/aprovação de contas e exibição do próprio consumo diário de pacotes.

### O que este plano entrega (pendente)
1. **Resiliência e Economia sem babá:** fim do travamento infinito com botão de cancelar e timeout, detecção clara de cota esgotada com atalho para Mesa Local/P2P, atualização em tempo real ao aprovar acesso de alguém, otimização de checagens na nuvem e bloqueio seletivo de mídia/áudio quando o consumo sobe.
2. **Continuidade, Múltiplas Sessões e Lobby:** histórico local de múltiplas mesas no navegador do Mestre (sem reconectar todas sozinho), auto-reconexão da sessão ativa, **visualização de ping/latência**, QR Code renovável e painel do Mestre com moderação e consumo da própria mesa.
3. **Níveis, Passes e Segurança Extra do Dev:** hierarquia (`dev`, `premium`, `approved`, `pending`, `blocked`), "Modo Potência Máxima" discreto e blindado contra F12, **Impulso de Mesa**, **Passe Cortesia / QA** (sem avisos/bloqueios para testes controlados), expiração automática por data e camada extra de segurança futura para proteger ações sensíveis da conta do Dev.
4. **Financeiro / Consumo (Billing) e Exportação:** aba própria mostrando gasto **em reais (R$)** — separando claramente o que caiu na cota gratuita (**R$ 0,00**) do que representa custo real/equivalente — tanto para o Dev (todas as sessões, incluindo **tabela de sobras**: valor pago menos custo real) quanto para o usuário/Mestre (o próprio uso/saldo), com opção de **exportar dados** (CSV/JSON).
5. **Avisos Discretos e Calibração Offline-Safe:** sistema determinístico (sem IA e sem cara de bot) + coleta opcional *opt-in* apenas para Mesa Online, com envio único, fila offline não bloqueante, estabilização local e *Edge Drift* por sequência ou desvio extremo.
6. **Correções de Backlog (MSG, Mobile e P2P):** correção de edição numérica de atributos no celular, wallpaper privado/funcionando ao assumir conta no MSG, mensagens sumindo no mesmo chat e diagnóstico/resiliência do P2P.
7. **Polimento Final (Juice) e Documentação do App:** animações/feedback tátil nos estados de carregamento (com influência de game dev, porém sóbrio e limpo) e uma área completa de **Documentação do App** (incluindo boas práticas, glossário, P2P vs. Online e privacidade).

---

## 3. Experiência do Usuário e Design Visual

### Fluxos principais

**Fluxo A — Criação segura de mesa e Modo Potência Máxima discreto**
1. O Mestre define nome, limite de vagas, privacidade (listada ou privada por código/QR), vínculo opcional de campanha e vê a opção **"Modo Potência Máxima"** apresentada de forma discreta dentro do tema do app (sem brilho, banner ou destaque promocional). Se a conta não tiver passe/nível liberado, a opção permanece bloqueada com explicação simples ao tocar.
2. Ao confirmar, a operação tem **timeout** e botão explícito **"Cancelar"**. (A versão funcional básica entra já na Fase 1; o *juice* visual de carregamento fica para a Fase 7.)
3. Em caso de cota diária esgotada, exibe aviso direto com botão **"Tentar novamente"** e atalho **"Abrir Mesa Local (P2P)"**.

**Fluxo B — Múltiplas sessões salvas, reconexão e ping**
1. O Mestre pode manter **mais de uma mesa salva localmente** no navegador. Ao abrir o app, nenhuma é reconectada sozinha: elas aparecem numa lista limpa para o Mestre escolher qual retomar.
2. Quando uma sessão está **ativamente aberta**, quedas rápidas de rede ou F5 disparam reconexão suave mantendo jogadores e histórico.
3. Cada participante exibe estado (*Online*, *Instável*, *Offline*) junto com **indicador de ping/latência** (ex.: `48 ms`), ajudando a saber rapidamente se o travamento é internet local.
4. O cartão de convite/QR mostra contador de expiração e permite **renovar o código na mesma sala**, sem recriar a mesa.

**Fluxo C — Painel da Sala (Mestre) e moderação**
- Exibe vagas ocupadas, status + ping, ficha atrelada, controle para trancar novas entradas, ações de **moderação** (silenciar, expulsar, banir temporariamente) e encerramento limpo que apaga mídias temporárias.
- Exibe também o **consumo estimado da própria mesa por jogador**, permitindo ao Mestre (especialmente se estiver custeando o Impulso de Mesa) equilibrar o uso com o grupo.

**Fluxo D — Avisos do Sistema e Economia Preventiva**
- Sem nome de bot nem ilustração de personagem: apenas avisos claros do sistema.
- **Primeiro nível de aviso (ex.: 70%):** recomenda moderar arquivos ou usar Mesa Local/P2P se a sessão for longa.
- **Segundo nível / Economia Preventiva (ex.: 85%, apenas para quem não tem passe vigente):** bloqueia **completamente envio e gravação de áudio, imagens, GIFs, arquivos pesados e downloads novos de música**, mantendo texto, dados e fichas funcionando normalmente.

**Fluxo E — Passe de Sessão, Passe Cortesia/QA e Calibração Ética**
1. Para um **Impulso de Mesa** (pago manualmente fora do app) ou **Passe Cortesia / QA** (liberado pelo Dev sem custo para testes controlados), o servidor ignora avisos e bloqueios gratuitos dentro do teto de jogadores e da data limite configurada.
2. Antes de usar calibração na **Mesa Online**, um aviso pede permissão opcional (*opt-in*), deixando transparente:
   - O que é **anônimo** (métricas numéricas globais para média de preço) vs. o que é **vinculado à conta** (controle de billing/QA da sessão), detalhado no botão **"Ver mais"**.
   - Que o uso pode tornar a estimativa futura mais barata **ou** mais cara.
   - Quem recusar segue usando normalmente com preço estimado com margem de segurança maior.
3. **Sem internet no encerramento:** o app guarda o resumo pendente no dispositivo e avisa que tentará enviar ao reconectar. Quando a conexão volta, mostra apenas um **indicador discreto de progresso sem travar o app** (*"Sincronizando resumo de uso — evite fechar até concluir"*).
4. **Estabilização local e Edge Drift:** após ~6 sessões consistentes, passa a operar só no dispositivo. Só volta a perguntar se quer reenviar para recalibrar caso ocorram **várias sessões seguidas fora da média** ou **um desvio extremo em uma única sessão**.
5. Na área **"Dados de Uso e Calibração"** do perfil, o usuário acompanha o que foi registrado localmente e pode apagar os dados locais quando quiser.

**Fluxo F — Painel do Dev, Financeiro (Billing) e Exportação**
- **Visão Geral:** consumo diário global vs. teto gratuito, alertas ativos, salas abertas com encerramento remoto e **aprovação de acesso que reflete em tempo real** para a pessoa liberada.
- **Contas e Passes:** filtros por nível, renovação em 1 clique (`+24h`, `+48h`, `+30d`, `+60d`, `Cortesia / QA`, `Personalizado / Permanente`) e teto de vagas.
- **Aba Financeiro (Billing):**
  - Visão do Dev: **custo estimado em R$** por sessão e por conta (separado da cota gratuita para nunca confundir), campo para registrar **valor pago**, cálculo automático do **saldo restante (sobra em R$)** numa tabela organizada, além de **botão de exportar** (CSV/JSON).
  - Visão do usuário/Mestre: exibe apenas o **próprio** gasto estimado em R$ e eventual saldo restante do passe pago.
- **Calculadora de Custos (Dev):** sliders de jogadores, duração e uso de mídia → custo estimado USD/BRL, margem de segurança e comparação com os dados calibrados (com exportação opcional).
- **Segurança Extra (futura):** proteção secundária opcional (ex.: PIN/confirmação extra) para ações sensíveis de dinheiro/passes/exclusões e registro de alterações feitas no painel, além da proteção padrão da conta Google (2FA).

**Fluxo G — Documentação do App (fase final)**
- Área própria organizada por seções: *Boas Práticas*, *Glossário (Leitura, Escrita, Exclusão, Pacotes)*, *Mesa Local (P2P) vs. Mesa Online*, *Privacidade e Dados (Anônimo vs. Vinculado)* e *Como funcionam Passes e Financeiro*.

### Identidade visual e feedback
- Visual escuro calmo e tátil do Yuki; **zero neon, zero emojis na UI, zero outlines desnecessárias**.
- Botões de recurso pago têm o mesmo peso visual calmo de outros controles importantes — sem aspecto de vitrine ou propaganda.
- Estados obrigatórios: carregamento com cancelamento e timeout, erro claro com rota P2P, indicador discreto de ping, indicador discreto de envio pendente não bloqueante.
- *Juice* visual (animações sutis e táteis inspiradas em game dev nos estados de loading e transição) entra apenas na **fase final**, depois de toda a lógica estabilizada.

---

## 4. Decisões de Produto e Trade-Offs

- **Checagens mínimas na nuvem**
  - *Abordagem escolhida:* Carregar permissões e validade do passe uma única vez na sessão e manter contagem regressiva/estado localmente; evitar consultas repetidas em abas paradas ou reloads ociosos; minimizar leituras cruzadas dentro das regras do servidor usando campos diretos na sala/conta quando seguro.
  - *Motivo:* Impede o app de gastar leituras de graça só por estar aberto.

- **Mestre vendo consumo da própria mesa**
  - *Abordagem escolhida:* Liberar a visualização do consumo relativo/da sessão apenas para o Mestre daquela mesa e para o Dev.
  - *Motivo:* Dá transparência justa para quem gerencia ou financia a sessão sem expor dados fora da mesa.

- **Tabela de sobras e custo em R$ (Billing manual, sem gateway)**
  - *Abordagem escolhida:* Cálculo estimado automático em R$ separado da cota gratuita + registro manual do valor recebido + cálculo automático de sobra/saldo em uma aba dedicada com exportação.
  - *Motivo:* Resolve o problema de não saber quanto sobrou de cada pagamento sem precisar montar infraestrutura complexa de pagamento automático.

- **Passe Cortesia / QA com agenda acordada**
  - *Abordagem escolhida:* Permitir liberar passe temporário sem pagamento para medir consumo real, aceitando o acordo manual de não rodar outras mesas no mesmo dia enquanto estiver no plano grátis.
  - *Motivo:* Permite coletar dados honestos cedo sem precisar pagar pré-pagamento na nuvem imediatamente.

- **Separar "Anônimo" de "Vinculado à Conta"**
  - *Abordagem escolhida:* Nunca chamar de "anônimo" aquilo que carrega identificador de conta; métricas de média global vão sem identidade, enquanto registros de billing/QA assumem explicitamente o vínculo com conta/sessão.
  - *Motivo:* Coerência e confiança real com o usuário.

- **Atrasar o *Juice* e a *Documentação do App* para o fim**
  - *Abordagem escolhida:* Fechar primeiro estabilidade, custos, Mesa e correções de backlog; só depois polir animações de loading e escrever a documentação dentro do app.
  - *Motivo:* Evita retrabalho visual em telas que ainda podem mudar durante a implementação.

---

## 5. Arquitetura Técnica e Estratégia de Dados *(Referência)*

### Diagrama geral do sistema

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          DISPOSITIVO DO USUÁRIO                         │
│                                                                         │
│  ┌──────────────────┐   ┌───────────────────┐   ┌────────────────────┐  │
│  │  Mesa & Lobby    │   │  Regras Locais    │   │  Calibrador Local  │  │
│  │  (P2P / Online)  │   │  de Consumo       │   │  (Só Mesa Online)  │  │
│  │                  │   │                   │   │                    │  │
│  │ • Multi-sessões  │   │ • Aviso leve 70%  │   │ • Opt-in claro     │  │
│  │   (sem auto-join)│   │ • Economia 85%:   │   │ • Fila offline     │  │
│  │ • Ping/Latência  │   │   bloqueia áudio/ │   │   não bloqueante   │  │
│  │ • QR renovável   │   │   img/GIF/grava   │   │ • Edge Drift       │  │
│  │ • Cancel/Timeout │   │ • Texto/dados ok  │   │   (seq. / extremo) │  │
│  └────────┬─────────┘   └─────────┬─────────┘   └─────────┬──────────┘  │
│           │                       │                       │             │
│  ┌────────▼───────────────────────▼───────────────────────▼──────────┐  │
│  │        Camada de Transporte, Cache Local & Reconexão Ativa        │  │
│  │  • Sem polling ocioso (economiza leituras)  • Debounce & lotes    │  │
│  │  • Intercepta cota esgotada -> P2P          • Ping periódico leve │  │
│  └────────────────────────────────┬──────────────────────────────────┘  │
└───────────────────────────────────┼─────────────────────────────────────┘
                                    │
         ┌──────────────────────────┴──────────────────────────┐
         │              CAMADA DE SERVIDOR E REGRAS            │
         │                                                     │
         │  • Validação anti-F12 enxuta (menos leituras)       │
         │  • Expiração automática (premiumUntil / boostUntil) │
         │  • Passe Cortesia / QA (ignora bloqueio gratuito)   │
         │  • Atualização em tempo real na aprovação de conta  │
         │  • Consumo por sala (visível ao Mestre) e global    │
         │  • Ledger de Billing (R$ pago − custo est. = sobra) │
         │  • Resumos anônimos de calibração (1 envio/sessão)  │
         └──────────────────────────┬──────────────────────────┘
                                    │
         ┌──────────────────────────▼──────────────────────────┐
         │     PAINEL DO DEV (+ Segurança Extra Futura)        │
         │  • Contas / Passes 1 clique  • Salas órfãs          │
         │  • Aba Financeiro (Billing)  • Calculadora + Export │
         └─────────────────────────────────────────────────────┘
```

### Fluxo da calibração offline-safe e *Edge Drift*

```text
  [Fim de Sessão Online]
           │
           ▼
    Consentiu calibração?
      ├── NÃO ──► Não envia nada (usa margem maior na estimativa)
      └── SIM ──► Estabilizado em modo local (~6 sessões)?
                     ├── NÃO ──► Tenta enviar resumo anônimo
                     └── SIM ──► Desvio moderado por várias sessões
                                 OU desvio extremo nesta sessão?
                                    ├── NÃO ──► Fica só local
                                    └── SIM ──► Pergunta se autoriza enviar
                                                │
                                                ▼
                                        Tem internet agora?
                                          ├── SIM ──► Envio único com progresso
                                          │           discreto não bloqueante
                                          └── NÃO ──► Salva pendente local e
                                                      tenta ao reconectar
```

### Modelo de dados (em termos simples)
- **Perfil de Conta:** nível (`dev`, `premium`, `approved`, `pending`, `blocked`), validade do passe (`premiumUntil`), indicação se é **Cortesia/QA**, teto de vagas e contador diário.
- **Sala (Mesa Online):** estado ativo/trancado, vagas, modo econômico vs. potência máxima, código/validade do QR, dados do *Impulso de Mesa* (`boostUntil`, `boostMaxMembers`) e resumo de consumo por participante daquela mesa (visível ao Mestre).
- **Participante da Sala:** status de conexão, **ping/latência**, ficha atrelada e flags de **moderação** (silenciado, expulso ou banido temporariamente).
- **Registro Financeiro / Billing (vinculado à conta/sessão):** data, referência da sessão/passe, **flag cota gratuita vs. custo pago**, custo estimado em R$, valor recebido em R$ e sobra calculada (exportável em CSV/JSON).
- **Resumo de Calibração (anônimo, sem identidade):** duração, nº de jogadores, pacotes por tipo e bytes aproximados.
- **Memória Local do Dispositivo:** lista de **múltiplas sessões salvas** do Mestre (sem reconectar todas sozinho), cache de permissões para evitar leituras repetidas, fila offline de calibração e histórico transparente do usuário.

### Mapeamento de correções de backlog incluídas no plano
- **Aprovação de acesso em tempo real:** escuta pontual da própria conta apenas enquanto estiver no estado *pendente*, atualizando a tela automaticamente assim que o Dev aprovar (sem desperdiçar leituras depois de aprovado).
- **Atributos / campos numéricos no mobile:** permitir limpar totalmente o campo durante a digitação (separando estado de texto em edição do valor numérico salvo), gravando o número validado ao concluir/sair do foco.
- **Wallpaper no MSG (privado + assumir conta):** garantir que o papel de parede fique vinculado ao par *(usuário/identidade assumida + conversa)* em vez de vazar como configuração global do chat, e corrigir a permissão/chave de escrita ao assumir outra conta.
- **Mensagens sumindo no mesmo chat no MSG:** auditar e corrigir concorrência/mesclagem de listas locais vs. recebidas, deduplicação por ID estável e persistência para que nenhuma mensagem desapareça ao atualizar ou alternar de conversa.
- **P2P demorando para responder:** ajustar timeout, feedback claro de causa (firewall/Wi-Fi isolado), opção de renovar convite rapidamente e transição limpa para a Mesa Online sem travamentos.

### Roadmap de Implementação em Fases

| Fase | Foco Principal | Entregáveis-Chave |
| :--- | :--- | :--- |
| **Fase 1** | **Resiliência, Economia & Aprovação em Tempo Real** | Botão "Cancelar" e timeout (funcional, sem *juice* ainda); interceptação de cota esgotada com atalho P2P; otimização de leituras/checagens em cache; bloqueio total de áudio (e gravação), imagem, GIF e downloads novos no modo de economia preventiva; aprovação de acesso refletindo em tempo real. |
| **Fase 2** | **Múltiplas Sessões, Reconexão, Ping & QR** | Salvar múltiplas sessões localmente (sem auto-reconexão em massa); auto-reconexão apenas da sessão ativa; visualização de **ping/latência**; QR Code/código com timer e renovação na mesma sala. |
| **Fase 3** | **Lobby Avançado do Mestre** | Criação configurável (slots, privacidade, campanha); status em tempo real, trancar entradas, moderação (silenciar, expulsar, banir temporário), encerramento limpo com purga de mídia e **visão do consumo da própria mesa por jogador**. |
| **Fase 4** | **Níveis, Passes, Financeiro (Billing) & Painel Dev** | Hierarquia real e validação anti-F12 otimizada; **Modo Potência Máxima** discreto; **Impulso de Mesa** e **Passe Cortesia / QA** com expiração automática; painel Dev com salas órfãs; aba **Financeiro (Billing)** em R$ (separando cota grátis, tabela de sobras e **exportação CSV/JSON**); arquitetura para segurança extra futura do Dev. |
| **Fase 5** | **Avisos Discretos, Calibração Offline-Safe & Calculadora** | Avisos do sistema (sem expor "bot"); *opt-in* claro diferenciando anônimo vs. vinculado; envio único na Mesa Online com fila offline e progresso discreto não bloqueante; estabilização local + *Edge Drift* (sequência ou desvio extremo); visor de dados com botão limpar; Calculadora de Custos do Dev. |
| **Fase 6** | **Backlog de Estabilidade (MSG, Mobile & P2P)** | Correção de edição de atributos numéricos no mobile; wallpaper privado e funcionando ao assumir conta no MSG; correção de mensagens sumindo no mesmo chat; melhorias de diagnóstico/fallback no P2P. |
| **Fase 7** | **Polimento Final (*Juice*) & Documentação do App** | *Juice* visual sóbrio nos carregamentos e transições (influência game dev, sem neon, sem emojis e sem outlines extras) + **Documentação do App** (Boas Práticas, Glossário de leitura/escrita/exclusão, P2P vs. Online, Privacidade e Passes). |
