# Plano do Novo Criador Dinâmico de Sistemas (Schema v2)

Este plano reestrutura o criador de sistemas customizados do Yuki para suportar RPGs complexos com liberdade total de abas, seções, tipos de blocos, rolagem integrada e regras condicionais dinâmicas. A arquitetura introduz um editor híbrido (construtor visual + JSON validado), prévia interativa em tempo real com modelos prontos e migração transparente de todos os sistemas e fichas v1 existentes.

---

## Revisão do Usuário e Decisões Críticas

**Decisões já confirmadas por você:**
1. **Estruturação da ficha:** Modo híbrido alternável entre construtor visual por abas/blocos e editor JSON avançado com validação em tempo real.
2. **Motor de fórmulas e regras:** Suporte completo a expressões numéricas, comparações, lógica booleana e regras condicionais (`if(...)`), além de visibilidade condicional e rolagem integrada na própria ficha.
3. **Apoio à criação:** Prévia interativa ao vivo dentro do editor + galeria de modelos prontos para iniciar sistemas complexos rapidamente.
4. **Retrocompatibilidade:** Preservação e conversão automática sem perda de dados para sistemas e personagens v1 já salvos no app.

**Pontos padrão adotados no plano (confira se concorda antes de prosseguir):**
- **Execução segura de fórmulas (F12 & Sandbox):** O motor de expressões usará analisador sintático próprio (AST) em JavaScript puro, sem `eval`, sem `new Function` e com proteção contra ciclos infinitos entre campos calculados — garantindo compatibilidade total com as regras de segurança e CSP do app.
- **Limites de sincronização online (Mesa P2P):** Personagens customizados continuam compatíveis com a compactação de pacotes P2P da Mesa; fórmulas e definições do sistema residem no schema do plugin para evitar tráfego redundante por pacote.

---

## 1. Visão Geral e Conceito Central

### Diagnóstico das limitações do criador atual (v1)
A análise da implementação vigente revelou seis gargalos que impedem a criação de sistemas mais complexos (como D&D 5e, Tormenta20, Ordem Paranormal, Vampiro/Blades ou Cyberpunk):
- **Abas engessadas:** Toda ficha customizada fica presa a exatamente 5 abas fixas (`Identidade`, `Atributos & Recursos`, `Perícias`, `Listas & Poderes`, `Notas`), sem permitir abas como *Combate*, *Grimório*, *Sanidade* ou *Cibernética*.
- **Configuração órfã:** Campos personalizados de texto existem na ficha, mas o editor atual não oferece interface para criá-los ou editá-los.
- **Blocos restritos:** Só existem atributos numéricos simples, barras `atual/máx`, perícias planas (cujo vínculo com atributo não participa de cálculo nenhum) e listas de 3 campos livres. Faltam contadores de bolinhas/relógios, seletores, tabelas tipadas com soma automática e valores derivados.
- **Fórmulas rasas:** O avaliador atual só substitui atributos + `NIVEL` com `+ - * / floor ceil`, sem condicionais, comparações, modificadores encadeados ou agregação de inventário.
- **Botão de rolagem desconectado:** Atributos, perícias e habilidades não rolam dados direto da ficha; rolagens dependem apenas de atalhos genéricos no modal de dados.
- **Criação "às cegas":** Não existe prévia em tempo real nem biblioteca de modelos além de um único template genérico.

### Conceito Central do Criador v2
Transformar o sistema customizado de uma lista fixa de arrays em uma **Árvore Declarativa de Abas → Seções → Blocos Tipados**, alimentada por um **Dicionário Unificado de Variáveis** e um **Motor Seguro de Expressões & Condições**. Qualquer bloco possui um identificador (`key`) que pode ser referenciado em fórmulas, rolagens e regras de visibilidade em qualquer outra parte da ficha.

---

## 2. Experiência do Usuário e Design Visual

### Estúdio de Criação Híbrido (Desktop & Mobile)
Seguindo a estética escura tonal e de superfície única já adotada pelo Yuki, o editor opera em **três zonas funcionais sem bordas aninhadas excessivas**:

