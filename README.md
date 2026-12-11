# Anima Kids Festa

Aplicação local com landing page em `/`, formulário de orçamento em `/orcamento` e área comercial privada em `/crm`. Usa TypeScript executado pelo Node.js, HTML renderizado no servidor e SQLite persistente.

## Rodar localmente

Requer Node.js 22.18 ou superior. No PowerShell, copie o exemplo de configuração.

```powershell
Copy-Item .env.example .env
```

Instale as dependências com `npm.cmd install`. Edite `.env` com o nome, o e-mail e uma senha exclusiva de pelo menos 12 caracteres para o primeiro administrador. Execute:

```powershell
npm.cmd run db:migrate
npm.cmd run user:create
npm.cmd start
```

Abra http://127.0.0.1:3000/ para a landing page e http://127.0.0.1:3000/crm para entrar. A migração inicial também roda ao iniciar o servidor. Para criar um atendente, configure temporariamente as mesmas variáveis de cadastro com dados da nova conta e execute `npm.cmd run user:create -- attendant`. Remova a senha de cadastro do `.env` após criar a conta. Em outros sistemas, use `npm` no lugar de `npm.cmd`.

Administradores podem atribuir e editar qualquer oportunidade. Atendentes podem consultar o funil e editar oportunidades próprias e sem responsável. Ao salvar uma oportunidade sem responsável, ela é atribuída ao atendente. O histórico registra as mudanças de etapa e de responsável, além das anotações. As métricas contam oportunidades distintas que entraram em cada etapa no período selecionado. A agenda exibe os eventos atualmente confirmados.

## Páginas de captura, links e QR Codes

No CRM, administradores encontram **Páginas** e **Links e UTMs** no menu.

- **Páginas**: crie páginas de captura em `/p/<endereço>` com título, texto, cor, texto do botão e mensagem pós-envio próprios. Ligue ou desligue cidade, data, tipo de evento e observações, edite as opções de tipo de evento e adicione perguntas extras (resposta curta ou longa, escolha única, múltipla escolha, data, número). Nome e WhatsApp são sempre obrigatórios. A página padrão `/orcamento`, usada pela landing, também é editável. As respostas aparecem na ficha da oportunidade.
- **Links e UTMs**: crie um link por canal (Instagram bio, stories, anúncios, WhatsApp, cartão de visita, panfleto, Google, indicação ou um canal próprio). Cada link tem utm_source, utm_medium e utm_campaign padronizados, um endereço curto `/r/<código>` e QR Code em PNG e SVG para impressão. Os cartões impressos apontam para o link curto, então é possível mudar a campanha ou a página de destino depois sem reimprimir. A tela mostra leads e eventos confirmados por link e por fonte.

Configure `PUBLIC_URL` antes de imprimir QR Codes, para que eles apontem para o endereço público.

## Marca e campanhas

O número oficial e o Instagram já estão configurados. O visual segue o guia de marca (Pink festa, Laranja hamster, Amarelo sol, Azul céu e Azul marinho, com Lilita One e Poppins hospedadas em `public/fonts/`). O emblema padrão usa uma adaptação digital em fundo transparente da foto de referência fornecida. Para usar o arquivo original da marca ou incluir uma foto real da carretinha, adicione os arquivos em `public/media/` e configure `BRAND_LOGO`, `BRAND_MASCOT` e `BRAND_HERO` em `.env`, por exemplo `BRAND_HERO=/media/carretinha.webp`. Use as listas em `src/config.ts` para inserir galeria, depoimentos autorizados e respostas verificadas. A imagem de compartilhamento padrão usa a tipografia da página. Para redes sociais, configure `BRAND_SHARE_IMAGE` com uma imagem oficial PNG ou JPEG.

A landing preserva as UTMs e o parâmetro `origem` ao abrir o formulário, inclusive em links diretos como `/orcamento?origem=cartao&utm_source=instagram`. A ficha distingue o caminho de entrada e os parâmetros da campanha.

## Publicação

Configure `PUBLIC_URL` com a origem HTTPS pública e `DATABASE_PATH` em um volume local persistente com backups. Se houver proxy reverso, encaminhe para o servidor Node e restrinja o acesso direto à porta interna. Cadastre as contas antes de divulgar o CRM. A imagem de compartilhamento passa a usar uma URL absoluta quando `PUBLIC_URL` estiver configurada.

Pendências de conteúdo para publicação: arquivos oficiais do logo, mascote com a carretinha e mídias reais. Informe o endereço da política de privacidade aprovada, as regiões atendidas, os detalhes dos formatos e das condições de contratação, e os depoimentos autorizados para completar as seções correspondentes.

## Verificação

```powershell
npm.cmd test
```

O teste inicia a aplicação em uma porta local livre com banco temporário. Verifica captura com UTMs e origem, duplicidade, reenvio após erro de gravação, login, filtros, histórico, confirmação, agenda e permissões.
