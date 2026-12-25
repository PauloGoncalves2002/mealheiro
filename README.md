# <img src="public/icon.png" width="36" alt=""> Mealheiro

Finanças pessoais **self-hosted**. Junta os extratos de vários bancos e corretoras num só sítio, categoriza os movimentos com regras ao estilo dos filtros de email e mostra para onde vai o dinheiro. Corre num contentor Docker (por exemplo no Unraid), tem login e guarda tudo numa pasta tua. Nada sai do teu servidor.

*English summary at the end.*

## O que faz

- **Resumo interativo:** rendimento, gastos, poupança e saldo por período e um gráfico por ano, mês, semana ou dia com cores à escolha. Toca em qualquer mês para ver os movimentos.
- **Rendimentos e Despesas:** cada um na sua página, com o detalhe por categoria e subcategoria, as maiores despesas e o rendimento de cada mês.
- **Gráficos em anel:** despesas, rendimentos, património, carteira, subscrições e segmentos das empresas, com as mesmas cores na lista ao lado.
- **Movimentos:** pesquisa, filtros (com várias contas, categorias ou meses ao mesmo tempo), edição em massa, divisão de um movimento por várias categorias (uma parte em «Transferências › De terceiros» fica fora das despesas), **abater** um reembolso de terceiros a uma despesa (a despesa fica dividida e o reembolso passa a fluxo de terceiros) e exportação para CSV ou Excel (só o que está filtrado).
- **Regras automáticas:** cada regra tem uma ou mais condições (descrição, contraparte, conta, valor, sentido, data, dia do mês) e aplica-se quando todas ou qualquer uma se cumprem. As regras correm ao importar. Quando mudas uma, a app mostra os movimentos antigos que mudavam e pergunta se os queres atualizar. Quando mudas a categoria de um movimento à mão, propõe uma regra para os parecidos.
- **Etiquetas:** outra maneira de ver os movimentos, além da categoria: Prioridade (Essencial, Útil, Extra), Subscrição e as que criares. Põem-se à mão, por regras ou pela subcategoria, e as despesas podem ver-se por etiqueta. Num movimento dividido, cada parte pode ter a sua Prioridade.
- **Subscrições** (desligadas de origem, em Definições › Subscrições): junta os pagamentos mensais e anuais numa página, com o custo por mês, o total gasto em cada uma, o próximo pagamento e as subidas de preço, e sugere os que se repetem.
- **Orçamentos:** um limite por mês ou por ano para uma categoria, uma subcategoria ou todas as despesas, com uma barra que enche, um traço no dia de hoje e avisos (na app, no telemóvel, no ntfy, no Discord ou por email) quando chegas a 80% ou quando, a este ritmo, vais passar o limite.
- **Objetivos de poupança:** um valor e uma data, com uma barra que enche a partir do saldo de contas ou do que registas à mão, um traço em quanto devias ter hoje e quando lá chegas a este ritmo.
- **Previsão do saldo:** quanto deves ter em cada conta no fim deste mês e do próximo, com as subscrições, o ordenado, o que se repete e os gastos habituais, e um aviso quando uma conta pode ficar curta.
- **Avisos:** perto de vinte tipos (preços-alvo, orçamentos, movimentos grandes, contas que podem ficar curtas, subscrições, objetivos, dividendos, resultados, bancos e outros), e os que criares à tua medida, na app, no telemóvel, no browser, no ntfy, no Discord ou por email. Em cada um escolhes a urgência e para onde vai. Há horas de silêncio, pausa, resumo diário ou semanal e a opção de esconder os valores.
- **Relatório mensal:** o servidor envia-te por email ou Discord, no dia que escolheres, o resumo do mês que acabou: rendimento, despesas e poupança, categorias, maiores despesas, orçamentos e a evolução do património. Vês como fica e ligas em Definições › Relatório mensal. Para o email, o administrador configura antes o servidor SMTP em Definições › Servidor de email.
- **Categorias configuráveis:** as categorias e as regras de partida são genéricas. Podes mudá-las, apagá-las, repor as predefinidas e exportá-las ou importá-las em JSON.
- **Importação de qualquer banco:** há formatos incluídos e podes criar o teu para qualquer CSV ou Excel, com pré-visualização.
- **Ligação direta aos bancos:** liga a CGD, o Crédito Agrícola, a Moey e outros bancos europeus pelo Enable Banking (PSD2) e os movimentos novos chegam sozinhos todos os dias, sem extratos.
- **Assistentes de IA (MCP):** liga o Claude (ou outro assistente) ao Mealheiro e pergunta, classifica, cria regras, organiza categorias ou importa extratos por conversa.
- **Contas e património:** cada conta tem um tipo: **Dinheiro** (saldo dos movimentos), **Investimento** (títulos, cripto e metais pelas operações de compra e venda × cotação, mais o dinheiro parado; um saldo negativo é margem e conta nas dívidas), **Bem** (casa, carro… pelo valor que registas em datas) ou **Dívida**: o cartão de crédito vive dos movimentos do extrato e os empréstimos (habitação, pessoal, automóvel) do capital em dívida que registas, e podem ficar ligados a um bem para veres quanto é teu. Cada conta tem o ícone e a cor que escolheres, e há várias moedas, com o euro como base por omissão. O Resumo mostra o património líquido e há um gráfico da sua evolução por liquidez, investimentos, bens e dívidas. Os marcos do património (5 mil, 10 mil, 25 mil…) mostram em que dia chegaste a cada um.
- **Património:** a visão geral (património líquido, evolução, investimentos e bens) e uma sub-aba por conta de investimento e por bem, com as posições, os valores registados e a evolução do valor. Na conta da DEGIRO: posições, custo médio, mais-valias realizadas (FIFO) e comissões. As cotações das posições da DEGIRO vêm sozinhas do Yahoo Finance (sem chave): o símbolo é encontrado pelo ISIN e podes corrigi-lo. Com o histórico diário de preços, o gráfico mostra o lucro **realizado**, o **não realizado** e o total dia a dia. Para outros ativos há cotações opcionais via Alpha Vantage.
- **Investimentos:** três abas. Em **Carteira** vês o valor, a divisão por ativo, tipo, moeda e conta, o desempenho, os dividendos, as operações e um calendário com os próximos dividendos e datas de resultados. Em **Ativos** estão numa só lista o que tens, o que segues (ações, ETF, índices, cripto) e o que já vendeste, com preço, variações, preços-alvo de compra e de venda (fixos ou a crescer por ano) e gráfico, pelo Yahoo Finance. A lista pinta de verde o que está em zona de compra e de vermelho o que está em zona de venda, e escolhes as colunas (mais de 250, com modelos prontos e os teus). O servidor pode avisar quando um preço entra ou sai de um alvo (na página, na app de telemóvel, no ntfy ou no Discord), em Definições › Avisos. A aba **Contas** de cada empresa mostra receitas, lucros, caixa, dívida, margens e múltiplos, com as contas entregues à SEC (empresas cotadas nos EUA). A aba **Resultados** junta, por trimestre, os documentos e slides entregues à SEC e a transcrição da conferência (Alpha Vantage, com a tua chave grátis), e guarda os PDF oficiais que lhe juntares. A aba **Acionistas** mostra as compras e vendas de ações por quem dirige a empresa (insiders), declaradas à SEC, com as vendas já planeadas à parte. Na mesma aba, **Grandes investidores** mostra quais dos fundos que segues têm a empresa, quem declarou mais de 5% e quem tem mais ações. Em **Ferramentas** estão o **Super Gráfico** (o gráfico de preço com a lista dos teus ativos ao lado), **Insiders e fundos** (o que insiders e grandes investidores compraram e venderam nas tuas empresas, com avisos se quiseres, e as carteiras que cada investidor entrega à SEC), a calculadora FIRE e a **Super Tabela**, que compara mais de 200 dados (resultados, caixa, balanço, rácios e múltiplos) de várias empresas num gráfico à tua medida, com fórmulas tuas, modelos, conversão de moeda e saída em PNG e CSV. O gráfico de preço de cada ativo tem velas de um minuto a um mês, com pré-abertura e pós-fecho, volume, resultados, dividendos, P/E, indicadores técnicos, comparação com outros ativos e índices, fórmulas tuas, desenhos, medição rápida com Shift + clique, indicadores que mudas de faixa, camadas editáveis e modelos, e mostra as tuas compras, vendas, preços médios e preços-alvo. Nas empresas com contas nos EUA há também uma avaliação: valor intrínseco em três cenários, DCF com os teus pressupostos, DCF inverso (o crescimento que o preço já pressupõe) e múltiplos habituais. Serve para definir preços-alvo.
- **Vários utilizadores:** cada um com os seus dados. O primeiro é o administrador.
- **Notas e anexos:** em cada movimento podes escrever uma nota e juntar recibos, faturas ou fotos, que se abrem na própria app.
- **Cópias de segurança:** descarrega e restaura tudo num ficheiro JSON, com os anexos se quiseres.