- **Barra Superior Fixa:** Breadcrumb com nome do sistema e versão, seletor de modo (`Visual` ↔ `JSON Avançado`), botão de `Modelos Prontos`, indicador limpo de erros de validação (ex.: ciclo em fórmula ou chave duplicada) e ações principais (`Salvar Sistema` / `Fechar`).
- **Coluna Esquerda — Mapa da Ficha (240px–260px no desktop):** Lista ordenável das **Abas** e suas **Seções** internas (ex.: *Combate → Defesa & Iniciativa*, *Grimório → Círculos de Magia*). Permite adicionar, renomear, reordenar, definir colunas (`1`, `2` ou `3` colunas) e configurar condição de exibição da aba/seção.
- **Área Central — Inspetor de Blocos ou Editor JSON:**
  - *No Modo Visual:* Edição dos blocos da seção selecionada (Atributo, Recurso/Barra, Derivado Calculado, Perícia/Rolagem, Marcador Pips/Relógio, Campo/Seletor/Tags, Tabela Repetível, Texto Livre), com autocompletar de chaves (`@FOR`, `@NIVEL`, `@condicao`) e testador rápido da fórmula.
  - *No Modo JSON Avançado:* Editor estruturado com destaque de sintaxe, formatação automática, validação rigorosa de esquema contra poluição de protótipo/tipos inválidos e sincronização bidirecional imediata com o modo visual.
- **Coluna Direita — Prévia Interativa ao Vivo:** Renderiza a ficha resultante em tempo real usando um **personagem de teste temporário** (com valores editáveis, cliques em barras/relógios, disparo real de rolagens de teste no histórico local e alternância de nível/condições para testar regras condicionais antes de salvar).

### Responsividade Mobile
Em telas pequenas (`< 1024px`), as três zonas não competem por largura horizontal: uma barra segmentada no topo alterna de forma fluida entre **`Estrutura`**, **`Blocos / JSON`** e **`Prévia`**, com formulários empilhados em coluna única e controles com largura limitada ao viewport (zero vazamento lateral de botões).

### Hierarquia Tipográfica e Estados
- **Alinhamento numérico (`tabular-nums` / monoespaço):** Todos os valores de atributos, modificadores calculados, custos, pesos totais e resultados de prévia usam figuras tabulares para evitar trepidação visual ao ajustar números.
- **Consumo de espaço limpo:** Uso pontual de rótulos de estado apenas onde comunicam erro de fórmula, tipo de bloco ou badge de sistema v2; sem excesso de pílulas decorativas e sem métricas falsas.
- **Completude de estados:** Estados claros de *Vazio* (convite para aplicar modelo pronto ou criar primeira aba), *Erro de Fórmula/JSON* (mensagem exata apontando a linha/chave culpada sem quebrar o restante da ficha) e *Pronto para Uso*.

---

## 3. Decisões de Produto e Trade-Offs

| Decisão | Escolha Adotada | Trade-Off & Justificativa |
| :--- | :--- | :--- |
| **Catálogo de Blocos** | 8 tipos cobrindo mecânicas clássicas e narrativas: `attribute`, `resource`, `derived`, `skill`, `tracker` (bolinhas/relógio/checkboxes), `field` (texto/número/select/chips), `list` (itens com colunas customizadas) e `note`. | Cobre ~95% dos RPGs sem transformar o editor em uma ferramenta de programação visual complexa (node-graph). |
| **Motor de Expressões AST** | Parser recursivo próprio suportando aritmética (`+ - * / % ^`), comparações (`== != < <= > >=`), lógica (`&& || !`), ternário e `if(cond, a, b)`, funções (`floor`, `ceil`, `round`, `min`, `max`, `abs`, `clamp`, `has`, `sum`, `count`), referência a variáveis (`@chave` ou `chave`) e resolução topológica com limite de profundidade. | Evita qualquer risco de XSS/RCE de `eval`/`Function`, garante determinismo offline/F12 e impede loops caso o usuário escreva `A = B + 1` e `B = A + 1`. |
| **Rolagens Integradas** | Qualquer `attribute`, `skill`, `derived` ou item de `list` pode definir uma fórmula de rolagem dinâmica (ex.: `1d20 + floor((@FOR - 10) / 2) + @PROF`, `2d20kh1 + @FURT`, `(@DES + @ARMAS)d10>=6`) executada no mesmo motor da Mesa/DiceModal. | Unifica mecânica da ficha com o feed da Mesa P2P, substituindo cálculos mentais do jogador por clique único. |
| **Regras Condicionais Reativas** | Blocos, seções e abas aceitam `visibleIf` (ex.: `@NIVEL >= 3 && @CLASSE == "Arcanista"`). Além disso, condições/checkboxes (ex.: `Exausto`, `Fúria`) expõem booleanos (`0/1`) para uso direto em fórmulas de ataque, defesa e perícia. | Dá comportamento verdadeiramente dinâmico à ficha sem precisar de scripts imperativos externos. |
| **Galeria de Modelos Prontos** | 4 presets completos incluídos no seletor de criação: **D20 Fantasia Clássica** (modificadores derivados, CA, testes de resistência, espaços de magia), **Investigação & Horror** (Sanidade, sorte, perícias percentuais d100), **Narrativo com Relógios** (Clocks de 4/6/8 segmentos, estresse, traumas) e **Minimalista Livre** (em branco). | Permite testar e adaptar um sistema robusto em segundos em vez de partir sempre do zero absoluto. |
| **Migração v1 → v2** | Ao abrir ou renderizar qualquer plugin v1 (ou ficha com `customData` antiga), um adaptador puro projeta ou converte `attributes`, `resources`, `skills`, `fields`, `lists` e `diceShortcuts` para as abas equivalentes v2 mantendo **intactas** as chaves já gravadas nos personagens. | Zero quebra de campanhas antigas; usuários podem evoluir sistemas v1 existentes no novo editor sem perder fichas. |

