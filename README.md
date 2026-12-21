# Salão da Josy — Sistema Completo de Agendamento e Gestão

Aplicação web completa para o **Salão da Josy**, com página institucional, agendamento online com disponibilidade real para as clientes e painel administrativo protegido por login para a Josy liberar/recusar agendamentos e gerenciar serviços e horários.

## Acesso Online (GitHub Pages)
- **Página das Clientes:** https://joaobosco13.github.io/Sal-o-de-Beleza/
- **Painel da Josy:** https://joaobosco13.github.io/Sal-o-de-Beleza/admin.html
- **Painel para TV (Sala de Espera):** https://joaobosco13.github.io/Sal-o-de-Beleza/tv.html
- **Credenciais iniciais:** `josy@salaodajosy.com` / `josy2026`

> **Nota:** No GitHub Pages (hospedagem estática), a aplicação ativa automaticamente o modo demonstração com persistência no navegador (`localStorage`). Para sincronização real entre dispositivos diferentes (clientes e Josy), execute o servidor Node.js + SQLite abaixo em uma hospedagem com backend.

## Funcionalidades

### Área da Cliente (`docs/index.html`)
- **Página completa do salão** com catálogo dinâmico de serviços filtrado por categoria, horários de funcionamento e informações de contato.
- **Agendamento online em tempo real**: seleção de um ou vários serviços, cálculo automático da duração e valor total, calendário de disponibilidade e horários livres calculados automaticamente evitando conflitos.
- **Código de acompanhamento (`JOSY-XXXX`)**: após solicitar o agendamento, a cliente recebe um código, link pronto de WhatsApp e pode consultar o status em tempo real (**Aguardando liberação**, **Liberado / Confirmado**, **Concluído**, etc.) ou cancelar com verificação de telefone.

### Painel da Josy (`docs/admin.html`)
- **Login seguro** com sessão via token + cookie `HttpOnly` e hash de senha (`scrypt`).
- **Visão Geral**: contagem de pedidos pendentes de liberação, confirmados hoje, receita prevista no mês e atalhos rápidos.
- **Liberação e Gestão de Agendamentos**: liberar/confirmar com 1 clique, recusar com mensagem para a cliente, concluir atendimento, reagendar, criar agendamento manual (inclusive encaixes) e abrir conversa no WhatsApp já com mensagem pronta.
- **Gestão de Serviços**: criar, editar, ocultar/ativar e excluir serviços, durações e preços.
- **Agenda e Bloqueios**: configurar expediente por dia da semana, pausa de almoço, intervalo da grade e cadastrar bloqueios pontuais (feriados, folgas ou faixas de horário).
- **Configurações**: atualizar dados públicos do salão, alternar liberação manual/automática e alterar a senha de acesso.

## Como executar com servidor Node.js + SQLite

Requer **Node.js 22+**. Nenhuma dependência externa é necessária (usa `node:http` e `node:sqlite` nativos).

```bash
npm start
```

- Página das clientes: `http://localhost:3000`
- Painel da Josy: `http://localhost:3000/admin.html`
