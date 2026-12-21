# Salão da Josy — Sistema Completo de Agendamento, Gestão e Painel TV

Aplicação web completa para o **Salão da Josy**, com front-end publicado no **GitHub Pages**, banco de dados compartilhado em tempo real no **Google Cloud Firestore Enterprise (`salao-da-josy-db`)**, autenticação via **Firebase Auth (Login com Google)** e backend em **Google Cloud Run**.

## Acesso Online
- **GitHub Pages (conectado ao banco Firestore na nuvem):**
  - Página das Clientes: https://joaobosco13.github.io/Sal-o-de-Beleza/
  - Painel da Josy: https://joaobosco13.github.io/Sal-o-de-Beleza/admin.html
  - Painel para TV (Sala de Espera): https://joaobosco13.github.io/Sal-o-de-Beleza/tv.html
- **Google Cloud Run (mesmo banco compartilhado):**
  - Página das Clientes: https://salao-da-josy-399664667228.us-east1.run.app
  - Painel da Josy: https://salao-da-josy-399664667228.us-east1.run.app/admin
  - Painel TV: https://salao-da-josy-399664667228.us-east1.run.app/tv

## Funcionalidades
- **Área da Cliente**: catálogo dinâmico de serviços, cálculo automático de duração/valor e horários livres em tempo real, Login com Google ao confirmar o agendamento e acompanhamento ao vivo em *Meus Agendamentos*.
- **Painel da Josy**: acesso protegido por Login com Google (com lista editável de e-mails autorizados em *Configurações*), liberação/recusa de agendamentos com 1 clique, botão *Chamar / Em atendimento*, agendamentos manuais, gestão de serviços, expediente/bloqueios e configuração do Painel TV.
- **Painel TV (Sala de Espera)**: tela widescreen 16:9 de alta capacidade (até 24 clientes por página + rotação automática), destaque *Atendendo agora*, tema claro/escuro e atualização instantânea em tempo real sem expor telefone ou valores.

## Desenvolvimento local
```bash
bun install
bun run build
npm start
```