---

## 4. Arquitetura Técnica e Estratégia de Dados

### Fluxo Unificado de Dados e Execução
```
+-------------------------------------------------------------------+
|                  ESTÚDIO DE SISTEMA (Modo Híbrido)                |
|  [Construtor Visual: Abas/Blocos] <==> [Editor JSON + Validador]  |
|                 |                                  |              |
|                 +---------------+------------------+              |
|                                 v                                 |
|                  CustomSystemSchema (v2 / v1->v2)                 |
+---------------------------------+---------------------------------+
                                  |
         +------------------------+------------------------+
         v                        v                        v
+------------------+    +--------------------+    +-----------------+
| Prévia ao Vivo   |    | Ficha da Campanha  |    | Impressão PDF / |
| (Estado Sandbox) |    | & Cartão na Lista  |    | Atalhos Dados   |
+--------+---------+    +---------+----------+    +--------+--------+
         |                        |                        |
         +------------------------+------------------------+
                                  v
+-------------------------------------------------------------------+
|                MOTOR DE AVALIAÇÃO & ROLAGEM (AST)                 |
|  1. Extrai contexto: Nível, Arquétipo, Atributos, Campos, Listas  |
|  2. Ordenação topológica + detecção de ciclos em Derivados/Vars   |
|  3. Avalia fórmulas condicionais (if/lógica/sum/count/clamp)      |
|  4. Resolve visibilidade (visibleIf) e dispara rolagens no Feed   |
+-------------------------------------------------------------------+
```

### Entidades Principais do Modelo v2
- **`CustomSystemSchema` (retrocompatível):**
  - Mantém propriedades de cabeçalho (`schemaVersion: 2`, `metaLabel`, `levelLabel`, `cardMetrics` para destacar até 3 recursos/derivados no card da lista de personagens).
  - **`tabs: SystemTabDef[]`**: Lista ordenada de abas (`id`, `label`, `icon`, `columns`, `visibleIf`, `sections[]`).
  - **`sections: SystemSectionDef[]`**: Agrupamentos internos com layout em grid (`columns`, `collapsible`, `visibleIf`, `blocks[]`).
  - **`blocks: SystemBlockDef[]`**: União discriminada pelos 8 tipos (`attribute`, `resource`, `derived`, `skill`, `tracker`, `field`, `list`, `note`), cada um com `key`, `label`, `formula` / `maxFormula` / `bonusFormula`, `rollFormula`, `visibleIf`, opções (`selectOptions`, `trackerStyle: 'pips' | 'clock' | 'checks'`, `listColumns[]`) e `highlightOnCard`.
  - **`diceShortcuts`**: Mantido e ampliado para aceitar expressões completas do novo motor (incluindo `kh`/`kl` para vantagem/desvantagem e contagem de sucessos).
- **`CustomCharacterData` (armazenamento da ficha do jogador):**
  - Preserva integralmente os mapas `attributes`, `resources`, `skills`, `fields`, `lists` e `notes` da v1 para que personagens antigos nunca percam dados.
  - Adiciona de forma opcional `trackers: Record<string, number | boolean[]>` e `toggles: Record<string, boolean>` (ou valores booleanos/seleções em `fields`), permitindo compactação limpa na Mesa P2P e integração com envio rápido do Diário/Musga/MSG.

### Comportamento nos Pontos de Integração Existentes
1. **Ficha em Uso e Prévia:** Compartilham exatamente o mesmo componente renderizador dinâmico, garantindo fidelidade 1:1 entre o que o criador vê na prévia e o que o jogador usa na mesa.
2. **Lista de Personagens e Compartilhamento Rápido:** `cardMetrics` lê os recursos/derivados principais configurados pelo autor; envios rápidos de Diário/MSG continuam direcionando para a primeira lista repetível do tipo inventário/anotação ou bloco de notas.
3. **Exportação PDF & Impressão:** O modal de impressão percorre `tabs` → `sections` → `blocks` respeitando `visibleIf` e exibindo valores já calculados pelo motor AST.
4. **Sistemas Arquivados:** Caso um jogador abra uma ficha cujo plugin não está instalado no dispositivo, o reconstruidor automático de schema gera uma estrutura v2 completa a partir dos dados gravados na própria ficha.