### Formatos de importação

| Formato | Ficheiro | Notas |
|---|---|---|
| DEGIRO | Transações e Extrato de conta, em CSV, Excel (.xls) ou PDF, em qualquer língua da DEGIRO | As transações alimentam as posições da conta da DEGIRO em Património. O Extrato de conta entra como movimentos dessa conta (o dinheiro parado conta para o património), já classificados: dividendos, impostos sobre dividendos, comissões, juros, depósitos e levantamentos (que fazem par com a transferência do banco); compras, vendas e câmbios ficam como movimentos internos. A mesma ordem vinda de ficheiros diferentes só entra uma vez |
| Crédito Agrícola | Excel de movimentos | |
| Moey | PDF do extrato mensal | Verifica a cadeia de saldos |
| Caixa Geral de Depósitos | PDF «Consulta de movimentos» | |
| **Personalizado** | CSV ou Excel de qualquer banco | Escolhes as colunas de data, descrição e valor (ou débito/crédito), o separador, o formato da data e os decimais |

Para criar um formato: **Importar › Formatos de importação › + Novo formato**. Escolhe um ficheiro de exemplo, escreve o título das colunas (ou o número da coluna) e vês logo os movimentos lidos. Se puseres um *texto de deteção* (por exemplo o nome do banco), o formato é escolhido sozinho ao importar. Os formatos exportam-se em JSON, por isso podes partilhá-los. Se criares um para o teu banco, abre um pull request para o pôr em `formats/`.

