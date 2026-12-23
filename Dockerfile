# Mealheiro: imagem pequena com Node.js. O servidor não tem dependências;
# o npm só traz as bibliotecas do browser (pdf.js, SheetJS e KLineChart) que o servidor serve localmente.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --omit=optional --no-audit --no-fund \
 && rm -rf node_modules/pdfjs-dist/legacy node_modules/pdfjs-dist/web node_modules/pdfjs-dist/image_decoders \
 && rm -f node_modules/klinecharts/dist/index.* node_modules/klinecharts/dist/umd/klinecharts.js \
 && find node_modules -name '*.map' -delete

FROM node:22-alpine
# Watchtower (com WATCHTOWER_LABEL_ENABLE=true) só atualiza contentores com esta etiqueta
LABEL com.centurylinklabs.watchtower.enable="true" \
      org.opencontainers.image.title="Mealheiro" \
      org.opencontainers.image.description="Finanças pessoais self-hosted" \
      org.opencontainers.image.licenses="MIT"
# commit do build (o GitHub Actions passa-o): aparece ao lado da versão, no canto da app
ARG BUILD_SHA=""
ENV BUILD_SHA=$BUILD_SHA \
    NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY public ./public
RUN mkdir -p /data && chown node:node /data
# O processo arranca como root só para corrigir o dono de /data (o Docker cria as pastas montadas do
# anfitrião como root) e logo a seguir passa a correr como PUID:PGID, antes de abrir a porta.
# Por omissão 1000:1000 (o utilizador "node"); no Unraid usa PUID=99 e PGID=100 (nobody:users).
ENV PUID=1000 \
    PGID=1000
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "server/server.js"]
