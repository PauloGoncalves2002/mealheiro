# Correr o Mealheiro no Unraid

## Como funciona a atualização automática

1. Fazes push para o branch `main` no GitHub.
2. O GitHub Actions corre os testes, constrói a imagem e publica-a em
   `ghcr.io/paulogoncalves2002/mealheiro:latest` (~3 min).
3. O **Watchtower**, a correr no Unraid, verifica a cada 5 minutos, descarrega a
   imagem nova e reinicia o Mealheiro. Os dados ficam em `/data`, por isso não se perdem.
4. Para confirmar que atualizou, olha para o canto inferior direito da app: aparece
   `Mealheiro vX.Y.Z · abc1234`. O código depois da versão é o commit de onde a imagem foi
   feita (o mesmo que aparece no GitHub) e muda em cada imagem publicada.

A imagem já traz a etiqueta `com.centurylinklabs.watchtower.enable=true`, por isso um
Watchtower com `WATCHTOWER_LABEL_ENABLE=true` apanha-a sem configurar mais nada.

## 1. Acesso à imagem

Se o repositório for privado, o pacote no GHCR também é. Ou o tornas público
(GitHub → o teu perfil → *Packages* → `mealheiro` → *Package settings* →
*Change visibility*), ou o Unraid tem de ter sessão iniciada no GHCR com um token
com permissão `read:packages`:

```bash
docker login ghcr.io -u paulogoncalves2002
```

## 2a. Pelo separador Docker, com o template (mais simples)

No terminal do Unraid:

```bash
wget -O /boot/config/plugins/dockerMan/templates-user/my-mealheiro.xml https://raw.githubusercontent.com/PauloGoncalves2002/mealheiro/main/unraid/mealheiro.xml
```

O `raw.githubusercontent.com` só funciona sem login se o repositório for público.
Enquanto for privado, usa a opção 2b ou copia o ficheiro `unraid/mealheiro.xml` à mão
para essa pasta.

Depois: *Docker* → *Add Container* → *Template* → **mealheiro** → confirma a porta
(8080) e a pasta (`/mnt/user/appdata/mealheiro`) → *Apply*.

## 2b. Pelo separador Docker, à mão

*Docker* → *Add Container*:

| Campo        | Valor                                          |
|--------------|------------------------------------------------|
| Name         | `mealheiro`                                    |
| Repository   | `ghcr.io/paulogoncalves2002/mealheiro:latest`   |
| Network Type | `bridge`                                       |

*Add another Path, Port, Variable, Label or Device*:

- **Port**: Container Port `8080` → Host Port `8080` (ou outra livre)
- **Path**: Container Path `/data` → Host Path `/mnt/user/appdata/mealheiro`
- **Variable**: `PUID` = `99` e `PGID` = `100` (nobody:users)
- **Variable** (opcional): `TZ` = `Europe/Lisbon`
- **Label**: `com.centurylinklabs.watchtower.enable` = `true` (a imagem já a traz; isto só a torna visível)

*Apply*. Abre `http://IP-DO-UNRAID:8080` e cria a conta de administrador.

## 2c. Com o plugin Compose Manager

1. *Docker* → *Add New Stack* → `mealheiro`.
2. Cola o `docker-compose.yml` e muda o volume para `/mnt/user/appdata/mealheiro:/data`
   e muda `PUID` para `99` e `PGID` para `100`.
3. Se já tens um Watchtower a correr, apaga o serviço `watchtower` do ficheiro.
4. *Compose Up*.

## 3. Watchtower

Se já tens um Watchtower com `WATCHTOWER_LABEL_ENABLE=true` (por exemplo o dos teus
bots), não precisas de fazer nada: ele apanha o Mealheiro sozinho.

Se ainda não tens:

```bash
docker run -d --name watchtower --restart unless-stopped -v /var/run/docker.sock:/var/run/docker.sock -v /root/.docker/config.json:/config.json:ro -e WATCHTOWER_LABEL_ENABLE=true -e WATCHTOWER_POLL_INTERVAL=300 -e WATCHTOWER_CLEANUP=true nickfedor/watchtower:latest
```

O `-v /root/.docker/config.json:/config.json:ro` só é preciso para imagens privadas.
No Unraid o `/root` é apagado a cada reboot, por isso depois de reiniciar tens de
voltar a fazer `docker login ghcr.io` (ou tornar o pacote público).

## Cópias de segurança

Tudo o que é teu fica em `/mnt/user/appdata/mealheiro`. Inclui essa pasta no
*Appdata Backup*, ou usa *Definições › Dados e cópias* na app.