Os duplicados são ignorados, por isso podes importar extratos que se sobrepõem.

### Assistentes de IA (MCP)

O Mealheiro tem um servidor [MCP](https://modelcontextprotocol.io) em `/mcp`. Um assistente como o Claude liga-se a ele e passa a poder ler e mudar os teus dados por conversa: «quanto gastei em restaurantes este ano?», «classifica estes movimentos», «cria uma regra para a Netflix», «importa este extrato».

1. Em **Definições › Conta › Acesso por MCP**, cria uma chave (ex.: «Claude»). Copia-a logo: só é mostrada uma vez.
2. Liga o assistente:
   - **Claude (claude.ai, app de computador ou telemóvel):** Definições › Conectores › Adicionar conector personalizado, com o URL `https://o-teu-mealheiro/mcp/<chave>`. O Claude liga-se a partir da Internet, por isso o Mealheiro tem de estar acessível de fora (ex.: Cloudflare Tunnel, ver abaixo).
   - **Claude Code e outros clientes que aceitam cabeçalhos:** URL `https://o-teu-mealheiro/mcp` com `Authorization: Bearer <chave>`, por exemplo `claude mcp add --transport http mealheiro https://o-teu-mealheiro/mcp --header "Authorization: Bearer <chave>"`.

O que o assistente pode fazer (cada coisa é uma ferramenta):

| Ler | Escrever |
|---|---|
| `resumo`, `listar_contas` (com saldos), `listar_movimentos` (filtros por data, conta, categoria, texto, valor), `totais` (por categoria, subcategoria, mês, ano, conta ou tipo), `listar_categorias`, `listar_regras`, `listar_importacoes`, `ler_importacao`, `ler_definicoes`, `exportar_dados` | `classificar_movimentos`, `dividir_movimento`, `adicionar_movimentos`, `editar_movimento`, `gerir_anexos` (recibos e faturas de um movimento), `apagar_movimentos`, `importar_extrato` (CSV e Excel, com os mesmos formatos da app), `apagar_importacao`, `gerir_categoria`, `criar_regra`, `editar_regra`, `apagar_regra`, `aplicar_regras`, `alterar_definicoes` (contas, investimentos, câmbios, formatos, tudo o resto), `restaurar_copia` |

Cada chave dá acesso total aos dados do utilizador que a criou (e só aos dele). Apaga-a quando deixares de a usar. Com a chave no URL, ela fica no endereço: trata o URL como uma palavra-passe. Se a app estiver aberta no browser enquanto o assistente muda dados, a página recarrega-os sozinha (ao voltar a ela ou de 30 em 30 segundos) e não os sobrepõe. PDFs não se importam por MCP: o assistente lê o PDF e usa `adicionar_movimentos`, ou importas na app. `MCP=off` desliga o servidor MCP.

### Ligação direta aos bancos (Enable Banking)

Em vez de importar extratos, o Mealheiro pode ir buscar os movimentos diretamente ao banco pelo [Enable Banking](https://enablebanking.com/docs/api/linked-accounts/), um agregador autorizado ao abrigo da diretiva europeia PSD2. O acesso é só de leitura e autorizado por ti no banco. Em modo restrito (sem contrato), o Enable Banking deixa uma aplicação ler apenas as contas que o próprio dono liga, o que serve para uso pessoal.

1. Cria uma conta em [enablebanking.com](https://enablebanking.com/sign-in/) e confirma o email.
2. Em [API applications](https://enablebanking.com/cp/applications), regista uma aplicação em **Production**, deixa a chave ser gerada no browser e põe como endereço de regresso (*Allowed redirect URLs*) o que a app mostra em **Importar › Bancos**: `https://<o-teu-endereço>/bancos/retorno`. O endereço tem de ser HTTPS (por exemplo pelo Cloudflare Tunnel).
3. O browser descarrega a chave privada (`<id>.pem`). Guarda-a: não volta a ser mostrada.
4. Na aplicação, carrega em **Activate by linking accounts** e liga as contas dos teus bancos. A aplicação fica ativa em modo restrito.
5. No Mealheiro, em **Importar › Bancos**, cola o *Application ID*, escolhe o ficheiro `.pem` e carrega em **Guardar e testar**.
6. Escolhe o banco e carrega em **Ligar banco**. Autorizas no site ou na app do banco e voltas ao Mealheiro, que associa cada conta do banco a uma conta tua (pelo IBAN ou pelo nome do banco; podes mudar) e vai logo buscar os movimentos.

Depois, os movimentos novos chegam uma vez por dia (a partir da hora em `BANK_SYNC_HOUR`), sem duplicados: cada movimento tem o identificador do banco e, no período que já tinhas importado por extrato, um movimento só entra se não houver lá outro com a mesma data e valor. São classificados pelas tuas regras, como numa importação. O acesso dura até 180 dias (alguns bancos dão menos); a partir de 14 dias do fim aparece um aviso no Resumo e renovas com **Renovar o acesso**. Muitos bancos só deixam ir buscar os dados 4 vezes por dia sem estares presente, por isso o botão **Sincronizar agora** é para usar com conta.

**Aplicação do servidor ou a tua.** O administrador pode registar uma aplicação para todo o servidor em **Definições › Bancos (Enable Banking) › Aplicação do servidor** (ou com `ENABLE_BANKING_APP_ID` e `ENABLE_BANKING_KEY_FILE`; a gravada na página passa à frente). Cada utilizador escolhe aí **Usar a aplicação do servidor** ou **Usar a minha aplicação**. Em modo restrito, o Enable Banking só deixa uma aplicação ler as contas que o seu dono ligou no site, por isso, sem contrato com o Enable Banking, os outros utilizadores precisam normalmente da sua. Uma ligação a um banco pertence à aplicação com que foi feita: depois de mudar de aplicação, volta a ligar o banco.

As chaves privadas ficam no servidor (`DATA_DIR/users/<id>/banks.json` e `DATA_DIR/banks-server.json`) e nunca voltam ao browser nem entram nas cópias de segurança. `BANKS=off` desliga tudo isto.

## Instalação

### Unraid

Guia completo, com atualização automática pelo Watchtower: [UNRAID.md](UNRAID.md).

1. Copia o template para o Unraid. No terminal do Unraid:
   ```sh
   wget -O /boot/config/plugins/dockerMan/templates-user/my-mealheiro.xml \
     https://raw.githubusercontent.com/PauloGoncalves2002/mealheiro/main/unraid/mealheiro.xml
   ```
2. Em **Docker › Add Container**, escolhe o template **mealheiro**.
3. Confirma a porta (8080) e a pasta de dados (`/mnt/user/appdata/mealheiro`) e carrega em **Apply**.
4. Abre `http://IP-DO-UNRAID:8080` e cria a conta de administrador.

O template corre o servidor como `nobody:users` (`PUID=99`, `PGID=100`), como as outras apps do Unraid. A imagem é publicada em `ghcr.io/paulogoncalves2002/mealheiro` pelo GitHub Actions.

### Docker Compose

```sh
git clone https://github.com/PauloGoncalves2002/mealheiro.git
cd mealheiro
docker compose up -d
```

Abre `http://localhost:8080`. Os dados ficam em `./data`.

### Sem Docker

Precisa de Node.js 20 ou mais recente.

```sh
npm install --omit=optional
npm start
```

### No telemóvel

A [app para Android](apps/movel/README.md) descarrega-se nas [releases](https://github.com/PauloGoncalves2002/mealheiro/releases) (as que começam por «App Android») e liga-se ao teu servidor: no computador, abre **Definições › Dispositivos › Ligar telemóvel** e lê o código QR com a app. Tem widgets, bloqueio por impressão digital e recebe extratos partilhados de outras apps.

Sem app, abre o Mealheiro no browser e escolhe «Instalar» ou «Adicionar ao ecrã principal» (precisa de HTTPS).

## Aparência

A app está em **português** e em **inglês**. Escolhes a língua em **Definições › Aparência › Língua** ou na página de entrada. Muda só os textos: os teus dados ficam como estão.

O botão no cabeçalho muda entre **claro**, **automático** (segue o sistema) e **escuro**. Em **Definições** (a roda dentada ⚙ à direita na barra de páginas) › **Aparência** escolhes também o tema de cores (Oceano, Floresta, Ametista, Coral, Âmbar ou Grafite, cada um com tons próprios para o modo claro e o escuro) e o **preto OLED** para o modo escuro. Em **Logo** escolhes o desenho (Focinho, Porquinho, M com moeda, Moeda na ranhura, Mealheiro de barro ou M porquinho) e a cor. A escolha fica guardada na tua conta.

## Configuração

| Variável | Por omissão | Para que serve |
|---|---|---|
| `PORT` | `8080` | Porta do servidor |
| `DATA_DIR` | `/data` no contentor | Pasta dos dados |
| `PUID`, `PGID` | `1000` | Utilizador e grupo com que o servidor corre no contentor. Ao arrancar, a pasta de dados passa a ser deles (no Unraid: `99` e `100`). |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | vazias | Criam a conta de administrador no primeiro arranque. Se ficarem vazias, crias a conta na página. |
| `ALPHA_VANTAGE_KEY` | vazia | Chave para cotações de outros ativos (cripto, metais, câmbios), para as transcrições de resultados e para o calendário de dividendos e resultados, usada quando o utilizador não tem a sua |
| `YAHOO` | ligado | `off` desliga as cotações do Yahoo Finance (as posições da DEGIRO ficam com os preços escritos à mão) |
| `YAHOO_TTL_HOURS` | `6` | De quantas em quantas horas o servidor volta a perguntar ao Yahoo. O histórico fica em cache em `DATA_DIR/cache/yahoo`, partilhado por todos os utilizadores (são só cotações públicas) |
| `MCP` | ligado | `off` desliga o servidor MCP em `/mcp` (assistentes de IA) |
| `BANKS` | ligado | `off` desliga a ligação direta aos bancos (Enable Banking) |
| `PUBLIC_URL` | vazia | Endereço público da app (ex.: `https://mealheiro.exemplo.pt`), para o regresso do banco. Vazia: usa o endereço do pedido (com `TRUST_PROXY=true`, o que o proxy indica) |
| `SEC` | `on` | `off` desliga as contas das empresas (SEC EDGAR) |
| `SEC_CONTACT` | vazio | Email de contacto que a SEC pede em cada pedido. Sem ele, o administrador escreve-o na página |
| `BANK_SYNC_HOUR` | `7` | Hora a partir da qual os bancos são sincronizados, uma vez por dia (hora do contentor: põe `TZ=Europe/Lisbon`) |
| `ENABLE_BANKING_APP_ID`, `ENABLE_BANKING_KEY_FILE` | vazias | Aplicação do Enable Banking do servidor, se o administrador não gravar outra na página: o ID e o caminho do ficheiro `.pem` dentro do contentor (ou a chave em `ENABLE_BANKING_KEY`, com `\n` nas mudanças de linha) |
| `COOKIE_SECURE` | `false` | `true` quando acedes por HTTPS |
| `TRUST_PROXY` | `false` | `true` atrás de um proxy reverso, para o limite de tentativas de login usar o IP real |
| `SESSION_DAYS` | `30` | Duração da sessão |
| `MAX_UPLOAD_MB` | `25` | Tamanho máximo de cada importação e de cada anexo enviados ao servidor |

### Acesso de fora de casa

A app tem login, mas foi pensada para a rede de casa. Para lhe aceder de fora, usa uma VPN (WireGuard do Unraid, Tailscale) um Cloudflare Tunnel, ou um proxy reverso com HTTPS (SWAG, Nginx Proxy Manager, Traefik) e põe `COOKIE_SECURE=true` e `TRUST_PROXY=true`. Não abras a porta 8080 diretamente à Internet.

## Dados e cópias de segurança

Tudo fica em `DATA_DIR`:

```
data/
  users.json          utilizadores (palavras-passe com scrypt, nunca em claro)
  sessions.json       sessões ativas
  users/<id>/
    settings.json     categorias, regras, formatos, classificações
    batches/*.json    cada ficheiro importado, já convertido em movimentos
    anexos/*          ficheiros que juntaste aos movimentos, tal como os enviaste
```

Faz cópia desta pasta (no Unraid, por exemplo com o plugin *Appdata Backup*) ou usa **Definições › Dados e cópias** para descarregar um JSON.

Os extratos são lidos no browser. O servidor só recebe os movimentos já convertidos. Os anexos são a exceção: ficam no servidor, só para a tua conta.

## Desenvolvimento

```sh
npm install --omit=optional
npm test        # testes dos leitores e da API
DATA_DIR=./data npm start
```

- `server/server.js`: servidor HTTP sem dependências (login, sessões, API, ficheiros).
- `server/banks.js`: ligação direta aos bancos (Enable Banking: JWT, autorização, sincronização diária). `server/mcp.js`: servidor MCP (ferramentas para assistentes de IA); `server/rules.js`: regras e classificação do lado do servidor (cópia da lógica de `public/app.js`). `public/tags.js`: etiquetas, o mesmo ficheiro na página e no servidor, tal como `public/orc.js` (orçamentos), `public/objetivos.js` (objetivos de poupança), `public/prev.js` (previsão do saldo), `public/subs.js` (subscrições), `public/sugerir.js` (regras sugeridas) e `public/notas.js` (notas e anexos). `server/anexos.js`: os ficheiros anexados.
- `public/parsers.js`: leitores dos extratos, também usados pelos testes em Node.
- `public/app.js`: a interface.
- `server/widget.js`: resumo para os widgets da app de telemóvel. `apps/movel`: a app para Android (Expo).
- `unraid/mealheiro.xml`: template do Unraid.
- `scripts/versao.js`: sobe a versão num branch (ver abaixo).

### Versões

Antes da 1.0 as versões são `0.MENOR.CORREÇÃO` (ver [CHANGELOG.md](CHANGELOG.md)). A versão vem do `package.json` e aparece pequena no canto inferior direito da app.

```sh
npm run versao             # correções: 0.4.0 → 0.4.1
npm run versao -- minor    # novidades: 0.4.1 → 0.5.0
# commit no branch e PR; no merge para main saem a etiqueta vX.Y.Z, a release e a imagem Docker
```

Nunca ponhas extratos reais no repositório. Usa dados inventados nos testes.

## Roadmap

Ideias para próximas versões, sem ordem fixa.

### Segurança e dados

- [ ] Adicionar criptografia
- [ ] Melhor gestão de multiutilizador
- [ ] Contas partilhadas entre utilizadores, com quotas por titular
- [ ] Backups automáticos cifrados

### Importação e movimentos

- [x] Ligação direta aos bancos (Enable Banking, PSD2) com sincronização diária
- [ ] Importação automática (pasta no Unraid ou emails do banco)
- [ ] Deteção de duplicados ao importar
- [ ] Afixar recibos a movimentos para subcategorizar melhor cada item
- [ ] Melhorar fluxos de terceiros e movimentos internos
- [ ] Detetar automaticamente abates de compras (ex.: pagar o restaurante por alguém e descontar a transferência de reembolso)

### Categorização

- [x] Sugerir regras automáticas ao categorizar algo à mão
- [x] Sistema de etiquetas (prioridade, subscrição e livres), à mão, por regras e por subcategoria

### Orçamento e análise

- [x] Orçamentos por categoria com alertas (ex.: 80%)
- [x] Deteção de subscrições e aviso de subidas de preço
- [x] Previsão do saldo no fim do mês
- [ ] Património líquido ao longo do tempo
- [x] Objetivos de poupança com progresso
- [ ] Gráfico melhor e mais editável
- [x] Relatório mensal por email ou Discord
- [x] IRS: mais-valias, dividendos e despesas dedutíveis (Investimentos › Ferramentas)

### Investimentos

- [x] Calculadora FIRE, simples e avançada, com os tipos Lean, Fat, Barista e Coast (Investimentos › Ferramentas)
- [ ] Mais funções de investimentos
- [ ] Melhores fontes de API de investimentos
- [x] Suporte para criptomoedas (operações × cotação)
- [x] Várias moedas e dívidas no património
- [x] Contas por tipo (dinheiro, investimento, bem, dívida), cartão de crédito e empréstimo ligado a um bem
- [ ] Plano de amortização dos empréstimos e prestação dividida em capital, juros e seguros
- [x] Calendário de dividendos e resultados (Investimentos › Carteira)

### Ecossistema de apps

- [ ] Servidor com webUI (atual) com instalação mais simples em Windows, macOS, Linux, etc.
- [x] App para Android que se liga ao servidor ([`apps/movel`](apps/movel/README.md))
- [ ] App para iOS
- [x] Servidor MCP para ler e escrever qualquer coisa na app

### App

- [x] App instalável (PWA)

## Licença

[MIT](LICENSE). O gráfico de preço usa o [KLineChart](https://github.com/klinecharts/KLineChart) (Apache 2.0).

---

## English summary

Mealheiro ("piggy bank") is a self-hosted personal finance web app (UI in European Portuguese and English; pick the language on the sign-in page or in Definições › Aparência). It imports bank and broker statements (DEGIRO transactions and account statements as CSV, XLS or PDF, Crédito Agrícola Excel, Moey and CGD PDFs, plus user-defined CSV/Excel formats for any bank), categorises transactions with condition-based rules, tracks every account (banks, brokers, cash, crypto wallets, real estate, gold) as part of a net-worth view, and shows interactive summaries and investment performance. Bank accounts can also be linked directly through Enable Banking (PSD2 aggregator, free restricted mode for your own accounts), with a daily sync of new transactions. An MCP server at `/mcp` (per-user access keys) lets AI assistants such as Claude read and change everything in the app. It runs as a single Docker container with username/password login, multiple users and JSON-file storage in `/data`. See the Unraid template in `unraid/`. MIT licensed.
