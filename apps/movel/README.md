# Mealheiro para Android

App para usar o teu Mealheiro no telemóvel. Mostra a interface do teu servidor e junta o que o browser não faz: widgets,
bloqueio por impressão digital, extratos partilhados de outras apps e avisos. Os dados ficam no servidor.

## Instalar e ligar

1. No telemóvel, descarrega o `.apk` da release «App Android» mais recente em
   [Releases](https://github.com/PauloGoncalves2002/mealheiro/releases) e abre-o. O Android pede para autorizares o
   browser a instalar apps.
2. No computador, abre o Mealheiro (0.21.0 ou mais recente) em **Definições › Dispositivos › Ligar telemóvel**.
3. Na app, toca em **Ler o código QR**. Também podes escrever o endereço e entrar com a tua palavra-passe.

Fora da rede de casa o endereço tem de ser `https://`. Por `http://` a app só liga a endereços da rede local ou de VPN.
Certificados que o Android não reconhece são recusados.

As definições da app estão em **Mais › Definições da app**: servidores, bloqueio, widgets, avisos e atualizações.

## O que fica no telemóvel

A chave de cada servidor, cifrada pelo Android, e o último resumo que os widgets mostram, no espaço privado da app. A
palavra-passe não fica guardada. Se perderes o telemóvel, desliga-o em Definições › Dispositivos.

Há oito widgets: Património, Saldos das contas, Uma conta (escolhes qual ao pô-lo), Gastos do mês, Balanço do mês,
Investimentos, Watchlist e Por rever. Os valores aparecem na moeda base e ficam escondidos até tocares no olho.

Os widgets atualizam-se mais ou menos a cada meia hora, conforme o Android deixar. Os avisos são vistos pelo próprio
telemóvel, sem passar por servidores da Google.

## Desenvolvimento

Precisa de Node 22, Java 17 e do Android SDK.

```sh
npm install
npm test
npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease
```

- `src/App.js`: ecrãs, bloqueio, ligações `mealheiro://` e ficheiros partilhados. `src/Pagina.js`: o WebView e as
  mensagens com a página (`toApp` e `MealheiroApp` em `public/app.js`).
- `src/ligacao.js`: endereços e pedidos ao servidor. `src/cofre.js`: o que fica guardado. `src/fundo.js`: trabalho sem a
  app aberta. `src/widgets/`: os widgets.
- `test/emulador.mjs`: ensaio num emulador, que corre na CI em cada PR.
- Versão nova: `npm run versao` (ou `-- minor`) e as notas no [CHANGELOG.md](CHANGELOG.md).

### Chave de assinatura

O Android só atualiza uma app se a versão nova estiver assinada com a mesma chave. Por agora a CI publica
o APK com a chave de testes do React Native, que é pública: qualquer pessoa pode assinar com ela um APK que o Android
aceita como atualização. Instala só os que vêm das Releases deste repositório.

Para usar uma chave própria, cria os segredos `MEALHEIRO_KEYSTORE_B64` e `MEALHEIRO_KEYSTORE_PASSWORD`. Na primeira
versão com ela, é preciso desinstalar a app e voltar a ligá-la:

```sh
keytool -genkeypair -keystore mealheiro.jks -alias mealheiro -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Mealheiro"
base64 -w0 mealheiro.jks    # valor de MEALHEIRO_KEYSTORE_B64
```

Guarda uma cópia do ficheiro e da palavra-passe fora do repositório: sem eles não há atualizações, só reinstalar.
