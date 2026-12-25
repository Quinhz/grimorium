# Yuki 27.0 — Plano Atualizado: Online Restrito em Modo Ponte (Local-First)

Este plano incorpora todos os seus comentários. O **Firebase NÃO será conectado aqui** — deixaremos a base **pronta e documentada** para você conectar no projeto da sua outra conta quando quiser, avançando **etapa por etapa** em cada prompt.

---

### Decisões Confirmadas (com base nos seus comentários)

- **Firebase como ponte, não armazém:** o banco na nuvem serve principalmente para **entregar mensagens e atualizações em tempo real** (pacotes efêmeros com expiração curta). Fichas, histórico e backups ficam **no navegador de cada pessoa** — e o **Mestre** guarda o estado importante da sessão com botão para reenviar aos jogadores se alguém perder.
- **Sem backup de fichas na nuvem:** economiza cota gratuita e mantém o site leve. Cada jogador cuida do próprio arquivo de backup (Exportar/Importar JSON).
- **Sem provisionamento automático neste ambiente:** a configuração fica preparada via variáveis públicas (`VITE_FIREBASE_*`) para você ligar na outra conta quando tiver tempo.
- **Mesa Local (P2P) preservada:** continua intacta para sessões presenciais ou offline.
- **Convites gerenciáveis (anti-invasão):** quem cria o convite — e você como Admin Global — pode ver quem usou aquele código e **expulsar/revogar** sem precisar recriar a sala.
- **Cota e controle por pessoa:** limites diários por usuário (leituras/escritas e tamanho de texto) para que uma conta não prejudique as demais dentro do limite gratuito.
- **Aviso de privacidade (pre-release):** aviso claro para não compartilhar dados pessoais sensíveis, senhas ou documentos enquanto o app estiver em fase Alpha/Beta.
- **Gerenciador de Armazenamento:** área dedicada em Configurações mostrando uso **Local** (navegador + PDFs), **Em trânsito** (fila de ponte/relay) e **Nuvem** (status/cache Firebase quando conectado).
- **Versão oficial em desenvolvimento:** `Yuki 27.0` (com identificação de pre-release nas áreas online).

---

### Arquitetura em Modo Ponte (Relay)

```text
┌─────────────────────────────────────────────────────────────────────┐
│                        Yuki 27.0 (Navegador)                        │
│  • Fichas, plugins, livros PDF e histórico MSG salvos localmente    │
│  • Mestre guarda o estado oficial da sessão (+ botão "Reenviar")    │
│  • Gerenciador de Armazenamento (Local / Em trânsito / Nuvem)       │
│  • Mesa Local (P2P / BroadcastChannel) intacta                      │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ (Apenas quando Online for conectado)
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│         Firebase da Sua Outra Conta (Ponte Efêmera & Auth)          │
│                                                                     │
│  Gate de Segurança (firestore.rules — negar tudo por padrão):       │
│   • Admin Global = sua conta Google verificada                      │
│   • Status: pending | approved | blocked (ou cota diária atingida)  │
│   • Dono do convite + Admin podem listar usos e expulsar invasores  │
│   • Pacotes de ponte curtos (sem imagens base64, apagados após ler) │
│   • Anúncio especial de Admin ("Admin na linha") em salas ativas    │
│                                                                     │
│  Coleções mínimas:                                                  │
│   /users/{uid}                      (status e controle de cota)     │
│   /users/{uid}/private/info         (e-mail isolado — PII)          │
│   /invites/{code}                   (limite de usos e revogação)    │
│   /invites/{code}/uses/{uid}        (quem entrou / expulsão)        │
│   /rooms/{roomId}                   (metadados e código curto)      │
│   /rooms/{roomId}/members/{uid}     (presença e papel na sala)      │
│   /rooms/{roomId}/packets/{pktId}   (ponte temporária: dados/MSG)   │
└─────────────────────────────────────────────────────────────────────┘
```

---

### Roteiro Etapa por Etapa

1. **Etapa 1 (Concluída neste prompt):**
   - Modelo de dados (`firebase-blueprint.json`), regras de segurança comentadas em português (`firestore.rules`) e variáveis vazias de exemplo (`.env.example`) prontas para a sua outra conta.
   - Módulo de detecção opcional do Firebase (carrega zero rede/SDK enquanto não configurado).
   - **Gerenciador de Armazenamento** real (Local / Em trânsito / Nuvem) e **aviso de privacidade pre-release** já ativos em Configurações e Sobre.
2. **Etapa 2 (Próximo prompt, quando quiser):**
   - Botão **Backup completo local (Exportar/Importar JSON)** de fichas/MSG/plugins e botão **"Reenviar estado da sessão"** na Mesa para o Mestre.
3. **Etapa 3:**
   - Revisão guiada e teste das regras de segurança (`firestore.rules`) linha por linha em português simples (incluindo checagem automática via ESLint de segurança se você quiser).
4. **Etapa 4 (Quando você tiver o projeto da outra conta):**
   - Preencher as variáveis `VITE_FIREBASE_*`, ativar Login Google opcional, Painel Admin + gestão de convites/expulsão e a **Mesa Online em modo ponte**.
