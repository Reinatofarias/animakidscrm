# Anima Kids Festa

Landing page em `/`, formulário de orçamento em `/orcamento`, páginas de captura em `/<endereço>` e área comercial privada em `/crm`. Usa TypeScript, HTML renderizado no servidor e PostgreSQL (Supabase). Publica na Vercel como uma função Node.js.

## Publicação na Vercel com Supabase

O app roda como uma função Node.js na Vercel e grava no Postgres do Supabase.

1. **Banco**: o esquema está em `migrations/001-schema.sql`. Em um projeto Supabase novo, cole o arquivo no SQL Editor e clique em Run (ou rode `npm run db:migrate` com `DATABASE_URL` configurada). Todas as tabelas ficam com RLS ligado e sem políticas, então a API pública do Supabase não acessa os dados; só o servidor do app, pela conexão do Postgres.
2. **Variáveis na Vercel** (Settings > Environment Variables):
   - `DATABASE_URL`: no Supabase, Connect > Transaction pooler, porta 6543, com a senha do banco.
   - `PUBLIC_URL`: endereço público com HTTPS, por exemplo `https://animakidscrm.vercel.app`, ou o domínio próprio.
   - `SETUP_TOKEN`: código longo e aleatório para o primeiro acesso.
   - `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (opcional): chaves dos avisos no celular (Web Push). Gere com `node -e "import('web-push').then(w => console.log(w.generateVAPIDKeys()))"`. Sem elas, a tela Celular e avisos só mostra a instalação.
   - `RESEND_API_KEY` (opcional): chave do [Resend](https://resend.com) para e-mails de lead novo e de "esqueci minha senha". Com ela, use também `MAIL_FROM` (remetente de um domínio verificado no Resend) e, se quiser, `NOTIFY_EMAIL` (e-mails separados por vírgula; sem ele, avisa os administradores).
3. **Deploy**: o `vercel.json` roda `scripts/build-vercel.mjs`, que publica `public/` na CDN e empacota `src/app.ts` em uma função. Ele cria também a função privada `lembretes` e o agendamento `lembretes-agenda` (Vercel Schedules), que todo dia às 8h de Brasília envia os avisos dos eventos de hoje, amanhã e daqui a 7 dias.
4. **Primeiro acesso**: abra `/crm/configurar`, informe o `SETUP_TOKEN` e crie o administrador. A tela deixa de existir depois da primeira conta. Os demais acessos são criados no CRM, em **Equipe**.
5. **Proteção da Vercel**: a landing e as páginas de captura precisam ficar públicas. Em Settings > Deployment Protection, deixe a proteção só nas prévias ou use um domínio próprio.

## Rodar localmente

Requer Node.js 22.18 ou superior e um Postgres. Copie `.env.example` para `.env`, ajuste `DATABASE_URL` e rode:

```powershell
npm.cmd install
npm.cmd run db:migrate
npm.cmd start
```

Abra http://127.0.0.1:3000/ para a landing page e http://127.0.0.1:3000/crm para entrar. Com `SETUP_TOKEN` definido e nenhuma conta criada, `/crm/entrar` leva ao primeiro acesso. Também é possível criar um acesso pela linha de comando com `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` no `.env` e `npm.cmd run user:create` (ou `npm.cmd run user:create -- attendant`). Em outros sistemas, use `npm` no lugar de `npm.cmd`.

Administradores podem atribuir e editar qualquer oportunidade, gerenciar páginas, links e a equipe. Atendentes podem consultar o funil e editar oportunidades próprias e sem responsável. Ao salvar uma oportunidade sem responsável, ela é atribuída ao atendente. O histórico registra as mudanças de etapa e de responsável, além das anotações. As métricas contam oportunidades distintas que entraram em cada etapa no período selecionado. A agenda exibe os eventos atualmente confirmados.

## Páginas de captura, links e QR Codes

No CRM, administradores encontram **Páginas** e **Links e UTMs** no menu.

- **Páginas**: crie páginas de captura em `/<endereço>` com título, texto, cor, texto do botão e mensagem pós-envio próprios. Ligue ou desligue cidade, data, tipo de evento e observações, edite as opções de tipo de evento e adicione perguntas extras (resposta curta ou longa, escolha única, múltipla escolha, data, número). Nome e WhatsApp são sempre obrigatórios. A página padrão `/orcamento`, usada pela landing, também é editável. As respostas aparecem na ficha da oportunidade.
- **Links**: escolha a página e onde vai divulgar (Instagram bio, stories, anúncios, WhatsApp, cartão de visita, panfleto, Google, indicação ou outro lugar). O CRM cria um endereço legível como `/orcamento-instagram`, preenche as UTMs sozinho e gera o QR Code em PNG e SVG. Nome, endereço e campanha ficam em "Opções avançadas". O link curto antigo `/r/<código>` continua funcionando. Os cartões impressos apontam para o link curto, então é possível mudar a campanha ou a página de destino depois sem reimprimir. A tela mostra leads e eventos confirmados por link e por fonte.

Configure `PUBLIC_URL` antes de imprimir QR Codes, para que eles apontem para o endereço público. Em produção, quem abrir o endereço `*.vercel.app` é levado para o `PUBLIC_URL`.

O CRM pode ser instalado no celular como aplicativo: abra `/crm` no Chrome (Android) ou Safari (iPhone) e use "Adicionar à tela inicial".

## Marca e campanhas

O número oficial e o Instagram já estão configurados. O visual segue o guia de marca (Pink festa, Laranja hamster, Amarelo sol, Azul céu e Azul marinho, com Lilita One e Poppins hospedadas em `public/fonts/`). O emblema padrão usa uma adaptação digital em fundo transparente da foto de referência fornecida. Para usar o arquivo original da marca ou incluir uma foto real da carretinha, adicione os arquivos em `public/media/` e configure `BRAND_LOGO`, `BRAND_MASCOT` e `BRAND_HERO` em `.env`, por exemplo `BRAND_HERO=/media/carretinha.webp`. Use as listas em `src/config.ts` para inserir galeria, depoimentos autorizados e respostas verificadas. A imagem de compartilhamento padrão usa a tipografia da página. Para redes sociais, configure `BRAND_SHARE_IMAGE` com uma imagem oficial PNG ou JPEG.

A landing preserva as UTMs e o parâmetro `origem` ao abrir o formulário, inclusive em links diretos como `/orcamento?origem=cartao&utm_source=instagram`. A ficha distingue o caminho de entrada e os parâmetros da campanha.

## Verificação

```powershell
npm.cmd test
```

O teste cria um banco Postgres temporário (use `TEST_DATABASE_URL` para apontar um servidor onde o usuário pode criar bancos) e inicia a aplicação em uma porta livre. Verifica captura com UTMs e origem, duplicidade, reenvio após erro de gravação, login, filtros, histórico, confirmação, agenda e permissões.
