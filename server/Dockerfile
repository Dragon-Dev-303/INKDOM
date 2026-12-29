# Stikaboom game server (Node WebSocket). Build from the repo root:
#   docker build -f server/Dockerfile -t inkdom-game .
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
# npm 10, which comes with Node 22, rejects a package-lock.json written by npm 11 ("Missing: @emnapi/core").
RUN npm install -g npm@11.6.2
RUN npm ci --omit=dev --ignore-scripts && npm install --no-save tsx@4
COPY tsconfig.json ./
COPY server ./server
COPY src/game ./src/game
COPY src/meta ./src/meta
ENV NODE_ENV=production PORT=3001
EXPOSE 3001
CMD ["npx", "tsx", "server/index.ts"]
