# 🐷 Mealheiro

Finanças pessoais **self-hosted**. Junta os extratos de vários bancos e corretoras num só sítio, categoriza os movimentos com regras ao estilo dos filtros de email e mostra para onde vai o dinheiro. Corre num contentor Docker (por exemplo no Unraid), tem login e guarda tudo numa pasta tua. Nada sai do teu servidor.

*English summary at the end.*

## O que faz

- **Resumo interativo:** rendimento, despesas, poupança e saldo por período, gráfico mensal com cores à escolha, despesas por categoria e subcategoria. Toca em qualquer barra ou mês para ver os movimentos.
- **Movimentos:** pesquisa, filtros, edição em massa, divisão de um movimento por várias categorias e exportação para CSV.
- **Regras automáticas:** cada regra tem uma ou mais condições (descrição, contraparte, conta, valor, sentido, data, dia do mês) e aplica-se quando todas ou qualquer uma se cumprem. As regras correm ao importar ou quando carregas num botão, por isso nunca mudam movimentos já classificados sem pedires.
- **Categorias configuráveis:** as categorias e as regras de partida são genéricas. Podes mudá-las, apagá-las e exportá-las ou importá-las em JSON.
- **Importação de qualquer banco:** há formatos incluídos e podes criar o teu para qualquer CSV ou Excel, com pré-visualização.
- **Investimentos:** posições, custo médio, mais-valias realizadas (FIFO), comissões e cotações opcionais via Alpha Vantage.
- **Vários utilizadores:** cada um com os seus dados. O primeiro é o administrador.
- **Cópias de segurança:** descarrega e restaura tudo num ficheiro JSON.

### Formatos de importação

| Formato | Ficheiro | Notas |
|---|---|---|
| DEGIRO | CSV de transações | Alimenta o separador Investimentos |
| Crédito Agrícola | Excel de movimentos | |
| Moey | PDF do extrato mensal | Verifica a cadeia de saldos |
| Caixa Geral de Depósitos | PDF «Consulta de movimentos» | |
| **Personalizado** | CSV ou Excel de qualquer banco | Escolhes as colunas de data, descrição e valor (ou débito/crédito), o separador, o formato da data e os decimais |

Para criar um formato: **Definições › Formatos de importação › + Novo formato**. Escolhe um ficheiro de exemplo, escreve o título das colunas (ou o número da coluna) e vês logo os movimentos lidos. Se puseres um *texto de deteção* (por exemplo o nome do banco), o formato é escolhido sozinho ao importar. Os formatos exportam-se em JSON, por isso podes partilhá-los. Se criares um para o teu banco, abre um pull request para o pôr em `formats/`.

Os duplicados são ignorados, por isso podes importar extratos que se sobrepõem.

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

## Aparência

O botão no cabeçalho muda entre **claro**, **automático** (segue o sistema) e **escuro**. Em **Definições › Aparência** escolhes também o tema de cores (Oceano, Floresta, Ametista, Coral, Âmbar ou Grafite, cada um com tons próprios para o modo claro e o escuro) e o **preto OLED** para o modo escuro. A escolha fica guardada na tua conta.

## Configuração

| Variável | Por omissão | Para que serve |
|---|---|---|
| `PORT` | `8080` | Porta do servidor |
| `DATA_DIR` | `/data` no contentor | Pasta dos dados |
| `PUID`, `PGID` | `1000` | Utilizador e grupo com que o servidor corre no contentor. Ao arrancar, a pasta de dados passa a ser deles (no Unraid: `99` e `100`). |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | vazias | Criam a conta de administrador no primeiro arranque. Se ficarem vazias, crias a conta na página. |
| `ALPHA_VANTAGE_KEY` | vazia | Chave para cotações, usada quando o utilizador não tem a sua |
| `COOKIE_SECURE` | `false` | `true` quando acedes por HTTPS |
| `TRUST_PROXY` | `false` | `true` atrás de um proxy reverso, para o limite de tentativas de login usar o IP real |
| `SESSION_DAYS` | `30` | Duração da sessão |
| `MAX_UPLOAD_MB` | `25` | Tamanho máximo de cada importação enviada ao servidor |

### Acesso de fora de casa

A app tem login, mas foi pensada para a rede de casa. Para lhe aceder de fora, usa uma VPN (WireGuard do Unraid, Tailscale) ou um proxy reverso com HTTPS (SWAG, Nginx Proxy Manager, Traefik) e põe `COOKIE_SECURE=true` e `TRUST_PROXY=true`. Não abras a porta 8080 diretamente à Internet.

## Dados e cópias de segurança

Tudo fica em `DATA_DIR`:

```
data/
  users.json          utilizadores (palavras-passe com scrypt, nunca em claro)
  sessions.json       sessões ativas
  users/<id>/
    settings.json     categorias, regras, formatos, classificações
    batches/*.json    cada ficheiro importado, já convertido em movimentos
```

Faz cópia desta pasta (no Unraid, por exemplo com o plugin *Appdata Backup*) ou usa **Definições › Dados e cópias** para descarregar um JSON.

Os extratos são lidos no browser. O servidor só recebe os movimentos já convertidos.

## Desenvolvimento

```sh
npm install --omit=optional
npm test        # testes dos leitores e da API
DATA_DIR=./data npm start
```

- `server/server.js`: servidor HTTP sem dependências (login, sessões, API, ficheiros).
- `public/parsers.js`: leitores dos extratos, também usados pelos testes em Node.
- `public/app.js`: a interface.
- `unraid/mealheiro.xml`: template do Unraid.

Nunca ponhas extratos reais no repositório. Usa dados inventados nos testes.

## Licença

[MIT](LICENSE).

---

## English summary

Mealheiro ("piggy bank") is a self-hosted personal finance web app (UI in European Portuguese). It imports bank and broker statements (DEGIRO CSV, Crédito Agrícola Excel, Moey and CGD PDFs, plus user-defined CSV/Excel formats for any bank), categorises transactions with condition-based rules, and shows interactive summaries and investment performance. It runs as a single Docker container with username/password login, multiple users and JSON-file storage in `/data`. See the Unraid template in `unraid/`. MIT licensed.
